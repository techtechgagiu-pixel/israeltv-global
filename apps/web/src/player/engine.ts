import type shaka from 'shaka-player/dist/shaka-player.compiled';
import { backoffDelay, bitrateCap, isWeakNetwork, liveLatencyMs, MAX_RETRIES_PER_SOURCE, pickAdapter, type Capabilities, type NetworkInfo, type PlayableSource } from './policy';

export type EngineStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'buffering' | 'reconnecting' | 'switching' | 'failed' | 'offline';
export interface QualityLevel { index: number; height?: number; bitrate: number; label: string }
export interface Track { id: string; label: string; language?: string; active: boolean }
export interface EngineStats { bitrateKbps?: number; resolution?: string; droppedFrames: number; totalFrames: number; bufferSec: number; liveLatencyMs: number | null; bandwidthKbps?: number; adapter: string; sourceLabel?: string; startupMs?: number }
export interface EngineState {
  status: EngineStatus; attempt: number; sourceIndex: number; source?: PlayableSource; error?: string;
  levels: QualityLevel[]; currentLevel: number; autoLevel: boolean; audioTracks: Track[]; textTracks: Track[]; weakNetwork: boolean; isLive: boolean;
}
export type TelemetryEvent = { event: 'start' | 'stop' | 'error' | 'stall' | 'quality' | 'heartbeat'; sourceId?: string; startupMs?: number; bitrateKbps?: number; droppedFrames?: number; bufferingMs?: number; liveLatencyMs?: number; errorCode?: string; watchedSeconds?: number };

interface AdapterImpl {
  levels(): QualityLevel[]; setLevel(i: number): void; currentLevel(): number;
  audioTracks(): Track[]; setAudio(id: string): void; textTracks(): Track[]; setText(id: string | null): void;
  bandwidth(): number | undefined; capBitrate(bps: number | undefined): void; destroy(): Promise<void>;
}

const caps = (): Capabilities => {
  const v = document.createElement('video');
  return {
    nativeHls: !!v.canPlayType('application/vnd.apple.mpegurl'),
    mse: typeof window !== 'undefined' && 'MediaSource' in window,
    managedMse: typeof window !== 'undefined' && 'ManagedMediaSource' in window,
  };
};
const net = (): NetworkInfo | undefined => (navigator as Navigator & { connection?: NetworkInfo }).connection;

/**
 * PlayerEngine – owns one <video> element. Adapters (hls.js / Shaka / native) are
 * lazy-loaded so only the code a source needs is downloaded.
 * Recovery strategy: in-adapter recovery → retry with exponential backoff → failover
 * to the next authorized source. Never retries unlicensed/blocked sources (the API
 * does not return them).
 */
export class PlayerEngine {
  private adapter: AdapterImpl | null = null;
  private listeners = new Set<(s: EngineState) => void>();
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private stallTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private loadStartedAt = 0;
  private stallStartedAt = 0;
  private destroyed = false;
  private generation = 0;
  private watchedSince = 0;
  private cleanups: Array<() => void> = [];
  state: EngineState = { status: 'idle', attempt: 0, sourceIndex: 0, levels: [], currentLevel: -1, autoLevel: true, audioTracks: [], textTracks: [], weakNetwork: false, isLive: false };

  constructor(private video: HTMLVideoElement, private sources: PlayableSource[], private opts: { onTelemetry?: (e: TelemetryEvent) => void; lowLatency?: boolean; maxHeight?: number } = {}) {
    const on = <K extends keyof HTMLMediaElementEventMap>(ev: K, fn: () => void) => { video.addEventListener(ev, fn); this.cleanups.push(() => video.removeEventListener(ev, fn)); };
    on('playing', () => this.onPlaying());
    on('pause', () => this.set({ status: video.ended ? 'idle' : 'paused' }));
    on('waiting', () => this.onWaiting());
    on('error', () => this.onFatal(`media_error_${video.error?.code ?? 0}`));
    const online = () => { if (this.state.status === 'offline') void this.load(this.state.sourceIndex); };
    const offline = () => this.set({ status: 'offline' });
    window.addEventListener('online', online); window.addEventListener('offline', offline);
    this.cleanups.push(() => { window.removeEventListener('online', online); window.removeEventListener('offline', offline); });
  }

  subscribe(fn: (s: EngineState) => void) { this.listeners.add(fn); fn(this.state); return () => { this.listeners.delete(fn); }; }
  private set(p: Partial<EngineState>) { this.state = { ...this.state, ...p }; this.listeners.forEach((l) => l(this.state)); }

  async start() { await this.load(0); }

  private async load(index: number) {
    if (this.destroyed) return;
    const gen = ++this.generation;
    const src = this.sources[index];
    if (!src) { this.set({ status: 'failed', error: 'no_playable_source' }); this.opts.onTelemetry?.({ event: 'error', errorCode: 'no_playable_source' }); return; }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { this.set({ status: 'offline', sourceIndex: index, source: src }); return; }
    await this.teardownAdapter();
    this.loadStartedAt = performance.now();
    this.set({ status: this.state.attempt > 0 ? 'reconnecting' : index > 0 ? 'switching' : 'loading', sourceIndex: index, source: src, error: undefined, levels: [], audioTracks: [], textTracks: [] });
    const kind = pickAdapter(src.type, caps());
    try {
      if (kind === 'hlsjs') this.adapter = await this.loadHlsJs(src, gen);
      else if (kind === 'shaka') this.adapter = await this.loadShaka(src, gen);
      else if (kind === 'native') this.adapter = this.loadNative(src);
      else throw new Error(`unsupported_${src.type}`);
      if (gen !== this.generation) return;
      this.applyNetworkCap();
      await this.video.play().catch((e: Error) => {
        // Autoplay with sound blocked → retry muted (user can unmute)
        if (e.name === 'NotAllowedError') { this.video.muted = true; return this.video.play(); }
        throw e;
      });
    } catch (e) {
      if (gen === this.generation) this.onFatal((e as Error).message || 'load_failed');
    }
  }

  private loadNative(src: PlayableSource): AdapterImpl {
    this.video.src = src.url;
    const list = <T extends { id: string; label: string; language: string; enabled?: boolean; mode?: string }>(l: ArrayLike<T> | undefined, active: (t: T) => boolean): Track[] =>
      l ? Array.from(l).map((t, i) => ({ id: t.id || String(i), label: t.label || t.language || `#${i + 1}`, language: t.language, active: active(t) })) : [];
    const v = this.video as HTMLVideoElement & { audioTracks?: ArrayLike<{ id: string; label: string; language: string; enabled: boolean }> };
    return {
      levels: () => [], setLevel: () => undefined, currentLevel: () => -1,
      audioTracks: () => list(v.audioTracks, (t) => !!t.enabled),
      setAudio: (id) => { if (v.audioTracks) Array.from(v.audioTracks).forEach((t, i) => { t.enabled = (t.id || String(i)) === id; }); },
      textTracks: () => list(this.video.textTracks as unknown as ArrayLike<{ id: string; label: string; language: string; mode: string }>, (t) => t.mode === 'showing'),
      setText: (id) => Array.from(this.video.textTracks).forEach((t, i) => { t.mode = (t.id || String(i)) === id ? 'showing' : 'disabled'; }),
      bandwidth: () => undefined, capBitrate: () => undefined,
      destroy: async () => { this.video.removeAttribute('src'); this.video.load(); },
    };
  }

  private async loadHlsJs(src: PlayableSource, gen: number): Promise<AdapterImpl> {
    const { default: Hls } = await import('hls.js');
    if (!Hls.isSupported()) return this.loadNative(src);
    const hls = new Hls({
      enableWorker: true, lowLatencyMode: !!this.opts.lowLatency, backBufferLength: 30, maxBufferLength: 30, maxMaxBufferLength: 60,
      capLevelToPlayerSize: true, startLevel: -1, abrEwmaDefaultEstimate: 1_500_000,
      manifestLoadPolicy: { default: { maxTimeToFirstByteMs: 8000, maxLoadTimeMs: 15000, timeoutRetry: { maxNumRetry: 2, retryDelayMs: 500, maxRetryDelayMs: 4000 }, errorRetry: { maxNumRetry: 1, retryDelayMs: 1000, maxRetryDelayMs: 4000 } } },
    });
    let mediaRecoveries = 0;
    hls.on(Hls.Events.ERROR, (_e, data) => {
      if (gen !== this.generation || !data.fatal) return;
      if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRecoveries < 2) { mediaRecoveries++; hls.recoverMediaError(); return; }
      const code = data.response?.code;
      this.onFatal(code ? `http_${code}` : `${data.type}:${data.details}`);
    });
    hls.on(Hls.Events.MANIFEST_PARSED, () => this.refreshTracks());
    hls.on(Hls.Events.LEVEL_SWITCHED, () => { this.refreshTracks(); this.opts.onTelemetry?.({ event: 'quality', sourceId: src.id, bitrateKbps: Math.round((hls.levels[hls.currentLevel]?.bitrate ?? 0) / 1000) }); });
    hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, () => this.refreshTracks());
    hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, () => this.refreshTracks());
    hls.on(Hls.Events.LEVEL_LOADED, (_e, d) => this.set({ isLive: d.details.live }));
    hls.loadSource(src.url);
    hls.attachMedia(this.video);
    return {
      levels: () => hls.levels.map((l, i) => ({ index: i, height: l.height, bitrate: l.bitrate, label: l.height ? `${l.height}p` : `${Math.round(l.bitrate / 1000)} kbps` })),
      setLevel: (i) => { hls.currentLevel = i; },
      currentLevel: () => (hls.autoLevelEnabled ? -1 : hls.currentLevel),
      audioTracks: () => hls.audioTracks.map((t, i) => ({ id: String(i), label: t.name || t.lang || `#${i + 1}`, language: t.lang, active: i === hls.audioTrack })),
      setAudio: (id) => { hls.audioTrack = Number(id); },
      textTracks: () => hls.subtitleTracks.map((t, i) => ({ id: String(i), label: t.name || t.lang || `#${i + 1}`, language: t.lang, active: i === hls.subtitleTrack })),
      setText: (id) => { hls.subtitleTrack = id === null ? -1 : Number(id); hls.subtitleDisplay = id !== null; },
      bandwidth: () => hls.bandwidthEstimate,
      capBitrate: (bps) => {
        if (!bps) { hls.autoLevelCapping = -1; return; }
        let cap = -1; hls.levels.forEach((l, i) => { if (l.bitrate <= bps) cap = i; });
        hls.autoLevelCapping = cap === -1 ? 0 : cap;
      },
      destroy: async () => { hls.destroy(); },
    };
  }

  private async loadShaka(src: PlayableSource, gen: number): Promise<AdapterImpl> {
    // shaka typings declare a global `shaka` namespace; the module default export is that namespace
    const mod = (await import('shaka-player/dist/shaka-player.compiled.js')) as unknown as { default: typeof shaka };
    const shakaLib = mod.default;
    shakaLib.polyfill.installAll();
    const player = new shakaLib.Player();
    await player.attach(this.video);
    player.configure({
      streaming: { bufferingGoal: 30, rebufferingGoal: 2, bufferBehind: 30, retryParameters: { maxAttempts: 3, baseDelay: 800, backoffFactor: 2, timeout: 15000 }, lowLatencyMode: !!this.opts.lowLatency },
      abr: { enabled: true, defaultBandwidthEstimate: 1_500_000 },
    });
    player.addEventListener('error', (ev: Event) => {
      const err = (ev as unknown as { detail?: { code?: number; severity?: number } }).detail;
      if (gen === this.generation && err?.severity === 2) this.onFatal(`shaka_${err.code}`);
    });
    player.addEventListener('trackschanged', () => this.refreshTracks());
    player.addEventListener('adaptation', () => this.refreshTracks());
    player.addEventListener('variantchanged', () => this.refreshTracks());
    await player.load(src.url);
    this.set({ isLive: player.isLive() });
    const videoVariants = () => {
      const byHeight = new Map<number, shaka.extern.Track>();
      for (const t of player.getVariantTracks()) if (t.height && (!byHeight.has(t.height) || (byHeight.get(t.height)!.bandwidth > t.bandwidth))) byHeight.set(t.height, t);
      return [...byHeight.values()].sort((a, b) => a.bandwidth - b.bandwidth);
    };
    let manualLevel = -1;
    return {
      levels: () => videoVariants().map((t, i) => ({ index: i, height: t.height ?? undefined, bitrate: t.bandwidth, label: `${t.height}p` })),
      setLevel: (i) => {
        manualLevel = i;
        if (i < 0) { player.configure({ abr: { enabled: true } }); return; }
        const t = videoVariants()[i];
        if (t) { player.configure({ abr: { enabled: false } }); player.selectVariantTrack(t, true); }
      },
      currentLevel: () => manualLevel,
      audioTracks: () => player.getAudioTracks().map((t, i) => ({ id: String(i), label: t.label || t.language, language: t.language, active: t.active })),
      setAudio: (id) => { const t = player.getAudioTracks()[Number(id)]; if (t) player.selectAudioTrack(t); },
      textTracks: () => player.getTextTracks().map((t) => ({ id: String(t.id), label: t.label || t.language, language: t.language, active: t.active })),
      setText: (id) => {
        if (id === null) { player.selectTextTrack(null); return; }
        const t = player.getTextTracks().find((x) => String(x.id) === id);
        if (t) player.selectTextTrack(t);
      },
      bandwidth: () => player.getStats().estimatedBandwidth,
      capBitrate: (bps) => player.configure({ abr: { restrictions: { maxBandwidth: bps ?? Infinity } } }),
      destroy: async () => { await player.destroy(); },
    };
  }

  private refreshTracks() {
    if (!this.adapter) return;
    this.set({ levels: this.adapter.levels(), currentLevel: this.adapter.currentLevel(), autoLevel: this.adapter.currentLevel() === -1, audioTracks: this.adapter.audioTracks(), textTracks: this.adapter.textTracks() });
  }

  private applyNetworkCap() {
    const n = net();
    const measured = this.adapter?.bandwidth();
    const cap = bitrateCap(n, undefined);
    this.adapter?.capBitrate(cap);
    this.set({ weakNetwork: isWeakNetwork(n, measured) });
  }

  private onPlaying() {
    const first = this.state.status !== 'playing' && this.loadStartedAt > 0;
    if (this.stallStartedAt) { this.opts.onTelemetry?.({ event: 'stall', sourceId: this.state.source?.id, bufferingMs: Math.round(performance.now() - this.stallStartedAt) }); this.stallStartedAt = 0; }
    if (this.stallTimer) { clearTimeout(this.stallTimer); this.stallTimer = null; }
    if (first && this.state.status !== 'buffering' && this.state.status !== 'paused') {
      const startupMs = Math.round(performance.now() - this.loadStartedAt);
      this.loadStartedAt = 0;
      this.opts.onTelemetry?.({ event: 'start', sourceId: this.state.source?.id, startupMs });
      this.startupMs = startupMs;
      this.startHeartbeat();
    }
    this.set({ status: 'playing', attempt: 0 });
    this.refreshTracks();
  }
  private startupMs?: number;

  private onWaiting() {
    if (this.state.status === 'loading' || this.state.status === 'switching') return;
    this.set({ status: 'buffering' });
    this.stallStartedAt ||= performance.now();
    if (this.stallTimer) clearTimeout(this.stallTimer);
    // Stalled for 12 s → treat as failure and reconnect
    this.stallTimer = setTimeout(() => this.onFatal('stall_timeout'), 12_000);
    this.applyNetworkCap();
  }

  private onFatal(code: string) {
    if (this.destroyed) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { this.set({ status: 'offline' }); return; }
    this.opts.onTelemetry?.({ event: 'error', sourceId: this.state.source?.id, errorCode: code.slice(0, 80) });
    if (this.retryTimer) clearTimeout(this.retryTimer);
    const attempt = this.state.attempt + 1;
    // auth/region/licence errors won't fix themselves → fail over immediately
    const permanent = /http_(401|403|404|451)|unsupported|shaka_6\d{3}/.test(code);
    if (!permanent && attempt <= MAX_RETRIES_PER_SOURCE) {
      this.set({ status: 'reconnecting', attempt, error: code });
      this.retryTimer = setTimeout(() => void this.load(this.state.sourceIndex), backoffDelay(attempt));
      return;
    }
    const next = this.state.sourceIndex + 1;
    if (next < this.sources.length) {
      this.set({ status: 'switching', attempt: 0, error: code });
      this.retryTimer = setTimeout(() => void this.load(next), 300);
    } else {
      void this.teardownAdapter();
      this.set({ status: 'failed', error: code });
    }
  }

  /** Called when SSE reports the active source went offline. */
  failoverIfActive(sourceIdsDown: string[]) {
    if (this.state.source && sourceIdsDown.includes(this.state.source.id) && this.state.sourceIndex + 1 < this.sources.length) void this.load(this.state.sourceIndex + 1);
  }

  retry() { this.set({ attempt: 0 }); void this.load(0); }
  setLevel(i: number) { this.adapter?.setLevel(i); this.refreshTracks(); }
  setAudio(id: string) { this.adapter?.setAudio(id); setTimeout(() => this.refreshTracks(), 50); }
  setText(id: string | null) { this.adapter?.setText(id); setTimeout(() => this.refreshTracks(), 50); }
  goLive() {
    const s = this.video.seekable;
    if (s.length) this.video.currentTime = Math.max(0, s.end(s.length - 1) - 3);
  }

  stats(): EngineStats {
    const q = this.video.getVideoPlaybackQuality?.();
    const b = this.video.buffered;
    let bufferSec = 0;
    for (let i = 0; i < b.length; i++) if (b.start(i) <= this.video.currentTime && b.end(i) >= this.video.currentTime) bufferSec = b.end(i) - this.video.currentTime;
    const lv = this.adapter?.levels() ?? [];
    const s = this.video.seekable;
    const cur = lv.find((l) => l.height === this.video.videoHeight);
    return {
      bitrateKbps: cur ? Math.round(cur.bitrate / 1000) : undefined,
      resolution: this.video.videoWidth ? `${this.video.videoWidth}×${this.video.videoHeight}` : undefined,
      droppedFrames: q?.droppedVideoFrames ?? 0, totalFrames: q?.totalVideoFrames ?? 0, bufferSec: Math.round(bufferSec * 10) / 10,
      liveLatencyMs: this.state.isLive ? liveLatencyMs(s.length ? s.end(s.length - 1) : null, this.video.currentTime) : null,
      bandwidthKbps: this.adapter?.bandwidth() ? Math.round(this.adapter.bandwidth()! / 1000) : undefined,
      adapter: this.state.source ? pickAdapter(this.state.source.type, caps()) : 'none', sourceLabel: this.state.source?.label, startupMs: this.startupMs,
    };
  }

  private startHeartbeat() {
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.watchedSince = Date.now();
    this.heartbeat = setInterval(() => {
      if (this.state.status !== 'playing') return;
      const st = this.stats();
      const watched = Math.round((Date.now() - this.watchedSince) / 1000);
      this.watchedSince = Date.now();
      this.opts.onTelemetry?.({ event: 'heartbeat', sourceId: this.state.source?.id, watchedSeconds: watched, bitrateKbps: st.bitrateKbps, droppedFrames: st.droppedFrames, liveLatencyMs: st.liveLatencyMs ?? undefined });
      this.applyNetworkCap();
    }, 60_000);
  }

  private async teardownAdapter() {
    const a = this.adapter; this.adapter = null;
    if (a) await a.destroy().catch(() => undefined);
  }

  /** Releases decoder, network and memory. Always call on unmount / channel change. */
  async destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.state.status === 'playing') this.opts.onTelemetry?.({ event: 'stop', sourceId: this.state.source?.id, watchedSeconds: Math.round((Date.now() - this.watchedSince) / 1000) });
    [this.retryTimer, this.stallTimer].forEach((t) => t && clearTimeout(t));
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.cleanups.forEach((c) => c());
    this.listeners.clear();
    this.generation++;
    await this.teardownAdapter();
    this.video.pause();
    this.video.removeAttribute('src');
    this.video.load();
  }
}
