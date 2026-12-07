import { analyzeDash, analyzeHls, type HealthStatus } from '@israeltv/shared';

export interface ProbeResult { status: number; body: string; latencyMs: number; url: string }
export interface Classification { status: HealthStatus; reason: string; details: Record<string, unknown> }

const TOKEN_PARAMS = /[?&](token|hdnts|hdntl|exp|expires|sig|signature|policy|key-pair-id)=/i;
const GEO_HINT = /geo|country|region|territor|not available in your|unavailable in your/i;

/** Pure classification of an HTTP probe – unit tested, no network. */
export function classifyHttp(p: ProbeResult, srcUrl: string): Classification | null {
  if (p.status === 451) return { status: 'region_restricted', reason: 'HTTP 451', details: { http: p.status } };
  if (p.status === 401) return { status: 'auth_required', reason: 'HTTP 401', details: { http: p.status } };
  if (p.status === 403) {
    if (GEO_HINT.test(p.body.slice(0, 2000))) return { status: 'region_restricted', reason: 'HTTP 403 with geo message', details: { http: 403 } };
    if (TOKEN_PARAMS.test(srcUrl)) return { status: 'auth_required', reason: 'HTTP 403 – token likely expired', details: { http: 403, tokenExpired: true } };
    return { status: 'auth_required', reason: 'HTTP 403', details: { http: 403 } };
  }
  if (p.status === 404 || p.status === 410) return { status: 'offline', reason: `HTTP ${p.status}`, details: { http: p.status } };
  if (p.status >= 500) return { status: 'offline', reason: `HTTP ${p.status}`, details: { http: p.status } };
  if (p.status < 200 || p.status >= 300) return { status: 'degraded', reason: `HTTP ${p.status}`, details: { http: p.status } };
  return null;
}

export function classifyManifest(type: 'hls' | 'dash', body: string, declaredDrm: string): Classification {
  if (type === 'hls') {
    const a = analyzeHls(body);
    if (!a.valid) return { status: 'offline', reason: `invalid HLS: ${a.errors.join('; ')}`, details: { errors: a.errors } };
    if (a.hasDrm && declaredDrm === 'none') return { status: 'license_required', reason: 'DRM detected but no licence integration configured', details: { drm: a.drmMethods } };
    return { status: 'online', reason: 'manifest ok', details: { kind: a.kind, variants: a.variants.length, audio: a.audioGroups, subtitles: a.subtitleTracks, live: a.isLive } };
  }
  const d = analyzeDash(body);
  if (!d.valid) return { status: 'offline', reason: `invalid DASH: ${d.errors.join('; ')}`, details: { errors: d.errors } };
  if (d.hasDrm && declaredDrm === 'none') return { status: 'license_required', reason: 'DRM detected but no licence integration configured', details: { drm: d.drmSystems } };
  return { status: 'online', reason: 'manifest ok', details: { representations: d.representations, live: d.isLive, drm: d.drmSystems } };
}

/** Apply hysteresis: a single failure only degrades; repeated failures go offline. */
export function withHysteresis(next: HealthStatus, consecutiveFailures: number): HealthStatus {
  if (next === 'offline' && consecutiveFailures < 2) return 'degraded';
  return next;
}
