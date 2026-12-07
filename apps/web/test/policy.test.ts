import { describe, expect, it } from 'vitest';
import { backoffDelay, bitrateCap, isWeakNetwork, liveLatencyMs, maxConcurrentStreams, pickAdapter, youtubeEmbedUrl } from '@/player/policy';

describe('pickAdapter', () => {
  it('prefers hls.js when MSE exists, native HLS otherwise (iPhone)', () => {
    expect(pickAdapter('hls', { mse: true, nativeHls: true })).toBe('hlsjs');
    expect(pickAdapter('hls', { mse: false, nativeHls: true })).toBe('native');
    expect(pickAdapter('hls', { mse: false, managedMse: true, nativeHls: true })).toBe('hlsjs');
    expect(pickAdapter('hls', { mse: false, nativeHls: false })).toBe('unsupported');
  });
  it('routes DASH to Shaka only with MSE', () => {
    expect(pickAdapter('dash', { mse: true, nativeHls: false })).toBe('shaka');
    expect(pickAdapter('dash', { mse: false, nativeHls: true })).toBe('unsupported');
  });
  it('embeds and native files', () => {
    expect(pickAdapter('youtube', { mse: false, nativeHls: false })).toBe('embed');
    expect(pickAdapter('mp4', { mse: false, nativeHls: false })).toBe('native');
    expect(pickAdapter('external_link', { mse: true, nativeHls: true })).toBe('unsupported');
  });
});

describe('backoffDelay', () => {
  it('grows exponentially with bounded jitter and a cap', () => {
    const mid = () => 0.5;
    expect([1, 2, 3, 4].map((a) => backoffDelay(a, 1000, 15000, mid))).toEqual([1000, 2000, 4000, 8000]);
    expect(backoffDelay(10, 1000, 15000, mid)).toBe(15000);
    expect(backoffDelay(1, 1000, 15000, () => 0)).toBe(800);
    expect(backoffDelay(1, 1000, 15000, () => 0.9999)).toBeLessThanOrEqual(1200);
  });
});

describe('network adaptation', () => {
  it('caps bitrate on constrained networks', () => {
    expect(bitrateCap({ saveData: true })).toBe(800_000);
    expect(bitrateCap({ effectiveType: '2g' })).toBe(400_000);
    expect(bitrateCap({ effectiveType: '3g' })).toBe(1_200_000);
    expect(bitrateCap({ effectiveType: '4g' }, 5_000_000)).toBe(4_000_000);
    expect(bitrateCap({ effectiveType: '4g' })).toBeUndefined();
  });
  it('flags weak networks', () => {
    expect(isWeakNetwork({ effectiveType: '3g' })).toBe(true);
    expect(isWeakNetwork({ effectiveType: '4g' }, 1_000_000)).toBe(true);
    expect(isWeakNetwork({ effectiveType: '4g' }, 10_000_000)).toBe(false);
  });
  it('limits MultiView streams by device and plan', () => {
    expect(maxConcurrentStreams({ cores: 8, memoryGb: 8, mobile: false, planMax: 4 })).toBe(4);
    expect(maxConcurrentStreams({ cores: 8, memoryGb: 8, mobile: true, planMax: 4 })).toBe(2);
    expect(maxConcurrentStreams({ cores: 2, memoryGb: 8, mobile: false, planMax: 4 })).toBe(1);
    expect(maxConcurrentStreams({ cores: 8, memoryGb: 8, mobile: false, planMax: 1 })).toBe(1);
  });
});

describe('misc', () => {
  it('computes live latency', () => {
    expect(liveLatencyMs(100, 97.5)).toBe(2500);
    expect(liveLatencyMs(null, 3)).toBeNull();
    expect(liveLatencyMs(Infinity, 3)).toBeNull();
  });
  it('builds YouTube embed URLs only for YouTube hosts', () => {
    const u = new URL(youtubeEmbedUrl('https://www.youtube.com/embed/live_stream?channel=UC1', { autoplay: true, muted: true, lang: 'he' }));
    expect(u.searchParams.get('channel')).toBe('UC1');
    expect(u.searchParams.get('mute')).toBe('1');
    expect(u.searchParams.get('hl')).toBe('he');
    expect(() => youtubeEmbedUrl('https://evil.example/embed', { autoplay: false, muted: false })).toThrow();
  });
});
