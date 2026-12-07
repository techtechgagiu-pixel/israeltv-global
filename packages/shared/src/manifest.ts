/**
 * Lightweight, dependency-free manifest validators used by the Channel Health
 * Monitoring Engine (server) and by unit tests. They never follow redirects or
 * fetch anything – parsing only.
 */
export interface HlsVariant { bandwidth: number; resolution?: string; uri: string; codecs?: string }
export interface HlsAnalysis {
  valid: boolean;
  kind: 'master' | 'media' | 'invalid';
  variants: HlsVariant[];
  audioGroups: number;
  subtitleTracks: number;
  segments: string[];
  targetDuration?: number;
  isLive: boolean;
  hasDrm: boolean;
  drmMethods: string[];
  errors: string[];
}

const attr = (line: string, key: string): string | undefined => {
  const m = new RegExp(`(?:^|[,:])${key}=("([^"]*)"|[^,]*)`).exec(line);
  if (!m) return undefined;
  return m[2] ?? m[1];
};

export function analyzeHls(text: string): HlsAnalysis {
  const lines = text.replace(/\r/g, '').split('\n').map((l) => l.trim()).filter(Boolean);
  const res: HlsAnalysis = {
    valid: false, kind: 'invalid', variants: [], audioGroups: 0, subtitleTracks: 0, segments: [],
    isLive: true, hasDrm: false, drmMethods: [], errors: [],
  };
  if (lines[0] !== '#EXTM3U') {
    res.errors.push('missing #EXTM3U header');
    return res;
  }
  const audioGroups = new Set<string>();
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i]!;
    if (line.startsWith('#EXT-X-STREAM-INF:')) {
      const next = lines[i + 1];
      if (!next || next.startsWith('#')) { res.errors.push(`variant without URI at line ${i + 1}`); continue; }
      const bw = Number(attr(line, 'BANDWIDTH') ?? NaN);
      if (!Number.isFinite(bw)) res.errors.push(`variant without BANDWIDTH at line ${i + 1}`);
      res.variants.push({ bandwidth: Number.isFinite(bw) ? bw : 0, resolution: attr(line, 'RESOLUTION'), codecs: attr(line, 'CODECS'), uri: next });
      i++;
    } else if (line.startsWith('#EXT-X-MEDIA:')) {
      const type = attr(line, 'TYPE');
      if (type === 'AUDIO') audioGroups.add(`${attr(line, 'GROUP-ID')}:${attr(line, 'LANGUAGE') ?? attr(line, 'NAME')}`);
      if (type === 'SUBTITLES' || type === 'CLOSED-CAPTIONS') res.subtitleTracks++;
    } else if (line.startsWith('#EXT-X-TARGETDURATION:')) {
      res.targetDuration = Number(line.split(':')[1]);
    } else if (line.startsWith('#EXT-X-ENDLIST')) {
      res.isLive = false;
    } else if (line.startsWith('#EXT-X-PLAYLIST-TYPE:VOD')) {
      res.isLive = false;
    } else if (line.startsWith('#EXT-X-KEY:') || line.startsWith('#EXT-X-SESSION-KEY:')) {
      const method = attr(line, 'METHOD') ?? 'UNKNOWN';
      if (method !== 'NONE') {
        const fmt = attr(line, 'KEYFORMAT');
        // AES-128 clear-key is encryption but not DRM; SAMPLE-AES with a keyformat is DRM.
        if (fmt && fmt !== 'identity') { res.hasDrm = true; res.drmMethods.push(fmt); }
      }
    } else if (line.startsWith('#EXTINF:')) {
      const next = lines[i + 1];
      if (next && !next.startsWith('#')) { res.segments.push(next); i++; }
    }
  }
  res.audioGroups = audioGroups.size;
  if (res.variants.length > 0) res.kind = 'master';
  else if (res.segments.length > 0) res.kind = 'media';
  else res.errors.push('no variants or segments found');
  if (res.kind === 'media' && res.targetDuration === undefined) res.errors.push('media playlist missing #EXT-X-TARGETDURATION');
  res.valid = res.kind !== 'invalid' && res.errors.length === 0;
  return res;
}

export interface DashAnalysis {
  valid: boolean;
  isLive: boolean;
  representations: number;
  adaptationSets: number;
  hasDrm: boolean;
  drmSystems: string[];
  errors: string[];
}

const DRM_SYSTEMS: Record<string, string> = {
  'edef8ba9-79d6-4ace-a3c8-27dcd51d21ed': 'widevine',
  '9a04f079-9840-4286-ab92-e65be0885f95': 'playready',
  '94ce86fb-07ff-4f43-adb8-93d2fa968ca2': 'fairplay',
};

export function analyzeDash(text: string): DashAnalysis {
  const res: DashAnalysis = { valid: false, isLive: false, representations: 0, adaptationSets: 0, hasDrm: false, drmSystems: [], errors: [] };
  if (!/<MPD[\s>]/.test(text)) { res.errors.push('missing <MPD> root'); return res; }
  res.isLive = /type\s*=\s*"dynamic"/.test(text);
  res.adaptationSets = (text.match(/<AdaptationSet[\s>/]/g) ?? []).length;
  res.representations = (text.match(/<Representation[\s>/]/g) ?? []).length;
  const cps = text.matchAll(/<ContentProtection[^>]*schemeIdUri\s*=\s*"urn:uuid:([0-9a-fA-F-]+)"/g);
  for (const m of cps) {
    const sys = DRM_SYSTEMS[m[1]!.toLowerCase()];
    if (sys && !res.drmSystems.includes(sys)) res.drmSystems.push(sys);
  }
  res.hasDrm = res.drmSystems.length > 0;
  if (res.adaptationSets === 0) res.errors.push('no AdaptationSet');
  if (res.representations === 0) res.errors.push('no Representation');
  res.valid = res.errors.length === 0;
  return res;
}
