import { and, eq, gte, inArray, sql } from 'drizzle-orm';
import { db, schema } from '../../db/client';
import { safeFetch } from '../../lib/ssrf';
import { buildAllowHosts } from '../health/engine';
import { invalidate } from '../../lib/redis';
import { parseXmltv, type ParsedProgramme } from './xmltv';

export async function importProgrammes(origin: string, items: ParsedProgramme[], channelMap: Record<string, string>) {
  const chans = await db.select({ id: schema.channels.id, slug: schema.channels.slug, epg: schema.channels.epgChannelId }).from(schema.channels);
  const bySlug = new Map(chans.map((c) => [c.slug, c.id]));
  const byEpg = new Map(chans.filter((c) => c.epg).map((c) => [c.epg!, c.id]));
  let imported = 0; let unmapped = 0;
  const touched = new Set<string>();
  for (const p of items) {
    const cid = (channelMap[p.channel] && bySlug.get(channelMap[p.channel]!)) || byEpg.get(p.channel);
    if (!cid) { unmapped++; continue; }
    touched.add(cid);
    await db.insert(schema.programmes).values({
      channelId: cid, startsAt: p.start, endsAt: p.end, title: p.title, titles: p.titles, description: p.description, category: p.category, imageUrl: p.imageUrl, rating: p.rating, origin,
    }).onConflictDoUpdate({
      target: [schema.programmes.channelId, schema.programmes.startsAt],
      set: { endsAt: p.end, title: p.title, titles: p.titles, description: p.description, category: p.category, imageUrl: p.imageUrl, rating: p.rating, origin },
    });
    imported++;
  }
  await invalidate('epg:');
  await invalidate('channels:');
  return { imported, unmapped, channels: touched.size };
}

export async function importEpgSource(sourceId: string) {
  const [src] = await db.select().from(schema.epgSources).where(eq(schema.epgSources.id, sourceId));
  if (!src) throw new Error('epg source not found');
  try {
    const res = await safeFetch(src.url, { allowHosts: await buildAllowHosts(), maxBytes: 50_000_000, timeoutMs: 60_000 });
    if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
    const parsed = parseXmltv(res.body);
    const stats = await importProgrammes(`xmltv:${src.id}`, parsed.programmes, src.channelMap);
    await db.update(schema.epgSources).set({ lastImportedAt: new Date(), lastStatus: `ok: ${stats.imported} imported, ${stats.unmapped} unmapped, ${parsed.rejected} rejected` }).where(eq(schema.epgSources.id, src.id));
    return { ...stats, rejected: parsed.rejected };
  } catch (e) {
    await db.update(schema.epgSources).set({ lastStatus: `error: ${(e as Error).message}` }).where(eq(schema.epgSources.id, src.id));
    throw e;
  }
}

/** Purges programmes older than 8 days. */
export async function pruneEpg() {
  await db.delete(schema.programmes).where(sql`${schema.programmes.endsAt} < now() - interval '8 days'`);
}

/**
 * Rolling schedule for DEMO channels only (category = demo). Clearly labelled
 * "Demo" – we never invent programmes for real broadcasters.
 */
export async function generateDemoEpg(days = 7) {
  const demo = await db.select().from(schema.channels).where(eq(schema.channels.category, 'demo'));
  if (!demo.length) return 0;
  const titles = ['Demo Feature Presentation', 'Open Movie Showcase', 'Streaming Test Pattern', 'Adaptive Bitrate Demo', 'Multi-Audio Demo', 'Subtitles Demo'];
  const start = new Date(); start.setUTCMinutes(0, 0, 0); start.setUTCHours(start.getUTCHours() - 2);
  let n = 0;
  for (const ch of demo) {
    let t = start.getTime();
    const end = start.getTime() + days * 86400_000;
    let i = ch.slug.length;
    while (t < end) {
      const dur = [30, 60, 90][i % 3]! * 60_000;
      await db.insert(schema.programmes).values({
        channelId: ch.id, startsAt: new Date(t), endsAt: new Date(t + dur), title: `${titles[i % titles.length]} (Demo)`,
        titles: { en: `${titles[i % titles.length]} (Demo)` }, description: 'Demonstration schedule for an authorized open test stream. Not a real broadcast.', category: 'demo', origin: 'demo',
      }).onConflictDoNothing();
      t += dur; i++; n++;
    }
  }
  await invalidate('epg:');
  void and; void gte; void inArray;
  return n;
}
