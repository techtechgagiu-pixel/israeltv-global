import { describe, expect, it } from 'vitest';
import { assertUrlAllowed, isPrivateIp, SsrfError } from '../src/lib/ssrf';
import { classifyHttp, classifyManifest, withHysteresis } from '../src/modules/health/classify';
import { parseXmltv } from '../src/modules/epg/xmltv';
import { parseNaturalQuery } from '../src/modules/ai';
import { describeDevice } from '../src/plugins/auth';
import { decrypt, encrypt } from '../src/lib/crypto';

const pub = async () => ['93.184.216.34'];
const priv = async () => ['10.1.2.3'];
const allow = new Set(['cdn.example.com']);

describe('SSRF guard', () => {
  it('classifies private ranges', () => {
    for (const ip of ['127.0.0.1', '10.0.0.1', '172.16.5.4', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1'])
      expect(isPrivateIp(ip), ip).toBe(true);
    for (const ip of ['8.8.8.8', '93.184.216.34', '2606:4700::1111']) expect(isPrivateIp(ip), ip).toBe(false);
  });
  it('blocks non-https, foreign hosts, ip literals, creds, odd ports and private DNS', async () => {
    await expect(assertUrlAllowed('http://cdn.example.com/a', { allowHosts: allow, resolver: pub })).rejects.toThrow(SsrfError);
    await expect(assertUrlAllowed('https://evil.com/a', { allowHosts: allow, resolver: pub })).rejects.toThrow(/allowlist/);
    await expect(assertUrlAllowed('https://user:pw@cdn.example.com/a', { allowHosts: allow, resolver: pub })).rejects.toThrow(/credentials/);
    await expect(assertUrlAllowed('https://cdn.example.com:8443/a', { allowHosts: allow, resolver: pub })).rejects.toThrow(/port/);
    await expect(assertUrlAllowed('https://cdn.example.com/a', { allowHosts: allow, resolver: priv })).rejects.toThrow(/non-public/);
    await expect(assertUrlAllowed('https://169.254.169.254/latest', { allowHosts: new Set(['169.254.169.254']), resolver: pub })).rejects.toThrow(/ip literals/);
    await expect(assertUrlAllowed('https://cdn.example.com/live.m3u8', { allowHosts: allow, resolver: pub })).resolves.toBeInstanceOf(URL);
  });
});

describe('health classification', () => {
  const p = (status: number, body = '') => ({ status, body, latencyMs: 10, url: 'https://x' });
  it('maps HTTP errors to statuses', () => {
    expect(classifyHttp(p(451), 'https://x')?.status).toBe('region_restricted');
    expect(classifyHttp(p(403, 'This content is not available in your country'), 'https://x')?.status).toBe('region_restricted');
    expect(classifyHttp(p(403), 'https://x/a.m3u8?hdnts=exp=1~acl=*')).toMatchObject({ status: 'auth_required', details: { tokenExpired: true } });
    expect(classifyHttp(p(401), 'https://x')?.status).toBe('auth_required');
    expect(classifyHttp(p(503), 'https://x')?.status).toBe('offline');
    expect(classifyHttp(p(200), 'https://x')).toBeNull();
  });
  it('detects invalid manifests and undeclared DRM', () => {
    expect(classifyManifest('hls', '<html>', 'none').status).toBe('offline');
    expect(classifyManifest('dash', '<MPD><AdaptationSet><ContentProtection schemeIdUri="urn:uuid:edef8ba9-79d6-4ace-a3c8-27dcd51d21ed"/><Representation/></AdaptationSet></MPD>', 'none').status).toBe('license_required');
    expect(classifyManifest('hls', '#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXTINF:4,\na.ts', 'none').status).toBe('online');
  });
  it('applies hysteresis', () => {
    expect(withHysteresis('offline', 1)).toBe('degraded');
    expect(withHysteresis('offline', 2)).toBe('offline');
  });
});

describe('xmltv', () => {
  it('parses multilingual titles and rejects invalid entries', () => {
    const r = parseXmltv(`<tv><channel id="a"><display-name>A</display-name></channel>
      <programme start="20261207200000 +0200" stop="20261207210000 +0200" channel="a"><title lang="en">News</title><title lang="he">חדשות</title><icon src="http://insecure/x.png"/><rating><value>12</value></rating></programme>
      <programme start="bad" stop="20261207210000 +0200" channel="a"><title>x</title></programme>
      <programme start="20261207200000 +0200" stop="20261209210000 +0200" channel="a"><title>too long</title></programme></tv>`);
    expect(r.programmes).toHaveLength(1);
    expect(r.programmes[0]).toMatchObject({ title: 'חדשות', titles: { en: 'News' }, imageUrl: null, rating: 12 });
    expect(r.rejected).toBe(2);
    expect(() => parseXmltv('<html/>')).toThrow();
  });
});

describe('misc', () => {
  it('natural-language intent in several languages', () => {
    expect(parseNaturalQuery('חדשות באנגלית')).toMatchObject({ category: 'news', language: 'en' });
    expect(parseNaturalQuery('desene pentru copii')).toMatchObject({ category: 'kids' });
    expect(parseNaturalQuery('спорт')).toMatchObject({ category: 'sports' });
  });
  it('describes devices', () => {
    expect(describeDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit Safari/604.1')).toBe('Safari on iPhone');
    expect(describeDevice('Mozilla/5.0 (Linux; Android 12; AFTKA) Chrome/120')).toBe('Chrome on Smart TV');
  });
  it('encrypts secrets at rest', () => {
    const c = encrypt('JBSWY3DPEHPK3PXP');
    expect(c).not.toContain('JBSWY3');
    expect(decrypt(c)).toBe('JBSWY3DPEHPK3PXP');
  });
});
