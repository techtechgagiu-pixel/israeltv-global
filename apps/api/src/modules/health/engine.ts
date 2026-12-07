import { eq } from 'drizzle-orm';
import { analyzeHls, PLAYABLE_RIGHTS, type HealthStatus } from '@israeltv/shared';
import { db, schema } from '../../db/client';
import { config } from '../../config';
import { safeFetch, SsrfError } from '../../lib/ssrf';
import { logger } from '../../lib/logger';
import { sendMail } from '../../lib/mailer';
import { redis } from '../../lib/redis';
import { classifyHttp, classifyManifest, withHysteresis, type Classification } from './classify';

type Source = typeof schema.channelSources.$inferSelect;

export async function buildAllowHosts(): Promise<Set<string>> {
  const rows = await db.select({ url: schema.channelSources.url }).from(schema.channelSources);
  const epg = await db.select({ url: schema.epgSources.url }).from(schema.epgSources);
  const hosts = new Set<string>();
  for (const r of [...rows, ...epg]) { try { hosts.add(new URL(r.url).hostname.toLowerCase()); } catch { /* ignore */ } }
  config.OUTBOUND_HOST_ALLOWLIST.split(',').map((h) => h.trim().toLowerCase()).filter(Boolean).forEach((h) => hosts.add(h));
  // never allow probing video platforms' HTML pages – embeds are verified client-side
  for (const h of ['www.youtube.com', 'youtube.com', 'www.youtube-nocookie.com']) hosts.delete(h);
  return hosts;
}

/** Per-host politeness: at most one probe per host every 10 s across workers. */
async function politeness(host: string): Promise<boolean> {
  try { return (await redis().set(`health:host:${host}`, '1', 'PX', 10_000, 'NX')) === 'OK'; } catch { return true; }
}

export async function probeSource(src: Source, allowHosts: Set<string>, fetcher = safeFetch): Promise<Classification & { httpStatus?: number; latencyMs?: number }> {
  if (!PLAYABLE_RIGHTS.includes(src.rightsStatus)) {
    return { status: src.rightsStatus === 'region_unavailable' ? 'region_restricted' : 'license_required', reason: `rights status: ${src.rightsStatus}`, details: {} };
  }
  if (src.type === 'youtube' || src.type === 'iframe' || src.type === 'external_link') {
    return { status: 'unknown', reason: 'official embed – availability is verified in the viewer\'s browser (client telemetry)', details: {} };
  }
  try {
    const main = await fetcher(src.url, { allowHosts, maxBytes: 1_000_000 });
    const http = classifyHttp(main, src.url);
    if (http) return { ...http, httpStatus: main.status, latencyMs: main.latencyMs };
    if (src.type === 'mp4' || src.type === 'audio') {
      return { status: main.latencyMs > 3000 ? 'degraded' : 'online', reason: 'reachable', details: { bytes: main.bytes }, httpStatus: main.status, latencyMs: main.latencyMs };
    }
    const m = classifyManifest(src.type as 'hls' | 'dash', main.body, src.drm);
    if (m.status !== 'online') return { ...m, httpStatus: main.status, latencyMs: main.latencyMs };
    // HLS deep check: lowest variant playlist + one segment reachable
    if (src.type === 'hls') {
      const a = analyzeHls(main.body);
      let mediaUrl = main.url; let media = a;
      if (a.kind === 'master') {
        const low = [...a.variants].sort((x, y) => x.bandwidth - y.bandwidth)[0]!;
        mediaUrl = new URL(low.uri, main.url).toString();
        const mp = await fetcher(mediaUrl, { allowHosts: new Set([...allowHosts, new URL(mediaUrl).hostname]), maxBytes: 500_000 });
        const h2 = classifyHttp(mp, mediaUrl);
        if (h2) return { ...h2, reason: `variant: ${h2.reason}`, httpStatus: mp.status, latencyMs: main.latencyMs };
        media = analyzeHls(mp.body);
        mediaUrl = mp.url;
      }
      const seg = media.segments.at(-1);
      if (seg) {
        const segUrl = new URL(seg, mediaUrl).toString();
        const sp = await fetcher(segUrl, { allowHosts: new Set([...allowHosts, new URL(segUrl).hostname]), method: 'HEAD' });
        if (sp.status >= 400) return { status: 'degraded', reason: `segment HTTP ${sp.status}`, details: { ...m.details, segmentStatus: sp.status }, httpStatus: main.status, latencyMs: main.latencyMs };
      }
    }
    const status: HealthStatus = main.latencyMs > 3000 ? 'degraded' : 'online';
    return { ...m, status, reason: status === 'degraded' ? `slow response ${main.latencyMs}ms` : m.reason, httpStatus: main.status, latencyMs: main.latencyMs };
  } catch (e) {
    if (e instanceof SsrfError) return { status: 'unknown', reason: `blocked by SSRF policy: ${e.message}`, details: { ssrf: true } };
    const msg = e instanceof Error ? (e.name === 'AbortError' ? 'timeout' : e.message) : String(e);
    return { status: 'offline', reason: msg, details: {} };
  }
}

export async function checkSource(src: Source, allowHosts: Set<string>): Promise<HealthStatus> {
  const res = await probeSource(src, allowHosts);
  const failing = res.status === 'offline' || res.status === 'degraded';
  const failures = failing ? src.consecutiveFailures + 1 : 0;
  const status = withHysteresis(res.status, failures);
  await db.update(schema.channelSources).set({
    healthStatus: status, lastCheckedAt: new Date(), lastLatencyMs: res.latencyMs ?? null, lastError: status === 'online' ? null : res.reason, consecutiveFailures: failures,
  }).where(eq(schema.channelSources.id, src.id));
  await db.insert(schema.healthChecks).values({ sourceId: src.id, status, httpStatus: res.httpStatus ?? null, latencyMs: res.latencyMs ?? null, details: { reason: res.reason, ...res.details } });

  if (status !== src.healthStatus) {
    try { await redis().publish('health', JSON.stringify({ sourceId: src.id, channelId: src.channelId, status, previous: src.healthStatus, at: new Date().toISOString() })); } catch { /* ignore */ }
    if (status === 'offline' && src.isEnabled) await raiseAlert(src, `Source "${src.label}" is offline: ${res.reason}`);
    if (src.healthStatus === 'offline' && status === 'online') await raiseAlert(src, `Source "${src.label}" recovered`, 'source_recovered');
  }
  return status;
}

async function raiseAlert(src: Source, message: string, kind = 'source_offline') {
  const [ch] = await db.select().from(schema.channels).where(eq(schema.channels.id, src.channelId));
  await db.insert(schema.adminAlerts).values({ channelId: src.channelId, sourceId: src.id, kind, message });
  logger.warn({ channel: ch?.slug, source: src.id, kind }, message);
  if (config.ADMIN_ALERT_EMAIL) {
    await sendMail(config.ADMIN_ALERT_EMAIL, `[IsraelTV] ${ch?.name ?? 'Channel'}: ${kind.replace('_', ' ')}`, message).catch((err) => logger.error({ err }, 'alert email failed'));
  }
  if (config.ALERT_WEBHOOK_URL && ch?.isFeatured) {
    // Admin-configured webhook (e.g. Slack/Teams). Fixed destination from env, never user-supplied.
    await fetch(config.ALERT_WEBHOOK_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: `[IsraelTV] ${ch.name}: ${message}` }) }).catch(() => undefined);
  }
}

export async function sweep(): Promise<Record<HealthStatus, number>> {
  const sources = await db.select().from(schema.channelSources).where(eq(schema.channelSources.monitor, true));
  const allow = await buildAllowHosts();
  const counts: Record<string, number> = {};
  const queue = [...sources];
  const worker = async () => {
    for (let s = queue.shift(); s; s = queue.shift()) {
      let host = '';
      try { host = new URL(s.url).hostname; } catch { /* ignore */ }
      if (host && !(await politeness(host))) { await new Promise((r) => setTimeout(r, 10_500)); }
      const st = await checkSource(s, allow).catch((e) => { logger.error({ err: e, source: s.id }, 'health check crashed'); return 'unknown' as const; });
      counts[st] = (counts[st] ?? 0) + 1;
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  return counts as Record<HealthStatus, number>;
}
