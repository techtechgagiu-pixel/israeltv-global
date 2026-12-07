import { describe, expect, it } from 'vitest';
import { analyzeDash, analyzeHls, decideSourceAccess, orderSourcesForFailover, parseXmltvDate, programmeProgress, planAllows, can } from '../src';

const master = `#EXTM3U
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",LANGUAGE="he",NAME="Hebrew",URI="a-he.m3u8"
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",LANGUAGE="en",NAME="English",URI="a-en.m3u8"
#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="s",LANGUAGE="he",URI="s.m3u8"
#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360,CODECS="avc1.4d401e,mp4a.40.2",AUDIO="a"
360p.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=2500000,RESOLUTION=1280x720,AUDIO="a"
720p.m3u8
`;

describe('analyzeHls', () => {
  it('parses a master playlist', () => {
    const r = analyzeHls(master);
    expect(r.valid).toBe(true);
    expect(r.kind).toBe('master');
    expect(r.variants).toHaveLength(2);
    expect(r.variants[1]).toMatchObject({ bandwidth: 2500000, resolution: '1280x720', uri: '720p.m3u8' });
    expect(r.audioGroups).toBe(2);
    expect(r.subtitleTracks).toBe(1);
  });
  it('parses a live media playlist', () => {
    const r = analyzeHls('#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXTINF:6.0,\nseg1.ts\n#EXTINF:6.0,\nseg2.ts\n');
    expect(r.kind).toBe('media');
    expect(r.isLive).toBe(true);
    expect(r.segments).toEqual(['seg1.ts', 'seg2.ts']);
  });
  it('detects VOD and DRM', () => {
    const r = analyzeHls('#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXT-X-KEY:METHOD=SAMPLE-AES,URI="skd://x",KEYFORMAT="com.apple.streamingkeydelivery"\n#EXTINF:6,\na.ts\n#EXT-X-ENDLIST');
    expect(r.isLive).toBe(false);
    expect(r.hasDrm).toBe(true);
  });
  it('treats AES-128 identity as non-DRM', () => {
    expect(analyzeHls('#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXT-X-KEY:METHOD=AES-128,URI="k"\n#EXTINF:6,\na.ts').hasDrm).toBe(false);
  });
  it('rejects HTML error pages', () => {
    const r = analyzeHls('<html>403 Forbidden</html>');
    expect(r.valid).toBe(false);
    expect(r.errors[0]).toMatch(/EXTM3U/);
  });
  it('flags variant without URI', () => {
    expect(analyzeHls('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\n').valid).toBe(false);
  });
});

describe('analyzeDash', () => {
  it('parses static MPD with widevine', () => {
    const r = analyzeDash(`<MPD type="static"><Period><AdaptationSet><ContentProtection schemeIdUri="urn:uuid:edef8ba9-79d6-4ace-a3c8-27dcd51d21ed"/><Representation id="1"/></AdaptationSet></Period></MPD>`);
    expect(r).toMatchObject({ valid: true, isLive: false, hasDrm: true, drmSystems: ['widevine'], representations: 1 });
  });
  it('detects live and invalid', () => {
    expect(analyzeDash('<MPD type="dynamic"><AdaptationSet><Representation/></AdaptationSet></MPD>').isLive).toBe(true);
    expect(analyzeDash('nope').valid).toBe(false);
  });
});

describe('decideSourceAccess', () => {
  const base = { rightsStatus: 'public_authorized' as const, isEnabled: true, allowedRegions: [], blockedRegions: [], requiresAuth: false };
  it('allows public enabled source', () => expect(decideSourceAccess(base, { country: 'RO', authenticated: false })).toEqual({ allowed: true }));
  it('never allows unlicensed sources', () => {
    for (const r of ['partnership_required', 'subscription_required', 'unconfirmed', 'region_unavailable'] as const)
      expect(decideSourceAccess({ ...base, rightsStatus: r }, { country: 'IL', authenticated: true })).toEqual({ allowed: false, reason: 'not_licensed' });
  });
  it('enforces region allowlist and blocklist', () => {
    expect(decideSourceAccess({ ...base, allowedRegions: ['IL'] }, { country: 'RO', authenticated: true })).toMatchObject({ reason: 'region_restricted' });
    expect(decideSourceAccess({ ...base, allowedRegions: ['IL'] }, { country: null, authenticated: true })).toMatchObject({ reason: 'region_restricted' });
    expect(decideSourceAccess({ ...base, blockedRegions: ['RO'] }, { country: 'ro', authenticated: true })).toMatchObject({ reason: 'region_restricted' });
  });
  it('requires auth when declared', () => {
    expect(decideSourceAccess({ ...base, requiresAuth: true }, { country: 'RO', authenticated: false })).toMatchObject({ reason: 'auth_required' });
  });
  it('respects disabled flag', () => expect(decideSourceAccess({ ...base, isEnabled: false }, { country: 'RO', authenticated: true })).toMatchObject({ reason: 'disabled' }));
});

describe('failover ordering', () => {
  it('puts healthy sources first then priority', () => {
    const out = orderSourcesForFailover([
      { id: 'a', priority: 1, health: 'offline' as const },
      { id: 'b', priority: 5, health: 'online' as const },
      { id: 'c', priority: 2, health: 'online' as const },
      { id: 'd', priority: 0, health: 'degraded' as const },
    ]);
    expect(out.map((s) => s.id)).toEqual(['c', 'b', 'd', 'a']);
  });
});

describe('time + plans + rbac', () => {
  it('parses XMLTV dates with offset', () => {
    expect(parseXmltvDate('20261207183000 +0200')?.toISOString()).toBe('2026-12-07T16:30:00.000Z');
    expect(parseXmltvDate('garbage')).toBeNull();
  });
  it('computes progress', () => {
    expect(programmeProgress('2026-01-01T10:00:00Z', '2026-01-01T11:00:00Z', new Date('2026-01-01T10:30:00Z'))).toBe(0.5);
    expect(programmeProgress('2026-01-01T10:00:00Z', '2026-01-01T11:00:00Z', new Date('2026-01-01T12:00:00Z'))).toBe(1);
  });
  it('orders plans', () => {
    expect(planAllows('family', 'premium')).toBe(true);
    expect(planAllows('free', 'premium')).toBe(false);
  });
  it('rbac matrix', () => {
    expect(can('support', 'channels:write')).toBe(false);
    expect(can('content_manager', 'sources:write')).toBe(true);
    expect(can('admin', 'roles:write')).toBe(false);
    expect(can('super_admin', 'roles:write')).toBe(true);
    expect(can('analyst', 'analytics:read')).toBe(true);
  });
});
