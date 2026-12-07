'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Airplay, Cast, ChevronLeft, ChevronRight, Loader2, Maximize, Minimize, PictureInPicture2, Pause, Play, Radio, RotateCcw, Settings, Volume2, VolumeX, WifiOff, Activity, ExternalLink } from 'lucide-react';
import { PlayerEngine, type EngineState, type EngineStats } from '@/player/engine';
import { youtubeEmbedUrl, type PlayableSource } from '@/player/policy';
import { useI18n } from '@/i18n/provider';
import { usePrefs } from '@/stores/prefs';
import { sendTelemetry } from '@/lib/queries';
import { cn } from '@/lib/utils';

export interface PlayerProps {
  channelId: string; title: string; subtitle?: string; sources: PlayableSource[];
  onPrev?: () => void; onNext?: () => void; muted?: boolean; compact?: boolean; className?: string; controls?: boolean; telemetry?: boolean;
}

/** Top-level player: chooses embed (YouTube) or engine (<video>). Keyed by channel → fresh engine per channel. */
export function Player(props: PlayerProps) {
  const first = props.sources[0];
  if (!first) return null;
  if (first.type === 'youtube' || first.type === 'iframe') return <EmbedPlayer {...props} source={first} />;
  return <VideoPlayer {...props} />;
}

function EmbedPlayer({ source, title, muted, className, compact }: PlayerProps & { source: PlayableSource }) {
  const { t, locale } = useI18n();
  const [origin, setOrigin] = useState<string>();
  useEffect(() => setOrigin(window.location.origin), []);
  const src = source.type === 'youtube' ? youtubeEmbedUrl(source.url, { autoplay: true, muted: muted ?? false, origin, lang: locale }) : source.url;
  const watchUrl = source.url.includes('live_stream?channel=') ? `https://www.youtube.com/channel/${new URL(source.url).searchParams.get('channel')}/live` : source.url;
  return (
    <div className={cn('relative w-full overflow-hidden bg-black', className)}>
      <div className="aspect-video w-full">
        {origin && <iframe title={title} src={src} className="h-full w-full" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" loading="lazy" />}
      </div>
      {!compact && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-card/80 px-3 py-2 text-xs text-muted-foreground">
          <span>{t('player.embedNote')}</span>
          <a href={watchUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary-text underline underline-offset-4">{t('player.openYoutube')} <ExternalLink className="h-3 w-3" /></a>
        </div>
      )}
    </div>
  );
}

function VideoPlayer({ channelId, title, subtitle, sources, onPrev, onNext, muted: forceMuted, className, controls = true, compact, telemetry = true }: PlayerProps) {
  const { t } = useI18n();
  const videoRef = useRef<HTMLVideoElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<PlayerEngine | null>(null);
  const [st, setSt] = useState<EngineState | null>(null);
  const [stats, setStats] = useState<EngineStats | null>(null);
  const [paused, setPaused] = useState(false);
  const [fs, setFs] = useState(false);
  const [menu, setMenu] = useState(false);
  const [idle, setIdle] = useState(false);
  const { volume, muted, set, showStats } = usePrefs();
  const sourcesKey = sources.map((s) => s.id).join(',');

  useEffect(() => {
    const v = videoRef.current; if (!v) return;
    const engine = new PlayerEngine(v, sources, { onTelemetry: telemetry ? (e) => sendTelemetry(channelId, e) : undefined });
    engineRef.current = engine;
    const unsub = engine.subscribe(setSt);
    void engine.start();
    return () => { unsub(); void engine.destroy(); engineRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channelId, sourcesKey]);

  // volume / mute persistence
  useEffect(() => { const v = videoRef.current; if (!v) return; v.volume = volume; v.muted = forceMuted ?? muted; }, [volume, muted, forceMuted]);

  // health push (SSE) → proactive failover
  useEffect(() => {
    if (typeof EventSource === 'undefined') return;
    const es = new EventSource('/api/v1/events');
    es.addEventListener('health', (ev) => {
      const d = JSON.parse((ev as MessageEvent).data) as { channelId: string; status: string };
      if (d.channelId === channelId && d.status === 'offline') {
        const active = engineRef.current?.state.source?.id;
        if (active) engineRef.current?.failoverIfActive([active]);
      }
    });
    return () => es.close();
  }, [channelId]);

  // stats polling only while visible
  useEffect(() => {
    if (!showStats) return;
    const i = setInterval(() => engineRef.current && setStats(engineRef.current.stats()), 1000);
    return () => clearInterval(i);
  }, [showStats]);

  // Media Session API
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({ title, artist: subtitle ?? 'IsraelTV Global', album: 'Live TV', artwork: [{ src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' }] });
    const h: Array<[MediaSessionAction, MediaSessionActionHandler | null]> = [
      ['play', () => void videoRef.current?.play()], ['pause', () => videoRef.current?.pause()],
      ['previoustrack', onPrev ?? null], ['nexttrack', onNext ?? null],
    ];
    for (const [a, fn] of h) { try { navigator.mediaSession.setActionHandler(a, fn); } catch { /* unsupported action */ } }
    return () => { for (const [a] of h) { try { navigator.mediaSession.setActionHandler(a, null); } catch { /* */ } } };
  }, [title, subtitle, onPrev, onNext]);

  useEffect(() => {
    const onFs = () => setFs(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // auto-hide controls
  const idleTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const poke = useCallback(() => { setIdle(false); clearTimeout(idleTimer.current); idleTimer.current = setTimeout(() => setIdle(true), 3500); }, []);

  const togglePlay = () => { const v = videoRef.current; if (!v) return; if (v.paused) void v.play(); else v.pause(); };
  const toggleFs = () => { if (document.fullscreenElement) void document.exitFullscreen(); else void (wrapRef.current?.requestFullscreen?.() ?? (videoRef.current as HTMLVideoElement & { webkitEnterFullscreen?: () => void })?.webkitEnterFullscreen?.()); };
  const pip = async () => { const v = videoRef.current; if (!v) return; if (document.pictureInPictureElement) await document.exitPictureInPicture(); else await v.requestPictureInPicture().catch(() => undefined); };
  const v = videoRef.current as (HTMLVideoElement & { webkitShowPlaybackTargetPicker?: () => void }) | null;
  // Browser capabilities are read after mount so server and client render the same markup.
  const [caps, setCaps] = useState({ airplay: false, pip: false });
  useEffect(() => setCaps({ airplay: 'WebKitPlaybackTargetAvailabilityEvent' in window, pip: 'pictureInPictureEnabled' in document && document.pictureInPictureEnabled }), []);
  const canAirplay = caps.airplay;
  const canPip = caps.pip;

  const onKey = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('[role=menu]')) return;
    const k = e.key;
    if (k === ' ' || k === 'k') { e.preventDefault(); togglePlay(); }
    else if (k === 'f') toggleFs();
    else if (k === 'm') set({ muted: !muted });
    else if (k === 'ArrowUp') { e.preventDefault(); set({ volume: Math.min(1, volume + 0.1), muted: false }); }
    else if (k === 'ArrowDown') { e.preventDefault(); set({ volume: Math.max(0, volume - 0.1) }); }
    else if (k === 'PageUp' || k === 'ChannelUp') onPrev?.();
    else if (k === 'PageDown' || k === 'ChannelDown') onNext?.();
    poke();
  };

  const status = st?.status ?? 'loading';
  const overlay = status === 'loading' ? t('player.loading') : status === 'buffering' ? t('player.buffering') : status === 'reconnecting' ? t('player.reconnecting', { n: st?.attempt ?? 1 }) : status === 'switching' ? t('player.switchingSource') : null;

  return (
    <div ref={wrapRef} className={cn('group relative w-full select-none overflow-hidden bg-black', className)} onMouseMove={poke} onKeyDown={onKey} tabIndex={0} role="region" aria-label={title} data-testid="video-player" data-status={status}>
      <video ref={videoRef} className="aspect-video h-full w-full bg-black object-contain" playsInline autoPlay muted={forceMuted} onPlay={() => setPaused(false)} onPause={() => setPaused(true)} onVolumeChange={(e) => { if (forceMuted === undefined) set({ volume: e.currentTarget.volume, muted: e.currentTarget.muted }); }} x-webkit-airplay="allow" onClick={controls ? togglePlay : undefined} />

      {overlay && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center bg-black/30" role="status" aria-live="polite">
          <div className="flex items-center gap-3 rounded-full bg-black/70 px-4 py-2 text-sm"><Loader2 className="h-5 w-5 animate-spin text-primary-text" />{overlay}</div>
        </div>
      )}
      {status === 'offline' && (
        <div className="absolute inset-0 grid place-items-center bg-black/80 p-6 text-center" role="alert"><div className="space-y-2"><WifiOff className="mx-auto h-8 w-8" /><p>{t('player.offline')}</p></div></div>
      )}
      {status === 'failed' && (
        <div className="absolute inset-0 grid place-items-center bg-black/85 p-6 text-center" role="alert">
          <div className="space-y-3">
            <AlertTriangle className="mx-auto h-8 w-8 text-amber-400" />
            <p>{t('player.failed')}</p>
            <p className="text-xs text-muted-foreground">{st?.error}</p>
            <button onClick={() => engineRef.current?.retry()} className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium"><RotateCcw className="h-4 w-4" />{t('player.retry')}</button>
          </div>
        </div>
      )}
      {st?.weakNetwork && status === 'playing' && !compact && <div className="absolute start-3 top-3 rounded bg-amber-500/90 px-2 py-1 text-xs font-medium text-black">{t('player.weak')}</div>}

      {showStats && stats && !compact && (
        <div className="absolute end-3 top-3 w-64 rounded-md bg-black/80 p-3 font-mono text-[11px] leading-5" data-testid="player-stats">
          <div>adapter: {stats.adapter} · {stats.sourceLabel}</div>
          <div>resolution: {stats.resolution ?? '–'}</div>
          <div>bitrate: {stats.bitrateKbps ?? '–'} kbps · bw est: {stats.bandwidthKbps ?? '–'} kbps</div>
          <div>buffer: {stats.bufferSec}s · startup: {stats.startupMs ?? '–'} ms</div>
          <div>dropped: {stats.droppedFrames}/{stats.totalFrames}</div>
          <div>live latency: {stats.liveLatencyMs === null ? 'VOD' : `${(stats.liveLatencyMs / 1000).toFixed(1)}s`}</div>
        </div>
      )}

      {controls && (
        <div className={cn('absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent px-3 pb-2 pt-10 transition-opacity', idle && !paused && !menu ? 'opacity-0 group-focus-within:opacity-100' : 'opacity-100')}>
          {!compact && <div className="mb-2 flex items-center gap-2 text-sm"><span className="flex items-center gap-1 rounded bg-live px-1.5 py-0.5 text-[10px] font-bold"><span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-white" />{t('ch.live')}</span><span className="truncate font-semibold">{title}</span>{subtitle && <span className="truncate text-muted-foreground">· {subtitle}</span>}</div>}
          <div className="flex items-center gap-1">
            {onPrev && <IconBtn label={t('player.prevChannel')} onClick={onPrev}><ChevronLeft className="rtl-flip" /></IconBtn>}
            <IconBtn label={paused ? t('player.play') : t('player.pause')} onClick={togglePlay}>{paused ? <Play /> : <Pause />}</IconBtn>
            {onNext && <IconBtn label={t('player.nextChannel')} onClick={onNext}><ChevronRight className="rtl-flip" /></IconBtn>}
            <IconBtn label={muted ? t('player.unmute') : t('player.mute')} onClick={() => set({ muted: !muted })}>{muted || volume === 0 ? <VolumeX /> : <Volume2 />}</IconBtn>
            <input type="range" min={0} max={1} step={0.05} value={muted ? 0 : volume} aria-label={t('player.volume')} onChange={(e) => set({ volume: Number(e.target.value), muted: false })} className="hidden w-24 accent-primary sm:block" />
            {st?.isLive && <IconBtn label={t('player.goLive')} onClick={() => engineRef.current?.goLive()}><Radio /></IconBtn>}
            <div className="flex-1" />
            <div className="relative">
              <IconBtn label={t('player.quality')} onClick={() => setMenu((m) => !m)} aria-expanded={menu}><Settings /></IconBtn>
              {menu && st && <SettingsMenu st={st} engine={engineRef.current} onClose={() => setMenu(false)} />}
            </div>
            <IconBtn label={t('player.stats')} onClick={() => set({ showStats: !showStats })} aria-pressed={showStats}><Activity /></IconBtn>
            {canPip && <IconBtn label={t('player.pip')} onClick={() => void pip()}><PictureInPicture2 /></IconBtn>}
            {canAirplay && <IconBtn label={t('player.airplay')} onClick={() => v?.webkitShowPlaybackTargetPicker?.()}><Airplay /></IconBtn>}
            <CastButton source={st?.source} title={title} />
            <IconBtn label={fs ? t('player.exitFullscreen') : t('player.fullscreen')} onClick={toggleFs}>{fs ? <Minimize /> : <Maximize />}</IconBtn>
          </div>
        </div>
      )}
    </div>
  );
}

function IconBtn({ label, children, className, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button type="button" aria-label={label} title={label} className={cn('grid h-9 w-9 place-items-center rounded-md hover:bg-white/15 [&_svg]:h-5 [&_svg]:w-5', className)} {...p}>{children}</button>;
}

function SettingsMenu({ st, engine, onClose }: { st: EngineState; engine: PlayerEngine | null; onClose: () => void }) {
  const { t } = useI18n();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.querySelector<HTMLButtonElement>('button')?.focus(); }, []);
  const item = (active: boolean, label: string, fn: () => void, key: string) => (
    <button key={key} role="menuitemradio" aria-checked={active} onClick={() => { fn(); }} className={cn('block w-full rounded px-2 py-1 text-start text-sm hover:bg-white/10', active && 'text-primary-text')}>{active ? '● ' : ''}{label}</button>
  );
  return (
    <div ref={ref} role="menu" className="absolute bottom-11 end-0 z-10 max-h-72 w-56 overflow-y-auto rounded-lg border bg-popover p-2 shadow-xl" onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
      <p className="px-2 pb-1 text-xs uppercase text-muted-foreground">{t('player.quality')}</p>
      {item(st.autoLevel, t('player.auto'), () => engine?.setLevel(-1), 'auto')}
      {[...st.levels].reverse().map((l) => item(!st.autoLevel && st.currentLevel === l.index, l.label, () => engine?.setLevel(l.index), `l${l.index}`))}
      {st.audioTracks.length > 1 && <><p className="px-2 pb-1 pt-2 text-xs uppercase text-muted-foreground">{t('player.audio')}</p>{st.audioTracks.map((a) => item(a.active, a.label, () => engine?.setAudio(a.id), `a${a.id}`))}</>}
      {st.textTracks.length > 0 && <><p className="px-2 pb-1 pt-2 text-xs uppercase text-muted-foreground">{t('player.subtitles')}</p>{item(!st.textTracks.some((x) => x.active), t('player.off'), () => engine?.setText(null), 'toff')}{st.textTracks.map((x) => item(x.active, x.label, () => engine?.setText(x.id), `t${x.id}`))}</>}
    </div>
  );
}

/** Google Cast: SDK loaded on demand, only in Chromium browsers, only for HLS/DASH URLs. */
function CastButton({ source, title }: { source?: PlayableSource; title: string }) {
  const { t } = useI18n();
  const [ready, setReady] = useState(false);
  const isChromium = typeof navigator !== 'undefined' && /Chrome\//.test(navigator.userAgent) && !/Edg\//.test(navigator.userAgent);
  useEffect(() => {
    if (!isChromium) return;
    const w = window as unknown as { __onGCastApiAvailable?: (ok: boolean) => void; cast?: { framework?: unknown } };
    if (w.cast?.framework) { setReady(true); return; }
    w.__onGCastApiAvailable = (ok) => {
      if (!ok) return;
      const c = (window as unknown as { cast: { framework: { CastContext: { getInstance(): { setOptions(o: unknown): void } } } }; chrome: { cast: { media: { DEFAULT_MEDIA_RECEIVER_APP_ID: string }; AutoJoinPolicy: { ORIGIN_SCOPED: string } } } });
      c.cast.framework.CastContext.getInstance().setOptions({ receiverApplicationId: c.chrome.cast.media.DEFAULT_MEDIA_RECEIVER_APP_ID, autoJoinPolicy: c.chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED });
      setReady(true);
    };
    if (!document.querySelector('script[data-cast]')) {
      const s = document.createElement('script');
      s.src = 'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1'; s.async = true; s.dataset.cast = '1';
      document.head.appendChild(s);
    }
  }, [isChromium]);
  if (!ready || !source || !['hls', 'dash', 'mp4'].includes(source.type)) return null;
  const cast = async () => {
    const w = window as unknown as { cast: { framework: { CastContext: { getInstance(): { requestSession(): Promise<unknown>; getCurrentSession(): { loadMedia(r: unknown): Promise<unknown> } | null } } } }; chrome: { cast: { media: { MediaInfo: new (u: string, ct: string) => { metadata: unknown; streamType: string }; GenericMediaMetadata: new () => { title: string }; LoadRequest: new (m: unknown) => unknown; StreamType: { LIVE: string } } } } };
    const ctx = w.cast.framework.CastContext.getInstance();
    await ctx.requestSession().catch(() => undefined);
    const session = ctx.getCurrentSession();
    if (!session) return;
    const ct = source.type === 'hls' ? 'application/x-mpegurl' : source.type === 'dash' ? 'application/dash+xml' : 'video/mp4';
    const info = new w.chrome.cast.media.MediaInfo(source.url, ct);
    const md = new w.chrome.cast.media.GenericMediaMetadata(); md.title = title; info.metadata = md; info.streamType = w.chrome.cast.media.StreamType.LIVE;
    await session.loadMedia(new w.chrome.cast.media.LoadRequest(info)).catch(() => undefined);
  };
  return <IconBtn label={t('player.cast')} onClick={() => void cast()}><Cast /></IconBtn>;
}
