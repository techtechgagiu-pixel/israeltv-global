/** Pure, unit-tested playback policies (no DOM). */
export type SourceType = 'hls' | 'dash' | 'mp4' | 'audio' | 'youtube' | 'iframe' | 'external_link';
export interface PlayableSource { id: string; label: string; type: SourceType; url: string; priority: number; drm: string; health: string }

export interface Capabilities { nativeHls: boolean; mse: boolean; managedMse?: boolean }
export type Adapter = 'native' | 'hlsjs' | 'shaka' | 'embed' | 'unsupported';

export function pickAdapter(type: SourceType, caps: Capabilities): Adapter {
  switch (type) {
    case 'youtube': case 'iframe': return 'embed';
    case 'mp4': case 'audio': return 'native';
    // hls.js gives us ABR control/telemetry; use native HLS only where MSE is missing (iPhone Safari)
    case 'hls': return caps.mse || caps.managedMse ? 'hlsjs' : caps.nativeHls ? 'native' : 'unsupported';
    case 'dash': return caps.mse || caps.managedMse ? 'shaka' : 'unsupported';
    default: return 'unsupported';
  }
}

/** Exponential backoff with jitter: 1s, 2s, 4s, 8s … capped. */
export function backoffDelay(attempt: number, base = 1000, cap = 15000, rand = Math.random): number {
  const exp = Math.min(cap, base * 2 ** Math.max(0, attempt - 1));
  return Math.round(exp * (0.8 + rand() * 0.4));
}
export const MAX_RETRIES_PER_SOURCE = 4;

export interface NetworkInfo { effectiveType?: string; downlink?: number; saveData?: boolean }
/** Max bitrate (bps) to allow given the network; undefined = no cap. */
export function bitrateCap(net: NetworkInfo | undefined, measuredBps?: number): number | undefined {
  if (net?.saveData) return 800_000;
  if (net?.effectiveType === 'slow-2g' || net?.effectiveType === '2g') return 400_000;
  if (net?.effectiveType === '3g') return 1_200_000;
  if (measuredBps && measuredBps > 0) return Math.round(measuredBps * 0.8);
  return undefined;
}
export const isWeakNetwork = (net?: NetworkInfo, measuredBps?: number) =>
  !!net?.saveData || ['slow-2g', '2g', '3g'].includes(net?.effectiveType ?? '') || (measuredBps !== undefined && measuredBps > 0 && measuredBps < 1_500_000);

/** How many simultaneous video streams this device should run (MultiView). */
export function maxConcurrentStreams(d: { cores?: number; memoryGb?: number; mobile: boolean; planMax: number }): number {
  let n = 4;
  if ((d.cores ?? 4) <= 2 || (d.memoryGb ?? 4) <= 2) n = 1;
  else if ((d.cores ?? 4) <= 4 || (d.memoryGb ?? 4) <= 4 || d.mobile) n = 2;
  return Math.max(1, Math.min(n, d.planMax));
}

/** Distance to live edge in ms (null for VOD). */
export function liveLatencyMs(seekableEnd: number | null, currentTime: number): number | null {
  if (seekableEnd === null || !Number.isFinite(seekableEnd)) return null;
  return Math.max(0, Math.round((seekableEnd - currentTime) * 1000));
}

export function youtubeEmbedUrl(url: string, opts: { autoplay: boolean; muted: boolean; origin?: string; lang?: string }): string {
  const u = new URL(url);
  if (!['www.youtube.com', 'youtube.com', 'www.youtube-nocookie.com'].includes(u.hostname)) throw new Error('not a youtube embed');
  u.searchParams.set('autoplay', opts.autoplay ? '1' : '0');
  u.searchParams.set('mute', opts.muted ? '1' : '0');
  u.searchParams.set('playsinline', '1');
  u.searchParams.set('rel', '0');
  u.searchParams.set('modestbranding', '1');
  if (opts.lang) u.searchParams.set('hl', opts.lang);
  if (opts.origin) u.searchParams.set('origin', opts.origin);
  return u.toString();
}
