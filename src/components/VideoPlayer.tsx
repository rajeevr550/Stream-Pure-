import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ExternalLink,
  Headphones,
  Maximize,
  Minimize,
  Minimize2,
  Pause,
  PictureInPicture2,
  Play,
  RectangleHorizontal,
  RotateCcw,
  RotateCw,
  Settings2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  DoubleTapSeekSeconds,
  MiniPlayerCorner,
  PlaybackRatePreference,
  VideoItem,
  VideoQualityPreference,
} from '../types/video';
import {
  apiUrl,
  isCapacitorNative,
  readNativeBackgroundState,
  stopNativeBackgroundAudio,
  syncNativeBackgroundPlayback,
  updateNativeBackgroundPosition,
} from '../utils/api';
import {
  getSharedBgAudioElement,
  isBgAudioDocumentUnlocked,
  subscribeBgAudioUnlock,
  unlockBgAudioFromGesture,
} from '../utils/bgAudioUnlock';
import {
  extractYouTubeId,
  formatDuration,
  formatQualityLabel,
  mapPreferenceToYouTubeQuality,
  mapYouTubeQualityToPreference,
  resolveMiniPlayerCorner,
  shouldUseLandscapeRotationFallback,
} from '../utils/videoLogic';
import { resolveYouTubeStreamUrlsClient } from '../utils/youtubeClientFallback';

interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  mute: () => void;
  unMute: () => void;
  isMuted: () => boolean;
  setVolume: (volume: number) => void;
  setPlaybackRate: (rate: number) => void;
  getPlaybackQuality?: () => string;
  setPlaybackQuality?: (suggestedQuality: string) => void;
  getAvailableQualityLevels?: () => string[];
  getCurrentTime: () => number;
  getDuration: () => number;
  getVideoLoadedFraction: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

interface YTNamespace {
  Player: new (
    element: HTMLElement | string,
    options: {
      width?: string | number;
      height?: string | number;
      videoId: string;
      host?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: { target: YTPlayerInstance }) => void;
        onStateChange?: (event: { target: YTPlayerInstance; data: number }) => void;
        onError?: (event: { target: YTPlayerInstance; data: number }) => void;
      };
    },
  ) => YTPlayerInstance;
  PlayerState?: {
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<YTNamespace> | null = null;

function loadYouTubeIframeApi(): Promise<YTNamespace> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('No window environment'));
  }
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) {
    return ytApiPromise;
  }

  ytApiPromise = new Promise<YTNamespace>((resolve, reject) => {
    const previousReady = window.onYouTubeIframeAPIReady;
    const timeoutId = window.setTimeout(() => {
      ytApiPromise = null;
      reject(new Error('Timed out loading YouTube player API'));
    }, 12000);

    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeoutId);
      if (typeof previousReady === 'function') {
        previousReady();
      }
      if (window.YT?.Player) {
        resolve(window.YT);
      } else {
        ytApiPromise = null;
        reject(new Error('YouTube API initialized without Player'));
      }
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src*="youtube.com/iframe_api"]',
    );
    if (!existingScript) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        window.clearTimeout(timeoutId);
        ytApiPromise = null;
        reject(new Error('Failed to load YouTube player script'));
      };
      document.head.appendChild(script);
    }
  });

  return ytApiPromise;
}

interface VideoPlayerProps {
  video: VideoItem;
  playerMode: 'watch' | 'mini';
  isTheaterMode: boolean;
  backgroundPlay: boolean;
  preferredQuality: VideoQualityPreference;
  defaultPlaybackRate?: PlaybackRatePreference;
  autoLandscapeFullscreen?: boolean;
  doubleTapSeekSeconds?: DoubleTapSeekSeconds;
  defaultMiniCorner?: MiniPlayerCorner;
  playbackSrcOverride?: string | null;
  isOfflineCached?: boolean;
  miniBottomClass?: string;
  hasPrev: boolean;
  hasNext: boolean;
  onToggleTheaterMode: () => void;
  onToggleBackgroundPlay: () => void;
  onChangeQuality: (quality: VideoQualityPreference) => void;
  onChangePlaybackRate?: (rate: PlaybackRatePreference) => void;
  onChangeMiniCorner?: (corner: MiniPlayerCorner) => void;
  onMinimizeToMini: () => void;
  onExpandToWatch: () => void;
  onClosePlayer: () => void;
  onPrevVideo: () => void;
  onNextVideo: () => void;
  onEnded: () => void;
  onOpenSettings?: () => void;
}

const SPEED_OPTIONS: PlaybackRatePreference[] = [0.5, 0.75, 1, 1.25, 1.5, 2];
const DEFAULT_QUALITY_OPTIONS: VideoQualityPreference[] = [
  'auto',
  '1080p',
  '720p',
  '480p',
  '360p',
];

export const VideoPlayer: React.FC<VideoPlayerProps> = ({
  video,
  playerMode,
  isTheaterMode,
  backgroundPlay,
  preferredQuality,
  defaultPlaybackRate = 1,
  autoLandscapeFullscreen = true,
  doubleTapSeekSeconds = 10,
  defaultMiniCorner = 'bottom-right',
  playbackSrcOverride,
  isOfflineCached,
  miniBottomClass,
  hasPrev,
  hasNext,
  onToggleTheaterMode,
  onToggleBackgroundPlay,
  onChangeQuality,
  onChangePlaybackRate,
  onChangeMiniCorner,
  onMinimizeToMini,
  onExpandToWatch,
  onClosePlayer,
  onPrevVideo,
  onNextVideo,
  onEnded,
  onOpenSettings,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const bgAudioRef = useRef<HTMLAudioElement | null>(null);
  const ytHostRef = useRef<HTMLDivElement>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const ytReadyRef = useRef(false);
  const hideControlsTimer = useRef<number | null>(null);
  const bgAudioLoadedSrcRef = useRef('');
  const isBgAudioActiveRef = useRef(false);
  const switchingToBgAudioRef = useRef(false);
  const explicitPauseRef = useRef(false);
  const autoPausedAtRef = useRef(0);
  const pendingYtPlayRef = useRef(false);
  const ytTapFallbackTimerRef = useRef<number | null>(null);
  const wasPlayingInBgEndedRef = useRef(false);
  const nativeBgActiveRef = useRef(false);
  const ytBgRetryCountRef = useRef(0);

  const onEndedRef = useRef(onEnded);
  onEndedRef.current = onEnded;
  const onPrevRef = useRef(onPrevVideo);
  onPrevRef.current = onPrevVideo;
  const onNextRef = useRef(onNextVideo);
  onNextRef.current = onNextVideo;
  const hasPrevRef = useRef(hasPrev);
  hasPrevRef.current = hasPrev;
  const hasNextRef = useRef(hasNext);
  hasNextRef.current = hasNext;
  const backgroundPlayRef = useRef(backgroundPlay);
  backgroundPlayRef.current = backgroundPlay;
  const volumeRef = useRef(0.85);
  const isMutedRef = useRef(false);
  const playbackRateRef = useRef(1);
  const preferredQualityRef = useRef<VideoQualityPreference>(preferredQuality);
  preferredQualityRef.current = preferredQuality;

  const youtubeId = video.youtubeId || extractYouTubeId(video.videoUrl) || '';
  const isYouTube = video.sourceType === 'youtube' || Boolean(youtubeId);
  const [nativeStreamsState, setNativeStreamsState] = useState<{
    videoId: string;
    mp4Url: string | null;
    audioUrl: string | null;
    userAgent: string;
    done: boolean;
  }>({
    videoId: '',
    mp4Url: null,
    audioUrl: null,
    userAgent: '',
    done: false,
  });
  const matchedNativeStreams =
    nativeStreamsState.videoId === video.id ? nativeStreamsState : null;
  const nativeYouTubeMp4Url = matchedNativeStreams?.mp4Url ?? null;
  const nativeYouTubeAudioUrl = matchedNativeStreams?.audioUrl ?? null;
  const nativeYouTubeUserAgent = matchedNativeStreams?.userAgent ?? '';
  const nativeStreamLookupDone =
    !isYouTube || !youtubeId || Boolean(playbackSrcOverride) || Boolean(matchedNativeStreams?.done);
  const [bgAudioUnlocked, setBgAudioUnlocked] = useState(() => isBgAudioDocumentUnlocked());
  const [ytBgAudioStatus, setYtBgAudioStatus] = useState<'idle' | 'checking' | 'ready' | 'unavailable'>('idle');
  const [ytDirectTapRequired, setYtDirectTapRequired] = useState(false);
  const resolvedStreamSrc = playbackSrcOverride || nativeYouTubeMp4Url || video.videoUrl;
  const isHtml5Mode = !isYouTube || Boolean(playbackSrcOverride) || Boolean(nativeYouTubeMp4Url);
  const useYouTubeIframe = !isHtml5Mode;

  const [isPlaying, setIsPlaying] = useState(false);
  const isPlayingRef = useRef(false);
  isPlayingRef.current = isPlaying;
  const useYouTubeIframeRef = useRef(useYouTubeIframe);
  useYouTubeIframeRef.current = useYouTubeIframe;
  const resolvedStreamSrcRef = useRef(resolvedStreamSrc);
  resolvedStreamSrcRef.current = resolvedStreamSrc;
  const nativeYouTubeMp4UrlRef = useRef<string | null>(nativeYouTubeMp4Url);
  nativeYouTubeMp4UrlRef.current = nativeYouTubeMp4Url;
  const nativeYouTubeAudioUrlRef = useRef<string | null>(nativeYouTubeAudioUrl);
  nativeYouTubeAudioUrlRef.current = nativeYouTubeAudioUrl;
  const nativeYouTubeUserAgentRef = useRef(nativeYouTubeUserAgent);
  nativeYouTubeUserAgentRef.current = nativeYouTubeUserAgent;
  const nativeStreamLookupDoneRef = useRef(nativeStreamLookupDone);
  nativeStreamLookupDoneRef.current = nativeStreamLookupDone;
  const [currentTime, setCurrentTime] = useState(0);
  const currentTimeRef = useRef(0);
  currentTimeRef.current = currentTime;
  const [duration, setDuration] = useState(video.durationSeconds || 0);
  const durationRef = useRef(duration);
  durationRef.current = duration;
  const videoMetaRef = useRef(video);
  videoMetaRef.current = video;
  const [bufferedPercent, setBufferedPercent] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<number>(defaultPlaybackRate);
  const [isSpeedMenuOpen, setIsSpeedMenuOpen] = useState(false);
  const [isQualityMenuOpen, setIsQualityMenuOpen] = useState(false);
  const [availableQualities, setAvailableQualities] =
    useState<VideoQualityPreference[]>(DEFAULT_QUALITY_OPTIONS);
  const [nativeResolution, setNativeResolution] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isSoftwareFullscreen, setIsSoftwareFullscreen] = useState(false);
  const [landscapeRotationDisabled, setLandscapeRotationDisabled] = useState(
    !autoLandscapeFullscreen,
  );
  const [viewportSize, setViewportSize] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1440,
    height: typeof window !== 'undefined' ? window.innerHeight : 900,
  }));
  const [centerTapFeedback, setCenterTapFeedback] = useState<'play' | 'pause' | null>(null);
  const [seekFeedback, setSeekFeedback] = useState<{ side: 'left' | 'right'; label: string } | null>(
    null,
  );
  const tapFeedbackTimer = useRef<number | null>(null);
  const seekFeedbackTimer = useRef<number | null>(null);
  const [isPipActive, setIsPipActive] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [miniCorner, setMiniCorner] = useState<MiniPlayerCorner>(defaultMiniCorner);
  const [miniDragOffset, setMiniDragOffset] = useState({ x: 0, y: 0 });
  const miniDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const lastDragEndedAtRef = useRef(0);
  const [ytRetrySeed, setYtRetrySeed] = useState(0);

  volumeRef.current = volume;
  isMutedRef.current = isMuted;
  playbackRateRef.current = playbackRate;

  const supportsPip =
    typeof document !== 'undefined' &&
    'pictureInPictureEnabled' in document &&
    document.pictureInPictureEnabled;

  // Reset drag offset whenever switching back to watch view
  useEffect(() => {
    if (playerMode === 'watch') {
      setMiniDragOffset({ x: 0, y: 0 });
      miniDragRef.current = null;
    }
  }, [playerMode]);

  // Sync live changes from Settings into the active player
  useEffect(() => {
    setPlaybackRate(defaultPlaybackRate);
    playbackRateRef.current = defaultPlaybackRate;
    if (useYouTubeIframe) {
      if (ytPlayerRef.current && ytReadyRef.current) {
        ytPlayerRef.current.setPlaybackRate(defaultPlaybackRate);
      }
    } else if (videoRef.current) {
      videoRef.current.playbackRate = defaultPlaybackRate;
    }
  }, [defaultPlaybackRate, useYouTubeIframe]);

  useEffect(() => {
    setMiniCorner(defaultMiniCorner);
  }, [defaultMiniCorner]);

  useEffect(() => {
    setLandscapeRotationDisabled(!autoLandscapeFullscreen);
  }, [autoLandscapeFullscreen]);

  // Resolve direct YouTube MP4 + Audio streams inside APK (and best-effort audio fallback in web browser)
  useEffect(() => {
    setYtBgAudioStatus('idle');
    setYtDirectTapRequired(false);
    bgAudioLoadedSrcRef.current = '';
    explicitPauseRef.current = false;
    autoPausedAtRef.current = 0;
    pendingYtPlayRef.current = false;
    if (ytTapFallbackTimerRef.current !== null) {
      window.clearTimeout(ytTapFallbackTimerRef.current);
      ytTapFallbackTimerRef.current = null;
    }
    ytBgRetryCountRef.current = 0;

    if (bgAudioRef.current && isBgAudioActiveRef.current) {
      bgAudioRef.current.pause();
      isBgAudioActiveRef.current = false;
      switchingToBgAudioRef.current = false;
    }

    if (!isYouTube || !youtubeId || playbackSrcOverride) {
      setNativeStreamsState({
        videoId: video.id,
        mp4Url: null,
        audioUrl: null,
        userAgent: '',
        done: true,
      });
      return;
    }

    setNativeStreamsState({
      videoId: video.id,
      mp4Url: null,
      audioUrl: null,
      userAgent: '',
      done: false,
    });

    let cancelled = false;
    if (isCapacitorNative()) {
      setYtBgAudioStatus('checking');
      void resolveYouTubeStreamUrlsClient(youtubeId)
        .then((streams) => {
          if (cancelled) return;
          const mp4Url = streams?.muxedVideoUrl || null;
          const audioUrl = streams?.audioUrl || null;
          const userAgent = streams?.userAgent || '';

          setNativeStreamsState({
            videoId: video.id,
            mp4Url,
            audioUrl,
            userAgent,
            done: true,
          });
          setYtBgAudioStatus(audioUrl || mp4Url ? 'ready' : 'unavailable');

          const isBgTrackAdvance =
            (nativeBgActiveRef.current ||
              (typeof document !== 'undefined' && document.visibilityState === 'hidden')) &&
            backgroundPlayRef.current &&
            wasPlayingInBgEndedRef.current &&
            !explicitPauseRef.current;

          if (!mp4Url && audioUrl && isBgTrackAdvance) {
            wasPlayingInBgEndedRef.current = false;
            nativeBgActiveRef.current = true;
            setIsPlaying(true);
            syncNativeBackgroundPlayback({
              enabled: true,
              playing: true,
              inBackground: true,
              audioUrl,
              fallbackUrl: audioUrl,
              userAgent,
              title: videoMetaRef.current.title,
              channelName: videoMetaRef.current.channelName,
              thumbnailUrl: videoMetaRef.current.thumbnailUrl || '',
              positionMs: 0,
              durationMs: Math.round((videoMetaRef.current.durationSeconds || 0) * 1000),
              playbackRate: playbackRateRef.current,
              hasPrev: hasPrevRef.current,
              hasNext: hasNextRef.current,
            });
          } else if (!mp4Url && !audioUrl && nativeBgActiveRef.current) {
            nativeBgActiveRef.current = false;
            stopNativeBackgroundAudio();
          }
        })
        .catch(() => {
          if (cancelled) return;
          setNativeStreamsState({
            videoId: video.id,
            mp4Url: null,
            audioUrl: null,
            userAgent: '',
            done: true,
          });
          setYtBgAudioStatus('unavailable');
          if (nativeBgActiveRef.current) {
            nativeBgActiveRef.current = false;
            stopNativeBackgroundAudio();
          }
        });
    } else {
      setNativeStreamsState({
        videoId: video.id,
        mp4Url: null,
        audioUrl: null,
        userAgent: '',
        done: true,
      });
      setYtBgAudioStatus('checking');
      void fetch(apiUrl(`/api/youtube/audio-info?id=${encodeURIComponent(youtubeId)}`))
        .then((r) => (r.ok ? r.json() : null))
        .then((payload: { available?: boolean; streamUrl?: string } | null) => {
          if (cancelled) return;
          if (payload?.available && payload.streamUrl) {
            setNativeStreamsState({
              videoId: video.id,
              mp4Url: null,
              audioUrl: apiUrl(payload.streamUrl),
              userAgent: '',
              done: true,
            });
            setYtBgAudioStatus('ready');
          } else {
            setYtBgAudioStatus('unavailable');
          }
        })
        .catch(() => {
          if (!cancelled) {
            setYtBgAudioStatus('unavailable');
          }
        });
    }

    return () => {
      cancelled = true;
    };
  }, [isYouTube, youtubeId, playbackSrcOverride, video.id, ytRetrySeed]);

  // Initialize HTML5 <video> when playing direct stream, offline cached blob, or local file
  useEffect(() => {
    if (useYouTubeIframe || !nativeStreamLookupDone) return;

    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(video.durationSeconds || 0);
    setBufferedPercent(0);
    setStreamError(null);
    setControlsVisible(true);
    setIsSpeedMenuOpen(false);
    setIsQualityMenuOpen(false);
    setNativeResolution(null);
    setAvailableQualities(DEFAULT_QUALITY_OPTIONS);

    const isInBgAdvance =
      (nativeBgActiveRef.current ||
        isBgAudioActiveRef.current ||
        (typeof document !== 'undefined' && document.visibilityState === 'hidden')) &&
      backgroundPlayRef.current &&
      wasPlayingInBgEndedRef.current &&
      !explicitPauseRef.current;

    // If auto-advancing or skipping via notification while still in background, resume directly in background audio
    if (isInBgAdvance) {
      wasPlayingInBgEndedRef.current = false;
      const muxedHttpUrl =
        nativeYouTubeMp4Url && nativeYouTubeMp4Url.startsWith('http')
          ? nativeYouTubeMp4Url
          : resolvedStreamSrc.startsWith('http')
            ? resolvedStreamSrc
            : '';
      const audioHttpUrl = nativeYouTubeAudioUrl || '';
      const primaryBgHttpUrl = audioHttpUrl || muxedHttpUrl;
      const fallbackBgHttpUrl =
        muxedHttpUrl && muxedHttpUrl !== primaryBgHttpUrl ? muxedHttpUrl : audioHttpUrl;
      if (isCapacitorNative() && primaryBgHttpUrl) {
        nativeBgActiveRef.current = true;
        setIsPlaying(true);
        syncNativeBackgroundPlayback({
          enabled: true,
          playing: true,
          inBackground: true,
          audioUrl: primaryBgHttpUrl,
          fallbackUrl: fallbackBgHttpUrl,
          userAgent: nativeYouTubeUserAgent,
          title: video.title,
          channelName: video.channelName,
          thumbnailUrl: video.thumbnailUrl || '',
          positionMs: 0,
          durationMs: Math.round((video.durationSeconds || 0) * 1000),
          playbackRate: playbackRateRef.current,
          hasPrev: hasPrevRef.current,
          hasNext: hasNextRef.current,
        });
        return;
      }

      const audioEl = bgAudioRef.current;
      const bgSrc = nativeYouTubeAudioUrl || resolvedStreamSrc;
      if (audioEl && bgSrc) {
        isBgAudioActiveRef.current = true;
        bgAudioLoadedSrcRef.current = bgSrc;
        audioEl.src = bgSrc;
        audioEl.playbackRate = playbackRateRef.current;
        audioEl.volume = volumeRef.current;
        audioEl.muted = isMutedRef.current;
        void audioEl
          .play()
          .then(() => {
            setIsPlaying(true);
          })
          .catch(() => {
            isBgAudioActiveRef.current = false;
          });
        return;
      }
    }
    wasPlayingInBgEndedRef.current = false;

    const el = videoRef.current;
    if (!el) return;
    el.playbackRate = playbackRateRef.current;
    el.volume = volumeRef.current;
    el.muted = isMutedRef.current;

    const attemptPlay = el.play();
    if (attemptPlay && typeof attemptPlay.catch === 'function') {
      attemptPlay
        .then(() => {
          setIsPlaying(true);
        })
        .catch(() => {
          setIsPlaying(false);
        });
    }
  }, [
    useYouTubeIframe,
    nativeStreamLookupDone,
    video.id,
    resolvedStreamSrc,
    nativeYouTubeMp4Url,
    nativeYouTubeAudioUrl,
    nativeYouTubeUserAgent,
    video.title,
    video.channelName,
    video.thumbnailUrl,
    video.durationSeconds,
  ]);

  // Initialize YouTube IFrame API player when playing YouTube video
  useEffect(() => {
    if (!useYouTubeIframe || !youtubeId || !nativeStreamLookupDone) return;

    let cancelled = false;
    ytReadyRef.current = false;
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(video.durationSeconds || 0);
    setBufferedPercent(0);
    setStreamError(null);
    setControlsVisible(true);
    setIsSpeedMenuOpen(false);
    setIsQualityMenuOpen(false);
    setNativeResolution(null);

    const syncYoutubeQualities = (player: YTPlayerInstance) => {
      try {
        const levels = player.getAvailableQualityLevels?.() || [];
        if (levels.length > 0) {
          const mapped = Array.from(
            new Set<VideoQualityPreference>([
              'auto',
              ...levels
                .map((lvl) => mapYouTubeQualityToPreference(lvl))
                .filter((q) => q !== 'auto'),
            ]),
          );
          if (mapped.length > 1) {
            setAvailableQualities(mapped);
          }
        }
      } catch {
        // Ignore YT quality read errors
      }
    };

    const host = ytHostRef.current;
    if (!host) return;
    host.innerHTML = '';
    const mount = document.createElement('div');
    mount.className = 'h-full w-full';
    host.appendChild(mount);

    loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled || !host.isConnected) return;

        const playerVars: Record<string, string | number> = {
          autoplay: 1,
          controls: 0,
          modestbranding: 1,
          rel: 0,
          playsinline: 1,
          enablejsapi: 1,
          iv_load_policy: 3,
        };
        if (
          typeof window !== 'undefined' &&
          window.location.hostname !== 'localhost' &&
          window.location.protocol.startsWith('http')
        ) {
          playerVars.origin = window.location.origin;
        }

        const player = new YT.Player(mount, {
          width: '100%',
          height: '100%',
          videoId: youtubeId,
          host: isCapacitorNative() ? 'https://www.youtube.com' : 'https://www.youtube-nocookie.com',
          playerVars,
          events: {
            onReady: (event) => {
              if (cancelled) return;
              ytReadyRef.current = true;
              const target = event.target;
              try {
                target.setVolume(Math.round(volumeRef.current * 100));
                if (isMutedRef.current) {
                  target.mute();
                } else {
                  target.unMute();
                }
                target.setPlaybackRate(playbackRateRef.current);
                if (preferredQualityRef.current !== 'auto') {
                  target.setPlaybackQuality?.(
                    mapPreferenceToYouTubeQuality(preferredQualityRef.current),
                  );
                }
                syncYoutubeQualities(target);
                const d = target.getDuration();
                if (Number.isFinite(d) && d > 0) {
                  setDuration(d);
                }
                pendingYtPlayRef.current = false;
                target.playVideo();
              } catch {
                // Ignore transient YT API readiness errors
              }
            },
            onStateChange: (event) => {
              if (cancelled) return;
              const state = event.data;
              if (state === 1) {
                ytBgRetryCountRef.current = 0;
                autoPausedAtRef.current = 0;
                pendingYtPlayRef.current = false;
                if (ytTapFallbackTimerRef.current !== null) {
                  window.clearTimeout(ytTapFallbackTimerRef.current);
                  ytTapFallbackTimerRef.current = null;
                }
                setYtDirectTapRequired(false);
                setIsPlaying(true);
                syncYoutubeQualities(event.target);
                try {
                  const d = event.target.getDuration();
                  if (Number.isFinite(d) && d > 0) {
                    setDuration(d);
                  }
                } catch {
                  // Ignore
                }
              } else if (state === 2 || state === -1) {
                if (switchingToBgAudioRef.current) {
                  return;
                }
                if (state === 2 && !explicitPauseRef.current) {
                  autoPausedAtRef.current = Date.now();
                }
                if (
                  state === 2 &&
                  typeof document !== 'undefined' &&
                  document.visibilityState === 'hidden' &&
                  backgroundPlayRef.current &&
                  !explicitPauseRef.current &&
                  ytBgRetryCountRef.current < 3
                ) {
                  ytBgRetryCountRef.current += 1;
                  window.setTimeout(() => {
                    if (
                      !cancelled &&
                      document.visibilityState === 'hidden' &&
                      backgroundPlayRef.current &&
                      !explicitPauseRef.current
                    ) {
                      try {
                        event.target.playVideo();
                      } catch {
                        // Ignore
                      }
                    }
                  }, 250);
                  return;
                }
                setIsPlaying(false);
              } else if (state === 0) {
                autoPausedAtRef.current = 0;
                setIsPlaying(false);
                if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
                  wasPlayingInBgEndedRef.current = true;
                }
                onEndedRef.current();
              }
            },
            onError: (event) => {
              if (cancelled) return;
              setIsPlaying(false);
              const code = event.data;
              if (code === 101 || code === 150) {
                setStreamError(
                  'This creator disabled embedded playback outside YouTube. Watch directly on YouTube or try another video.',
                );
              } else {
                setStreamError(
                  'Unable to load this YouTube video stream right now. Retry or open on YouTube.',
                );
              }
            },
          },
        });

        ytPlayerRef.current = player;
      })
      .catch(() => {
        if (!cancelled) {
          setIsPlaying(false);
          setStreamError(
            'YouTube player could not initialize in this network environment. Retry or open directly on YouTube.',
          );
        }
      });

    return () => {
      cancelled = true;
      ytReadyRef.current = false;
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy();
        } catch {
          // Ignore destroy failure
        }
        ytPlayerRef.current = null;
      }
      if (host) {
        host.innerHTML = '';
      }
    };
  }, [useYouTubeIframe, nativeStreamLookupDone, youtubeId, video.id, video.durationSeconds, ytRetrySeed]);

  // Poll YouTube timeline progress cleanly
  useEffect(() => {
    if (!useYouTubeIframe) return;
    const timer = window.setInterval(() => {
      const player = ytPlayerRef.current;
      if (!player || !ytReadyRef.current) return;
      try {
        const cur = player.getCurrentTime();
        const dur = player.getDuration();
        const frac = player.getVideoLoadedFraction();
        if (Number.isFinite(cur) && cur >= 0) {
          setCurrentTime(cur);
        }
        if (Number.isFinite(dur) && dur > 0) {
          setDuration(dur);
        }
        if (Number.isFinite(frac) && frac >= 0) {
          setBufferedPercent(Math.min(100, frac * 100));
        }
      } catch {
        // Ignore polling error while switching tracks
      }
    }, 250);

    return () => window.clearInterval(timer);
  }, [useYouTubeIframe, video.id]);

  const scheduleControlsHide = useCallback(() => {
    if (hideControlsTimer.current) {
      window.clearTimeout(hideControlsTimer.current);
    }
    setControlsVisible(true);
    if (isPlaying) {
      hideControlsTimer.current = window.setTimeout(() => {
        setControlsVisible(false);
        setIsSpeedMenuOpen(false);
        setIsQualityMenuOpen(false);
      }, 2800);
    }
  }, [isPlaying]);

  useEffect(() => {
    if (!isPlaying) {
      setControlsVisible(true);
      if (hideControlsTimer.current) {
        window.clearTimeout(hideControlsTimer.current);
      }
    } else {
      scheduleControlsHide();
    }
    return () => {
      if (hideControlsTimer.current) {
        window.clearTimeout(hideControlsTimer.current);
      }
    };
  }, [isPlaying, scheduleControlsHide]);

  const primeBgAudio = useCallback(() => {
    unlockBgAudioFromGesture();
  }, []);

  // Attach listeners to the persistent pre-unlocked shared <audio> element and keep bgSrc preloaded
  useEffect(() => {
    const audioEl = getSharedBgAudioElement();
    bgAudioRef.current = audioEl;
    if (!audioEl) return;

    const handlePlay = () => {
      if (!isBgAudioActiveRef.current) return;
      explicitPauseRef.current = false;
      setIsPlaying(true);
    };
    const handlePause = () => {
      if (!isBgAudioActiveRef.current) return;
      if (explicitPauseRef.current) {
        setIsPlaying(false);
      }
    };
    const handleLoadedMetadata = () => {
      if (!isBgAudioActiveRef.current) return;
      if (Number.isFinite(audioEl.duration) && audioEl.duration > 0) {
        setDuration(audioEl.duration);
      }
    };
    const handleTimeUpdate = () => {
      if (!isBgAudioActiveRef.current) return;
      setCurrentTime(audioEl.currentTime);
      if (
        typeof navigator !== 'undefined' &&
        'mediaSession' in navigator &&
        typeof navigator.mediaSession.setPositionState === 'function' &&
        Number.isFinite(audioEl.duration) &&
        audioEl.duration > 0
      ) {
        try {
          navigator.mediaSession.setPositionState({
            duration: audioEl.duration,
            playbackRate: audioEl.playbackRate || 1,
            position: Math.min(audioEl.duration, Math.max(0, audioEl.currentTime)),
          });
        } catch {
          // Ignore unsupported setPositionState
        }
      }
    };
    const handleEnded = () => {
      if (!isBgAudioActiveRef.current) return;
      isBgAudioActiveRef.current = false;
      switchingToBgAudioRef.current = false;
      wasPlayingInBgEndedRef.current = true;
      setIsPlaying(false);
      onEndedRef.current();
    };

    audioEl.addEventListener('play', handlePlay);
    audioEl.addEventListener('pause', handlePause);
    audioEl.addEventListener('loadedmetadata', handleLoadedMetadata);
    audioEl.addEventListener('timeupdate', handleTimeUpdate);
    audioEl.addEventListener('ended', handleEnded);

    return () => {
      audioEl.removeEventListener('play', handlePlay);
      audioEl.removeEventListener('pause', handlePause);
      audioEl.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audioEl.removeEventListener('timeupdate', handleTimeUpdate);
      audioEl.removeEventListener('ended', handleEnded);
      audioEl.pause();
    };
  }, []);

  // Unlock background <audio> on earliest valid user gesture (click/touchend/keydown)
  useEffect(() => {
    if (isBgAudioDocumentUnlocked()) {
      setBgAudioUnlocked(true);
    }
    const unsubGlobal = subscribeBgAudioUnlock(() => {
      setBgAudioUnlocked(true);
    });
    const onFirstGesture = () => {
      primeBgAudio();
    };
    window.addEventListener('click', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('touchend', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('keydown', onFirstGesture, { capture: true, passive: true });
    return () => {
      unsubGlobal();
      window.removeEventListener('click', onFirstGesture, { capture: true });
      window.removeEventListener('touchend', onFirstGesture, { capture: true });
      window.removeEventListener('keydown', onFirstGesture, { capture: true });
    };
  }, [primeBgAudio]);

  // Preload active track's audio stream onto the unlocked shared <audio> element while visible
  useEffect(() => {
    if (!bgAudioUnlocked || isBgAudioActiveRef.current) return;
    const audioEl = bgAudioRef.current;
    const bgSrc = nativeYouTubeAudioUrl || (!useYouTubeIframe ? resolvedStreamSrc : null);
    if (!audioEl || !bgSrc) return;
    const currentAttrSrc = audioEl.getAttribute('src') || '';
    if (bgAudioLoadedSrcRef.current === bgSrc && currentAttrSrc === bgSrc) return;
    bgAudioLoadedSrcRef.current = bgSrc;
    audioEl.src = bgSrc;
    audioEl.preload = 'auto';
    audioEl.load();
  }, [bgAudioUnlocked, nativeYouTubeAudioUrl, resolvedStreamSrc, useYouTubeIframe]);

  const playMedia = useCallback(() => {
    setStreamError(null);
    explicitPauseRef.current = false;
    autoPausedAtRef.current = 0;
    primeBgAudio();

    if (nativeBgActiveRef.current) {
      setIsPlaying(true);
      const meta = videoMetaRef.current;
      const muxedHttp =
        nativeYouTubeMp4UrlRef.current && nativeYouTubeMp4UrlRef.current.startsWith('http')
          ? nativeYouTubeMp4UrlRef.current
          : resolvedStreamSrcRef.current.startsWith('http')
            ? resolvedStreamSrcRef.current
            : '';
      const audioHttp = nativeYouTubeAudioUrlRef.current || '';
      const primaryUrl = audioHttp || muxedHttp;
      const fallbackUrl = muxedHttp && muxedHttp !== primaryUrl ? muxedHttp : audioHttp;
      syncNativeBackgroundPlayback({
        enabled: backgroundPlayRef.current,
        playing: true,
        inBackground: true,
        audioUrl: primaryUrl,
        fallbackUrl,
        userAgent: nativeYouTubeUserAgentRef.current,
        title: meta.title,
        channelName: meta.channelName,
        thumbnailUrl: meta.thumbnailUrl || '',
        positionMs: Math.round(currentTimeRef.current * 1000),
        durationMs: Math.round(durationRef.current * 1000),
        playbackRate: playbackRateRef.current,
        hasPrev: hasPrevRef.current,
        hasNext: hasNextRef.current,
      });
      return;
    }

    if (isBgAudioActiveRef.current && bgAudioRef.current) {
      const p = bgAudioRef.current.play();
      if (p && typeof p.catch === 'function') {
        p.then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
      } else {
        setIsPlaying(true);
      }
      return;
    }

    if (useYouTubeIframe) {
      const player = ytPlayerRef.current;
      if (player && ytReadyRef.current) {
        pendingYtPlayRef.current = false;
        player.playVideo();
        setIsPlaying(true);
        if (ytTapFallbackTimerRef.current !== null) {
          window.clearTimeout(ytTapFallbackTimerRef.current);
        }
        ytTapFallbackTimerRef.current = window.setTimeout(() => {
          ytTapFallbackTimerRef.current = null;
          if (!useYouTubeIframeRef.current || explicitPauseRef.current) return;
          try {
            const st = ytPlayerRef.current?.getPlayerState?.();
            if (st !== 1 && st !== 3) {
              setIsPlaying(false);
              setYtDirectTapRequired(true);
            }
          } catch {
            // Ignore
          }
        }, 1200);
      } else {
        pendingYtPlayRef.current = true;
      }
      return;
    }
    const el = videoRef.current;
    if (!el) return;
    const p = el.play();
    if (p && typeof p.catch === 'function') {
      p.then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
    }
  }, [primeBgAudio, useYouTubeIframe]);

  const pauseMedia = useCallback(() => {
    explicitPauseRef.current = true;
    autoPausedAtRef.current = 0;
    pendingYtPlayRef.current = false;
    if (ytTapFallbackTimerRef.current !== null) {
      window.clearTimeout(ytTapFallbackTimerRef.current);
      ytTapFallbackTimerRef.current = null;
    }
    if (nativeBgActiveRef.current) {
      stopNativeBackgroundAudio();
      nativeBgActiveRef.current = false;
      setIsPlaying(false);
      return;
    }
    if (isBgAudioActiveRef.current && bgAudioRef.current) {
      bgAudioRef.current.pause();
      setIsPlaying(false);
      return;
    }
    if (useYouTubeIframe) {
      const player = ytPlayerRef.current;
      if (player && ytReadyRef.current) {
        player.pauseVideo();
      }
      setIsPlaying(false);
      return;
    }
    const el = videoRef.current;
    if (!el) return;
    el.pause();
    setIsPlaying(false);
  }, [useYouTubeIframe]);

  const togglePlay = useCallback(() => {
    if (isPlaying) {
      pauseMedia();
    } else {
      playMedia();
    }
  }, [isPlaying, pauseMedia, playMedia]);

  const toggleMute = useCallback(() => {
    if (isBgAudioActiveRef.current && bgAudioRef.current) {
      const nextMuted = !bgAudioRef.current.muted;
      bgAudioRef.current.muted = nextMuted;
      setIsMuted(nextMuted);
      if (!nextMuted && bgAudioRef.current.volume === 0) {
        bgAudioRef.current.volume = 0.5;
        setVolume(0.5);
      }
      return;
    }

    if (useYouTubeIframe) {
      const player = ytPlayerRef.current;
      if (!player || !ytReadyRef.current) return;
      const nextMuted = !isMuted;
      if (nextMuted) {
        player.mute();
      } else {
        player.unMute();
        if (volume === 0) {
          player.setVolume(50);
          setVolume(0.5);
        }
      }
      setIsMuted(nextMuted);
      return;
    }

    const el = videoRef.current;
    if (!el) return;
    const nextMuted = !el.muted;
    el.muted = nextMuted;
    setIsMuted(nextMuted);
    if (!nextMuted && el.volume === 0) {
      el.volume = 0.5;
      setVolume(0.5);
    }
  }, [isMuted, useYouTubeIframe, volume]);

  const seekToTime = useCallback(
    (nextSeconds: number) => {
      const clamped = Math.max(0, duration > 0 ? Math.min(duration, nextSeconds) : nextSeconds);
      setCurrentTime(clamped);
      if (isBgAudioActiveRef.current && bgAudioRef.current) {
        bgAudioRef.current.currentTime = clamped;
        return;
      }
      if (useYouTubeIframe) {
        if (ytPlayerRef.current && ytReadyRef.current) {
          ytPlayerRef.current.seekTo(clamped, true);
        }
        return;
      }
      if (videoRef.current) {
        videoRef.current.currentTime = clamped;
      }
    },
    [duration, useYouTubeIframe],
  );

  const seekBy = useCallback(
    (deltaSeconds: number) => {
      if (isBgAudioActiveRef.current && bgAudioRef.current) {
        const audioEl = bgAudioRef.current;
        const maxTime =
          Number.isFinite(audioEl.duration) && audioEl.duration > 0 ? audioEl.duration : duration;
        const next = Math.max(0, Math.min(maxTime, audioEl.currentTime + deltaSeconds));
        audioEl.currentTime = next;
        setCurrentTime(next);
        return;
      }
      if (useYouTubeIframe) {
        const current =
          ytPlayerRef.current && ytReadyRef.current
            ? ytPlayerRef.current.getCurrentTime()
            : currentTime;
        seekToTime(current + deltaSeconds);
        scheduleControlsHide();
        return;
      }
      const el = videoRef.current;
      if (!el) return;
      const maxTime = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration;
      const next = Math.max(0, Math.min(maxTime, el.currentTime + deltaSeconds));
      el.currentTime = next;
      setCurrentTime(next);
      scheduleControlsHide();
    },
    [currentTime, duration, useYouTubeIframe, scheduleControlsHide, seekToTime],
  );

  const triggerCenterFeedback = useCallback((state: 'play' | 'pause') => {
    if (tapFeedbackTimer.current) {
      window.clearTimeout(tapFeedbackTimer.current);
    }
    setCenterTapFeedback(state);
    tapFeedbackTimer.current = window.setTimeout(() => {
      setCenterTapFeedback(null);
    }, 550);
  }, []);

  const handleMiddleTap = useCallback(() => {
    const nextState: 'play' | 'pause' = isPlaying ? 'pause' : 'play';
    togglePlay();
    triggerCenterFeedback(nextState);
    scheduleControlsHide();
  }, [isPlaying, scheduleControlsHide, togglePlay, triggerCenterFeedback]);

  const handleEdgeSeek = useCallback(
    (direction: -1 | 1) => {
      const delta = direction * doubleTapSeekSeconds;
      seekBy(delta);
      if (seekFeedbackTimer.current) {
        window.clearTimeout(seekFeedbackTimer.current);
      }
      setSeekFeedback({
        side: direction < 0 ? 'left' : 'right',
        label: direction < 0 ? `-${doubleTapSeekSeconds}s` : `+${doubleTapSeekSeconds}s`,
      });
      seekFeedbackTimer.current = window.setTimeout(() => {
        setSeekFeedback(null);
      }, 600);
    },
    [doubleTapSeekSeconds, seekBy],
  );

  const lockLandscapeOrientation = useCallback(async () => {
    if (!autoLandscapeFullscreen) return;
    try {
      const orientation = screen?.orientation as
        | (ScreenOrientation & { lock?: (mode: string) => Promise<void> })
        | undefined;
      if (orientation && typeof orientation.lock === 'function') {
        await orientation.lock('landscape');
      }
    } catch {
      // Portrait-rotation fallback handles mobile/iframe contexts where OS orientation.lock is restricted
    }
  }, [autoLandscapeFullscreen]);

  const unlockOrientation = useCallback(() => {
    try {
      const orientation = screen?.orientation as
        | (ScreenOrientation & { unlock?: () => void })
        | undefined;
      if (orientation && typeof orientation.unlock === 'function') {
        orientation.unlock();
      }
    } catch {
      // Ignore orientation unlock errors
    }
  }, []);

  const effectiveFullscreen = isFullscreen || isSoftwareFullscreen;

  const toggleFullscreen = useCallback(async () => {
    const container = containerRef.current;
    if (!container) return;

    if (effectiveFullscreen) {
      setIsSoftwareFullscreen(false);
      setLandscapeRotationDisabled(false);
      unlockOrientation();
      try {
        if (document.fullscreenElement) {
          await document.exitFullscreen();
        }
      } catch {
        // Ignore fullscreen exit errors
      }
      return;
    }

    setLandscapeRotationDisabled(!autoLandscapeFullscreen);
    try {
      if (container.requestFullscreen) {
        await container.requestFullscreen();
        await lockLandscapeOrientation();
        return;
      }
      const videoEl = videoRef.current as
        | (HTMLVideoElement & { webkitEnterFullscreen?: () => void })
        | null;
      if (videoEl && typeof videoEl.webkitEnterFullscreen === 'function') {
        videoEl.webkitEnterFullscreen();
        await lockLandscapeOrientation();
        return;
      }
    } catch {
      // Fall back to full-viewport software fullscreen + landscape rotation
    }

    setIsSoftwareFullscreen(true);
    await lockLandscapeOrientation();
  }, [autoLandscapeFullscreen, effectiveFullscreen, lockLandscapeOrientation, unlockOrientation]);

  const togglePip = useCallback(async () => {
    const el = videoRef.current;
    if (!el || !supportsPip || useYouTubeIframe) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (el.requestPictureInPicture) {
        await el.requestPictureInPicture();
      }
    } catch {
      // Ignore PiP failures
    }
  }, [useYouTubeIframe, supportsPip]);

  useEffect(() => {
    const updateViewport = () => {
      setViewportSize({ width: window.innerWidth, height: window.innerHeight });
    };
    const onFsChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreen(active);
      updateViewport();
      if (!active) {
        setIsSoftwareFullscreen(false);
        setLandscapeRotationDisabled(false);
        unlockOrientation();
      } else {
        void lockLandscapeOrientation();
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('resize', updateViewport);
    window.addEventListener('orientationchange', updateViewport);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('resize', updateViewport);
      window.removeEventListener('orientationchange', updateViewport);
    };
  }, [lockLandscapeOrientation, unlockOrientation]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    const onEnterPip = () => setIsPipActive(true);
    const onLeavePip = () => setIsPipActive(false);
    el.addEventListener('enterpictureinpicture', onEnterPip);
    el.addEventListener('leavepictureinpicture', onLeavePip);
    return () => {
      el.removeEventListener('enterpictureinpicture', onEnterPip);
      el.removeEventListener('leavepictureinpicture', onLeavePip);
    };
  }, [useYouTubeIframe]);

  // Seamless Background Audio handoff on visibilitychange:
  // Inside Android APK, hands off HTTP streams to native BackgroundAudioService MediaPlayer (survives screen lock!).
  // In Web Browser or offline blobs, hands off to unlocked preloaded <audio> stream (with MediaSession controls).
  useEffect(() => {
    const pauseForegroundMedia = () => {
      if (useYouTubeIframeRef.current && ytPlayerRef.current && ytReadyRef.current) {
        try {
          ytPlayerRef.current.pauseVideo();
        } catch {
          // Ignore
        }
      } else if (videoRef.current) {
        videoRef.current.pause();
      }
    };

    const startWebBgAudio = (audioEl: HTMLAudioElement, bgSrc: string, resumeAt: number, rate: number) => {
      let fgPaused = false;
      const pauseFgOnce = () => {
        if (fgPaused) return;
        fgPaused = true;
        pauseForegroundMedia();
      };

      const applyAudioSeekAndPlay = () => {
        if (!isBgAudioActiveRef.current) return;
        try {
          if (resumeAt > 0 && Number.isFinite(resumeAt)) {
            audioEl.currentTime = resumeAt;
          }
          audioEl.playbackRate = rate;
          audioEl.volume = volumeRef.current;
          audioEl.muted = isMutedRef.current;
        } catch {
          // Ignore seek failure before metadata
        }
        const p = audioEl.play();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            pauseFgOnce();
          }).catch(() => {
            isBgAudioActiveRef.current = false;
            switchingToBgAudioRef.current = false;
            if (!useYouTubeIframeRef.current && videoRef.current) {
              void videoRef.current.play().catch(() => {});
            } else if (useYouTubeIframeRef.current && ytPlayerRef.current && ytReadyRef.current) {
              try {
                ytPlayerRef.current.playVideo();
              } catch {
                // Ignore
              }
            }
          });
        } else {
          pauseFgOnce();
        }
      };

      const currentAttrSrc = audioEl.getAttribute('src') || '';
      if (bgAudioLoadedSrcRef.current === bgSrc && currentAttrSrc === bgSrc) {
        if (audioEl.readyState >= 1) {
          applyAudioSeekAndPlay();
        } else {
          audioEl.addEventListener('loadedmetadata', applyAudioSeekAndPlay, { once: true });
          audioEl.volume = volumeRef.current;
          audioEl.muted = isMutedRef.current;
          const p = audioEl.play();
          if (p && typeof p.then === 'function') {
            p.then(() => pauseFgOnce()).catch(() => {});
          }
        }
      } else {
        bgAudioLoadedSrcRef.current = bgSrc;
        audioEl.src = bgSrc;
        audioEl.preload = 'auto';
        audioEl.load();
        audioEl.addEventListener('loadedmetadata', applyAudioSeekAndPlay, { once: true });
        audioEl.volume = volumeRef.current;
        audioEl.muted = isMutedRef.current;
        const p = audioEl.play();
        if (p && typeof p.then === 'function') {
          p.then(() => pauseFgOnce()).catch(() => {});
        }
      }

      // Safety fallback: pause foreground video quickly so audio doesn't double-play if promise settles slightly later
      window.setTimeout(pauseFgOnce, 120);
    };

    const enterBackgroundAudio = () => {
      if (isCapacitorNative() && nativeBgActiveRef.current) {
        return;
      }
      const wasPlayingAtHide =
        isPlayingRef.current ||
        (!explicitPauseRef.current &&
          autoPausedAtRef.current > 0 &&
          Date.now() - autoPausedAtRef.current < 1800);
      if (!wasPlayingAtHide || explicitPauseRef.current) return;
      autoPausedAtRef.current = 0;

      let resumeAt = currentTimeRef.current || 0;
      let rate = playbackRateRef.current || 1;
      if (useYouTubeIframeRef.current && ytPlayerRef.current && ytReadyRef.current) {
        try {
          resumeAt = ytPlayerRef.current.getCurrentTime() || resumeAt;
        } catch {
          // Ignore
        }
      } else if (videoRef.current) {
        resumeAt = Number.isFinite(videoRef.current.currentTime)
          ? videoRef.current.currentTime
          : resumeAt;
        rate = videoRef.current.playbackRate || rate;
      }

      // 1) Native Android APK: prefer ExoPlayer audio/HLS stream with progressive MP4 fallback
      const nativeMuxedHttp =
        nativeYouTubeMp4UrlRef.current && nativeYouTubeMp4UrlRef.current.startsWith('http')
          ? nativeYouTubeMp4UrlRef.current
          : !useYouTubeIframeRef.current && resolvedStreamSrcRef.current.startsWith('http')
            ? resolvedStreamSrcRef.current
            : '';
      const nativeAudioHttp = nativeYouTubeAudioUrlRef.current || '';
      const primaryNativeUrl = nativeAudioHttp || nativeMuxedHttp;
      const fallbackNativeUrl =
        nativeMuxedHttp && nativeMuxedHttp !== primaryNativeUrl
          ? nativeMuxedHttp
          : nativeAudioHttp;

      if (isCapacitorNative() && primaryNativeUrl) {
        switchingToBgAudioRef.current = true;
        nativeBgActiveRef.current = true;
        pauseForegroundMedia();
        const meta = videoMetaRef.current;
        syncNativeBackgroundPlayback({
          enabled: true,
          playing: true,
          inBackground: true,
          audioUrl: primaryNativeUrl,
          fallbackUrl: fallbackNativeUrl,
          userAgent: nativeYouTubeUserAgentRef.current,
          title: meta.title,
          channelName: meta.channelName,
          thumbnailUrl: meta.thumbnailUrl || '',
          positionMs: Math.round(resumeAt * 1000),
          durationMs: Math.round(durationRef.current * 1000),
          playbackRate: rate,
          hasPrev: hasPrevRef.current,
          hasNext: hasNextRef.current,
        });
        return;
      }

      // 2) Web Browser OR offline cached blob: hand off to pre-unlocked <audio>
      const audioEl = bgAudioRef.current;
      const bgSrc =
        nativeYouTubeAudioUrlRef.current ||
        (!useYouTubeIframeRef.current ? resolvedStreamSrcRef.current : null);

      if (audioEl && bgSrc) {
        switchingToBgAudioRef.current = true;
        isBgAudioActiveRef.current = true;
        startWebBgAudio(audioEl, bgSrc, resumeAt, rate);
        return;
      }

      // 3) Fallback when only YouTube iframe is available
      if (useYouTubeIframeRef.current && ytPlayerRef.current && ytReadyRef.current) {
        window.setTimeout(() => {
          if (
            document.visibilityState === 'hidden' &&
            backgroundPlayRef.current &&
            !explicitPauseRef.current &&
            ytPlayerRef.current &&
            ytReadyRef.current
          ) {
            try {
              if (ytPlayerRef.current.getPlayerState() !== 1) {
                ytPlayerRef.current.playVideo();
              }
            } catch {
              // Ignore
            }
          }
        }, 250);
      }
    };

    const exitBackgroundAudio = () => {
      // 1) Returning from Android native BackgroundAudioService MediaPlayer
      if (isCapacitorNative() && nativeBgActiveRef.current) {
        const st = readNativeBackgroundState();
        stopNativeBackgroundAudio();
        nativeBgActiveRef.current = false;
        switchingToBgAudioRef.current = false;

        const resumeAt = st && st.positionMs > 0 ? st.positionMs / 1000 : currentTimeRef.current;
        const shouldResume = st ? st.isPlaying && !explicitPauseRef.current : isPlayingRef.current;
        if (!st?.isPlaying) {
          explicitPauseRef.current = true;
        }
        setCurrentTime(resumeAt);

        if (!useYouTubeIframeRef.current && videoRef.current) {
          const vEl = videoRef.current;
          const applyVideoResume = () => {
            try {
              if (resumeAt > 0 && Number.isFinite(resumeAt)) {
                vEl.currentTime = resumeAt;
              }
              vEl.playbackRate = playbackRateRef.current;
            } catch {
              // Ignore seek failure
            }
            if (shouldResume) {
              void vEl
                .play()
                .then(() => setIsPlaying(true))
                .catch(() => setIsPlaying(false));
            } else {
              vEl.pause();
              setIsPlaying(false);
            }
          };
          if (vEl.readyState >= 1) {
            applyVideoResume();
          } else {
            vEl.addEventListener('loadedmetadata', applyVideoResume, { once: true });
          }
        } else if (useYouTubeIframeRef.current && ytPlayerRef.current && ytReadyRef.current) {
          try {
            ytPlayerRef.current.seekTo(resumeAt, true);
            if (shouldResume) {
              ytPlayerRef.current.playVideo();
              setIsPlaying(true);
            } else {
              ytPlayerRef.current.pauseVideo();
              setIsPlaying(false);
            }
          } catch {
            // Ignore YT seek/play error
          }
        }
        return;
      }

      // 2) Returning from Web <audio> background mode
      if (!isBgAudioActiveRef.current || !bgAudioRef.current) {
        switchingToBgAudioRef.current = false;
        return;
      }
      const audioEl = bgAudioRef.current;
      const resumeAt = Number.isFinite(audioEl.currentTime) ? audioEl.currentTime : 0;
      const shouldResume = !audioEl.paused && !explicitPauseRef.current;
      audioEl.pause();
      isBgAudioActiveRef.current = false;
      switchingToBgAudioRef.current = false;

      if (!useYouTubeIframeRef.current && videoRef.current) {
        const vEl = videoRef.current;
        const applyVideoResume = () => {
          try {
            if (resumeAt > 0 && Number.isFinite(resumeAt)) {
              vEl.currentTime = resumeAt;
            }
            vEl.playbackRate = playbackRateRef.current;
          } catch {
            // Ignore seek failure
          }
          if (shouldResume) {
            void vEl
              .play()
              .then(() => setIsPlaying(true))
              .catch(() => setIsPlaying(false));
          } else {
            setIsPlaying(false);
          }
        };
        if (vEl.readyState >= 1) {
          applyVideoResume();
        } else {
          vEl.addEventListener('loadedmetadata', applyVideoResume, { once: true });
        }
      } else if (useYouTubeIframeRef.current && ytPlayerRef.current && ytReadyRef.current) {
        try {
          ytPlayerRef.current.seekTo(resumeAt, true);
          if (shouldResume) {
            ytPlayerRef.current.playVideo();
            setIsPlaying(true);
          } else {
            setIsPlaying(false);
          }
        } catch {
          // Ignore YT seek/play error
        }
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        if (!backgroundPlayRef.current) {
          pauseMedia();
          return;
        }
        enterBackgroundAudio();
      } else if (document.visibilityState === 'visible') {
        exitBackgroundAudio();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [pauseMedia]);

  // Listen for Back / Play-Pause / Next / Track-End events from Android Notification & MediaSession
  useEffect(() => {
    const onNativeMediaAction = (event: Event) => {
      const raw = event as CustomEvent<{ action?: string; positionMs?: number }> & {
        action?: string;
        positionMs?: number;
      };
      const detail = raw.detail && typeof raw.detail === 'object' ? raw.detail : raw;
      const action = detail?.action;
      if (!action) return;

      if (action === 'play') {
        explicitPauseRef.current = false;
        setIsPlaying(true);
        if (!nativeBgActiveRef.current && document.visibilityState === 'visible') {
          playMedia();
        }
      } else if (action === 'pause') {
        explicitPauseRef.current = true;
        setIsPlaying(false);
        if (!nativeBgActiveRef.current) {
          pauseMedia();
        }
      } else if (action === 'toggle') {
        if (isPlayingRef.current) {
          pauseMedia();
        } else {
          playMedia();
        }
      } else if (action === 'next') {
        wasPlayingInBgEndedRef.current =
          nativeBgActiveRef.current ||
          isBgAudioActiveRef.current ||
          (typeof document !== 'undefined' && document.visibilityState === 'hidden');
        explicitPauseRef.current = false;
        if (hasNextRef.current) {
          onNextRef.current();
        }
      } else if (action === 'prev') {
        wasPlayingInBgEndedRef.current =
          nativeBgActiveRef.current ||
          isBgAudioActiveRef.current ||
          (typeof document !== 'undefined' && document.visibilityState === 'hidden');
        explicitPauseRef.current = false;
        if (hasPrevRef.current) {
          onPrevRef.current();
        } else {
          seekToTime(0);
        }
      } else if (action === 'seekTo' && typeof detail.positionMs === 'number') {
        seekToTime(detail.positionMs / 1000);
      } else if (action === 'ended') {
        wasPlayingInBgEndedRef.current = true;
        setIsPlaying(false);
        onEndedRef.current();
      } else if (action === 'enteredNativeBg') {
        switchingToBgAudioRef.current = true;
        nativeBgActiveRef.current = true;
        if (useYouTubeIframeRef.current && ytPlayerRef.current && ytReadyRef.current) {
          try {
            ytPlayerRef.current.pauseVideo();
          } catch {
            // Ignore
          }
        } else if (videoRef.current) {
          videoRef.current.pause();
        }
        setIsPlaying(true);
      } else if (action === 'fallbackWebAudio') {
        nativeBgActiveRef.current = false;
        const audioEl = bgAudioRef.current;
        const bgSrc =
          nativeYouTubeAudioUrlRef.current ||
          (!useYouTubeIframeRef.current ? resolvedStreamSrcRef.current : null);
        if (audioEl && bgSrc) {
          isBgAudioActiveRef.current = true;
          bgAudioLoadedSrcRef.current = bgSrc;
          audioEl.src = bgSrc;
          void audioEl.play().catch(() => {
            isBgAudioActiveRef.current = false;
          });
        }
      }
    };

    window.addEventListener('streamPureMediaAction', onNativeMediaAction);
    return () => window.removeEventListener('streamPureMediaAction', onNativeMediaAction);
  }, [pauseMedia, playMedia, seekToTime]);

  // If user turns Background Play OFF while already in background audio mode, stop immediately
  useEffect(() => {
    if (!backgroundPlay && typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      if (nativeBgActiveRef.current) {
        stopNativeBackgroundAudio();
        nativeBgActiveRef.current = false;
      }
      pauseMedia();
    }
  }, [backgroundPlay, pauseMedia]);

  // Sync Background Play & current video metadata with Android Foreground Service notification
  useEffect(() => {
    const inBg = typeof document !== 'undefined' && document.visibilityState === 'hidden';
    if (inBg && nativeBgActiveRef.current) return;
    const muxedHttp =
      nativeYouTubeMp4Url && nativeYouTubeMp4Url.startsWith('http')
        ? nativeYouTubeMp4Url
        : !useYouTubeIframe && resolvedStreamSrc.startsWith('http')
          ? resolvedStreamSrc
          : '';
    const audioHttp = nativeYouTubeAudioUrl || '';
    const primaryUrl = audioHttp || muxedHttp;
    const fallbackUrl = muxedHttp && muxedHttp !== primaryUrl ? muxedHttp : audioHttp;

    syncNativeBackgroundPlayback({
      enabled: backgroundPlay,
      playing: isPlaying,
      inBackground: inBg,
      audioUrl: primaryUrl,
      fallbackUrl,
      userAgent: nativeYouTubeUserAgent,
      title: video.title,
      channelName: video.channelName,
      thumbnailUrl: video.thumbnailUrl || '',
      positionMs: Math.round(currentTimeRef.current * 1000),
      durationMs: Math.round(duration * 1000),
      playbackRate,
      hasPrev,
      hasNext,
    });
  }, [
    backgroundPlay,
    isPlaying,
    nativeYouTubeAudioUrl,
    nativeYouTubeMp4Url,
    nativeYouTubeUserAgent,
    resolvedStreamSrc,
    useYouTubeIframe,
    video.title,
    video.channelName,
    video.thumbnailUrl,
    duration,
    playbackRate,
    hasPrev,
    hasNext,
  ]);

  // Keep native MainActivity playback timestamp updated so instant Java onStop() handoff seeks accurately
  useEffect(() => {
    if (!isCapacitorNative() || !isPlaying || nativeBgActiveRef.current) return;
    const id = window.setInterval(() => {
      if (!nativeBgActiveRef.current) {
        updateNativeBackgroundPosition(currentTimeRef.current * 1000);
      }
    }, 1500);
    return () => window.clearInterval(id);
  }, [isPlaying]);

  useEffect(() => {
    return () => {
      stopNativeBackgroundAudio();
      syncNativeBackgroundPlayback({
        enabled: false,
        playing: false,
        inBackground: false,
        audioUrl: '',
        fallbackUrl: '',
        userAgent: '',
        title: '',
        channelName: '',
        thumbnailUrl: '',
        positionMs: 0,
        durationMs: 0,
        playbackRate: 1,
        hasPrev: false,
        hasNext: false,
      });
      if (bgAudioRef.current) {
        bgAudioRef.current.pause();
      }
      nativeBgActiveRef.current = false;
      isBgAudioActiveRef.current = false;
      switchingToBgAudioRef.current = false;
    };
  }, []);

  // OS / Browser Media Session API integration for background & lock-screen controls (Play/Pause, Back, Next)
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const mediaSession = navigator.mediaSession;

    try {
      if (typeof MediaMetadata !== 'undefined') {
        mediaSession.metadata = new MediaMetadata({
          title: video.title,
          artist: video.channelName,
          album: isYouTube ? 'StreamPure · YouTube' : 'StreamPure',
          artwork: video.thumbnailUrl
            ? [{ src: video.thumbnailUrl, sizes: '480x360', type: 'image/jpeg' }]
            : [],
        });
      }

      mediaSession.setActionHandler('play', () => playMedia());
      mediaSession.setActionHandler('pause', () => pauseMedia());
      mediaSession.setActionHandler('seekbackward', () => seekBy(-10));
      mediaSession.setActionHandler('seekforward', () => seekBy(10));
      mediaSession.setActionHandler('previoustrack', () => {
        if (hasPrev) {
          wasPlayingInBgEndedRef.current =
            typeof document !== 'undefined' && document.visibilityState === 'hidden';
          explicitPauseRef.current = false;
          onPrevRef.current();
        } else {
          seekToTime(0);
        }
      });
      mediaSession.setActionHandler(
        'nexttrack',
        hasNext
          ? () => {
              wasPlayingInBgEndedRef.current =
                typeof document !== 'undefined' && document.visibilityState === 'hidden';
              explicitPauseRef.current = false;
              onNextRef.current();
            }
          : null,
      );
    } catch {
      // Ignore unsupported Media Session handlers
    }

    return () => {
      try {
        mediaSession.setActionHandler('play', null);
        mediaSession.setActionHandler('pause', null);
        mediaSession.setActionHandler('seekbackward', null);
        mediaSession.setActionHandler('seekforward', null);
        mediaSession.setActionHandler('previoustrack', null);
        mediaSession.setActionHandler('nexttrack', null);
      } catch {
        // Ignore cleanup errors
      }
    };
  }, [
    video.title,
    video.channelName,
    video.thumbnailUrl,
    isYouTube,
    hasPrev,
    hasNext,
    playMedia,
    pauseMedia,
    seekBy,
    seekToTime,
  ]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
    } catch {
      // Ignore unsupported playbackState updates
    }
  }, [isPlaying]);

  // Keyboard shortcuts: Space (play/pause), M (mute), F (fullscreen), I (mini-player), B (background play), Arrows (+/-5s)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        toggleMute();
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        void toggleFullscreen();
      } else if (e.key === 'Escape' && isSoftwareFullscreen) {
        e.preventDefault();
        void toggleFullscreen();
      } else if (e.key === 'i' || e.key === 'I') {
        e.preventDefault();
        if (playerMode === 'watch') {
          onMinimizeToMini();
        } else {
          onExpandToWatch();
        }
      } else if (e.key === 'b' || e.key === 'B') {
        e.preventDefault();
        onToggleBackgroundPlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        seekBy(-5);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        seekBy(5);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isSoftwareFullscreen,
    onExpandToWatch,
    onMinimizeToMini,
    onToggleBackgroundPlay,
    playerMode,
    seekBy,
    toggleFullscreen,
    toggleMute,
    togglePlay,
  ]);

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextVol = Number(e.target.value);
    setVolume(nextVol);
    const shouldMute = nextVol === 0;
    setIsMuted(shouldMute);

    if (bgAudioRef.current) {
      bgAudioRef.current.volume = nextVol;
      bgAudioRef.current.muted = shouldMute;
    }

    if (useYouTubeIframe) {
      const player = ytPlayerRef.current;
      if (player && ytReadyRef.current) {
        player.setVolume(Math.round(nextVol * 100));
        if (shouldMute) {
          player.mute();
        } else {
          player.unMute();
        }
      }
      return;
    }

    if (videoRef.current) {
      videoRef.current.volume = nextVol;
      videoRef.current.muted = shouldMute;
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextTime = Number(e.target.value);
    seekToTime(nextTime);
  };

  const handleSpeedSelect = (rate: PlaybackRatePreference) => {
    setPlaybackRate(rate);
    onChangePlaybackRate?.(rate);
    if (bgAudioRef.current) {
      bgAudioRef.current.playbackRate = rate;
    }
    if (useYouTubeIframe) {
      if (ytPlayerRef.current && ytReadyRef.current) {
        ytPlayerRef.current.setPlaybackRate(rate);
      }
    } else if (videoRef.current) {
      videoRef.current.playbackRate = rate;
    }
    setIsSpeedMenuOpen(false);
  };

  const handleQualitySelect = (quality: VideoQualityPreference) => {
    onChangeQuality(quality);
    if (useYouTubeIframe && ytPlayerRef.current && ytReadyRef.current) {
      ytPlayerRef.current.setPlaybackQuality?.(mapPreferenceToYouTubeQuality(quality));
    }
    setIsQualityMenuOpen(false);
  };

  const effectiveDuration = duration > 0 ? duration : 1;
  const progressPercent = Math.min(100, Math.max(0, (currentTime / effectiveDuration) * 100));
  const isMini = playerMode === 'mini';
  const isPortraitViewport = viewportSize.height > viewportSize.width;
  const isLandscapeRotated = shouldUseLandscapeRotationFallback({
    isFullscreen: effectiveFullscreen && !isMini,
    viewportWidth: viewportSize.width,
    viewportHeight: viewportSize.height,
    manualOverride: landscapeRotationDisabled,
  });

  const handleMiniPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isMini) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-mini-control="true"]')) return;
    miniDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
    };
  };

  const handleMiniPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = miniDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) > 8) {
      drag.moved = true;
      e.currentTarget.setPointerCapture?.(e.pointerId);
    }
    if (drag.moved) {
      setMiniDragOffset({ x: dx, y: dy });
    }
  };

  const handleMiniPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = miniDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    miniDragRef.current = null;

    if (drag.moved) {
      lastDragEndedAtRef.current = Date.now();
      try {
        e.currentTarget.releasePointerCapture?.(e.pointerId);
      } catch {
        // Ignore if capture was already released
      }
      const box = containerRef.current?.getBoundingClientRect();
      if (box) {
        const nextCorner = resolveMiniPlayerCorner({
          centerX: box.left + box.width / 2,
          centerY: box.top + box.height / 2,
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
        });
        setMiniCorner(nextCorner);
        onChangeMiniCorner?.(nextCorner);
      }
      setMiniDragOffset({ x: 0, y: 0 });
    }
  };

  const isDraggingMini = miniDragOffset.x !== 0 || miniDragOffset.y !== 0;
  const miniHorizontalClass = miniCorner.endsWith('left')
    ? 'left-2 sm:left-4'
    : 'right-2 sm:right-4';
  const miniVerticalClass = miniCorner.startsWith('top')
    ? 'top-[84px] sm:top-[72px]'
    : miniBottomClass || 'bottom-3 sm:bottom-4';

  return (
    <div
      ref={containerRef}
      data-testid={isMini ? 'mini-player' : 'video-player'}
      data-mini-corner={isMini ? miniCorner : undefined}
      data-fullscreen={effectiveFullscreen ? 'true' : 'false'}
      data-fullscreen-landscape={
        effectiveFullscreen && !isMini && (!isPortraitViewport || isLandscapeRotated)
          ? 'true'
          : 'false'
      }
      aria-label={isMini ? `Mini-player: ${video.title}` : `Video player: ${video.title}`}
      onPointerDown={isMini ? handleMiniPointerDown : undefined}
      onPointerMove={isMini ? handleMiniPointerMove : undefined}
      onPointerUp={isMini ? handleMiniPointerUp : undefined}
      onPointerCancel={isMini ? handleMiniPointerUp : undefined}
      style={
        isMini && isDraggingMini
          ? { transform: `translate3d(${miniDragOffset.x}px, ${miniDragOffset.y}px, 0)` }
          : undefined
      }
      className={
        isMini
          ? `fixed z-40 w-[192px] touch-none overflow-hidden rounded-xl bg-black shadow-[0_10px_30px_rgba(0,0,0,0.72)] ring-1 ring-white/15 sm:w-[244px] ${miniHorizontalClass} ${miniVerticalClass} ${
              !isDraggingMini ? 'transition-[top,bottom,left,right,transform] duration-200' : ''
            }`
          : effectiveFullscreen
            ? 'fixed inset-0 z-[70] flex items-center justify-center bg-black'
            : 'w-full'
      }
    >
      {/* Persistent Media Surface (NEVER unmounts between Watch, Theater, and Floating Mini-Player) */}
      <div
        onMouseMove={scheduleControlsHide}
        onTouchStart={scheduleControlsHide}
        onMouseLeave={() => {
          if (isPlaying) {
            setControlsVisible(false);
            setIsSpeedMenuOpen(false);
            setIsQualityMenuOpen(false);
          }
        }}
        style={
          isLandscapeRotated
            ? {
                width: '100dvh',
                height: '100dvw',
                transform: 'rotate(90deg)',
                transformOrigin: 'center center',
              }
            : undefined
        }
        className={`group relative overflow-hidden bg-black select-none ${
          isMini
            ? 'aspect-video w-full'
            : effectiveFullscreen
              ? isLandscapeRotated
                ? 'shrink-0 rounded-none'
                : 'h-full w-full rounded-none'
              : isTheaterMode
                ? 'aspect-[21/9] w-full max-h-[72vh] rounded-none sm:rounded-xl'
                : 'aspect-video w-full rounded-none sm:rounded-xl'
        }`}
      >
        {useYouTubeIframe ? (
          <div
            ref={ytHostRef}
            className={`h-full w-full ${
              ytDirectTapRequired && !isPlaying && !isMini ? 'pointer-events-auto' : 'pointer-events-none'
            }`}
          />
        ) : (
          <video
            ref={videoRef}
            src={resolvedStreamSrc}
            poster={video.thumbnailUrl}
            playsInline
            preload="metadata"
            onPlay={() => {
              explicitPauseRef.current = false;
              autoPausedAtRef.current = 0;
              switchingToBgAudioRef.current = false;
              setIsPlaying(true);
            }}
            onPause={() => {
              if (switchingToBgAudioRef.current) return;
              if (!explicitPauseRef.current) {
                autoPausedAtRef.current = Date.now();
              }
              if (
                typeof document !== 'undefined' &&
                document.visibilityState === 'hidden' &&
                backgroundPlayRef.current &&
                !explicitPauseRef.current
              ) {
                return;
              }
              setIsPlaying(false);
            }}
            onEnded={() => {
              setIsPlaying(false);
              if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
                wasPlayingInBgEndedRef.current = true;
              }
              onEndedRef.current();
            }}
            onLoadedMetadata={(e) => {
              const el = e.currentTarget;
              if (Number.isFinite(el.duration) && el.duration > 0) {
                setDuration(el.duration);
              }
              if (el.videoWidth > 0 && el.videoHeight > 0) {
                setNativeResolution(`${el.videoWidth}×${el.videoHeight}`);
              }
              el.playbackRate = playbackRateRef.current;
            }}
            onTimeUpdate={(e) => {
              const el = e.currentTarget;
              setCurrentTime(el.currentTime);
              if (el.buffered.length > 0 && el.duration > 0) {
                const end = el.buffered.end(el.buffered.length - 1);
                setBufferedPercent(Math.min(100, (end / el.duration) * 100));
              }
            }}
            onError={() => {
              setIsPlaying(false);
              if (nativeYouTubeMp4Url) {
                setNativeStreamsState((prev) =>
                  prev.videoId === video.id ? { ...prev, mp4Url: null, done: true } : prev,
                );
                return;
              }
              setStreamError(
                'Unable to load this video stream. Verify the URL or try another video.',
              );
            }}
            className={`pointer-events-none h-full w-full ${
              isMini ? 'object-cover' : 'object-contain'
            }`}
          />
        )}

        {/* Watch View Touch & Click Gestures Layer: Middle Tap -> Play/Pause, Side Double-Tap -> Seek +/-10s */}
        {!streamError && !isMini && !(useYouTubeIframe && ytDirectTapRequired && !isPlaying) && (
          <div className="absolute inset-0 z-10 flex items-stretch">
            <div
              onClick={scheduleControlsHide}
              onDoubleClick={() => handleEdgeSeek(-1)}
              aria-hidden="true"
              className="h-full w-[18%] cursor-pointer touch-manipulation"
            />

            <button
              type="button"
              data-testid="player-middle-touch"
              onClick={handleMiddleTap}
              onDoubleClick={() => void toggleFullscreen()}
              aria-label={isPlaying ? 'Pause video' : 'Play video'}
              className="relative flex h-full flex-1 cursor-pointer items-center justify-center touch-manipulation focus:outline-none"
            >
              {/* Initial Paused Affordance */}
              {!isPlaying && !centerTapFeedback && (
                <span className="flex h-14 w-14 items-center justify-center rounded-full bg-red-600/95 text-white shadow-xl transition-transform hover:scale-105 sm:h-16 sm:w-16">
                  <Play className="ml-1 h-6 w-6 fill-current sm:h-7 sm:w-7" />
                </span>
              )}

              {/* Animated Middle-Touch Play / Pause Feedback */}
              {centerTapFeedback && (
                <span className="flex h-14 w-14 items-center justify-center rounded-full bg-black/70 text-white shadow-xl backdrop-blur-xs transition-transform">
                  {centerTapFeedback === 'play' ? (
                    <Play className="ml-0.5 h-6 w-6 fill-current" />
                  ) : (
                    <Pause className="h-6 w-6 fill-current" />
                  )}
                </span>
              )}
            </button>

            <div
              onClick={scheduleControlsHide}
              onDoubleClick={() => handleEdgeSeek(1)}
              aria-hidden="true"
              className="h-full w-[18%] cursor-pointer touch-manipulation"
            />
          </div>
        )}

        {/* YouTube App Floating Mini-Player Overlay: Tap Video -> Expand, Top-Left -> Pause/Play, Top-Right -> Close, Bottom -> Red Progress */}
        {!streamError && isMini && (
          <>
            {/* Tap Surface to Expand Back to Watch View */}
            <button
              type="button"
              data-testid="mini-player-expand"
              onClick={() => {
                if (Date.now() - lastDragEndedAtRef.current < 250) return;
                onExpandToWatch();
              }}
              aria-label={`Expand ${video.title} to full player`}
              title="Tap to expand"
              className="absolute inset-0 z-10 cursor-pointer focus:outline-none"
            />

            {/* Top Vignette + Clean Corner Controls (Pause/Play left, Close right) */}
            <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between bg-gradient-to-b from-black/60 via-black/20 to-transparent px-1.5 pt-1.5 pb-4">
              <button
                type="button"
                data-mini-control="true"
                onClick={(e) => {
                  e.stopPropagation();
                  togglePlay();
                }}
                aria-label={isPlaying ? 'Pause mini-player' : 'Play mini-player'}
                title={isPlaying ? 'Pause' : 'Play'}
                className="pointer-events-auto flex h-8 w-8 items-center justify-center rounded-full text-white transition-transform hover:bg-black/35 active:scale-90 focus-visible:outline-2 focus-visible:outline-white"
              >
                {isPlaying ? (
                  <Pause className="h-5 w-5 fill-current drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]" />
                ) : (
                  <Play className="ml-0.5 h-5 w-5 fill-current drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]" />
                )}
              </button>

              <button
                type="button"
                data-mini-control="true"
                onClick={(e) => {
                  e.stopPropagation();
                  onClosePlayer();
                }}
                aria-label="Close Mini-Player"
                title="Close"
                className="pointer-events-auto flex h-8 w-8 items-center justify-center rounded-full text-white transition-transform hover:bg-black/35 active:scale-90 focus-visible:outline-2 focus-visible:outline-white"
              >
                <X className="h-5 w-5 stroke-[2.4] drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]" />
              </button>
            </div>

            {/* Thin YouTube-Red Bottom Progress Bar */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-[3px] bg-white/25"
            >
              <div
                className="h-full bg-red-600 transition-[width] duration-150"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </>
        )}

        {/* Double-Tap Seek Badge Feedback */}
        {seekFeedback && !isMini && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute top-1/2 z-20 -translate-y-1/2 rounded-full bg-black/75 px-3 py-1.5 font-mono text-xs font-bold text-white shadow-lg ${
              seekFeedback.side === 'left' ? 'left-6' : 'right-6'
            }`}
          >
            {seekFeedback.label}
          </div>
        )}

        {/* Error Recovery Overlay */}
        {streamError && (
          <div
            className={`absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/85 text-center text-white ${
              isMini ? 'p-3' : 'p-6'
            }`}
          >
            <AlertCircle
              className={isMini ? 'mb-1.5 h-6 w-6 text-red-500' : 'mb-2.5 h-9 w-9 text-red-500'}
            />
            <p
              className={`max-w-md font-medium text-neutral-200 ${
                isMini ? 'line-clamp-2 text-xs' : 'text-sm'
              }`}
            >
              {isMini ? 'Embed blocked by creator or host.' : streamError}
            </p>
            <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                data-mini-control="true"
                onClick={() => {
                  setStreamError(null);
                  if (isYouTube) {
                    setYtRetrySeed((prev) => prev + 1);
                  } else {
                    videoRef.current?.load();
                    playMedia();
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Retry
              </button>
              {isYouTube && youtubeId && (
                <a
                  href={`https://www.youtube.com/watch?v=${youtubeId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-mini-control="true"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open on YouTube
                </a>
              )}
            </div>
          </div>
        )}

        {/* Full Custom Watch View Controls Bar */}
        {!isMini && (
          <div
            className={`absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-3 pt-10 pb-2.5 transition-opacity duration-200 sm:px-4 ${
              controlsVisible || !isPlaying ? 'opacity-100' : 'pointer-events-none opacity-0'
            }`}
          >
            {/* Timeline Scrubber */}
            <div className="relative mb-2 flex h-5 items-center">
              <div className="pointer-events-none absolute inset-x-0 h-1 overflow-hidden rounded-full bg-white/25">
                <div
                  className="h-full bg-white/40"
                  style={{ width: `${bufferedPercent}%` }}
                />
              </div>
              <div
                className="pointer-events-none absolute left-0 h-1 rounded-full bg-red-500"
                style={{ width: `${progressPercent}%` }}
              />
              <input
                type="range"
                aria-label="Seek video timeline"
                min={0}
                max={effectiveDuration}
                step={0.1}
                value={Math.min(currentTime, effectiveDuration)}
                onChange={handleSeek}
                className="sp-range relative z-10 w-full"
              />
            </div>

            {/* Bottom Control Buttons */}
            <div className="flex items-center justify-between gap-2 text-white">
              <div className="flex items-center gap-1 sm:gap-2">
                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                  title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
                  className="flex h-9 w-9 items-center justify-center rounded-lg transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white"
                >
                  {isPlaying ? (
                    <Pause className="h-5 w-5 fill-current" />
                  ) : (
                    <Play className="h-5 w-5 fill-current" />
                  )}
                </button>

                {/* Volume Control */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={toggleMute}
                    aria-label={isMuted || volume === 0 ? 'Unmute' : 'Mute'}
                    title={isMuted || volume === 0 ? 'Unmute (M)' : 'Mute (M)'}
                    className="flex h-9 w-9 items-center justify-center rounded-lg transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white"
                  >
                    {isMuted || volume === 0 ? (
                      <VolumeX className="h-5 w-5" />
                    ) : (
                      <Volume2 className="h-5 w-5" />
                    )}
                  </button>
                  <input
                    type="range"
                    aria-label="Volume"
                    min={0}
                    max={1}
                    step={0.05}
                    value={isMuted ? 0 : volume}
                    onChange={handleVolumeChange}
                    className="sp-range hidden w-20 sm:block"
                    style={{
                      background: `linear-gradient(to right, #ffffff ${(isMuted ? 0 : volume) * 100}%, rgba(255,255,255,0.28) ${(isMuted ? 0 : volume) * 100}%)`,
                      height: '4px',
                      borderRadius: '9999px',
                    }}
                  />
                </div>

                {/* Timestamp */}
                <span className="ml-1 font-mono text-xs tabular-nums text-neutral-200">
                  {formatDuration(currentTime)} / {formatDuration(duration)}
                </span>
              </div>

              {/* Right Controls: Background Play, Speed, Mini-Player, PiP, Theater, Fullscreen */}
              <div className="flex items-center gap-0.5 sm:gap-1">
                {/* Background Play Toggle */}
                <button
                  type="button"
                  onClick={onToggleBackgroundPlay}
                  aria-label={backgroundPlay ? 'Disable background play' : 'Enable background play'}
                  aria-pressed={backgroundPlay}
                  title={
                    backgroundPlay
                      ? 'Background Play: Active (keeps playing across tabs) — press B'
                      : 'Background Play: Off (pauses when tab hides) — press B'
                  }
                  className={`flex h-9 items-center gap-1 rounded-lg px-2 text-xs font-semibold transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white ${
                    backgroundPlay ? 'text-emerald-400' : 'text-neutral-300'
                  }`}
                >
                  <Headphones className="h-4 w-4 shrink-0" />
                  <span className="hidden md:inline">BG</span>
                </button>

                {/* Video Quality Selector */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setIsQualityMenuOpen((prev) => !prev);
                      setIsSpeedMenuOpen(false);
                    }}
                    aria-label={`Video quality ${formatQualityLabel(preferredQuality)}`}
                    aria-expanded={isQualityMenuOpen}
                    title="Video Quality"
                    className="flex h-9 items-center gap-1 rounded-lg px-2 font-mono text-xs font-semibold tabular-nums transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white"
                  >
                    <Settings2 className="h-3.5 w-3.5 shrink-0" />
                    <span>{formatQualityLabel(preferredQuality)}</span>
                  </button>

                  {isQualityMenuOpen && (
                    <div
                      role="menu"
                      aria-label="Video quality options"
                      className="absolute right-0 bottom-11 z-30 w-36 overflow-hidden rounded-lg border border-white/15 bg-[#181818]/95 py-1 shadow-xl backdrop-blur-md"
                    >
                      <div className="border-b border-white/10 px-3 py-1 text-[10px] font-semibold tracking-wide text-neutral-400">
                        {isOfflineCached
                          ? 'Offline Cached'
                          : nativeResolution
                            ? `Source ${nativeResolution}`
                            : 'Video Quality'}
                      </div>
                      {availableQualities.map((quality) => (
                        <button
                          key={quality}
                          type="button"
                          role="menuitemradio"
                          aria-checked={preferredQuality === quality}
                          onClick={() => handleQualitySelect(quality)}
                          className={`flex w-full items-center justify-between px-3 py-1.5 font-mono text-xs tabular-nums transition-colors ${
                            preferredQuality === quality
                              ? 'bg-red-600 font-semibold text-white'
                              : 'text-neutral-200 hover:bg-white/10'
                          }`}
                        >
                          <span>{formatQualityLabel(quality)}</span>
                          {quality === '1080p' || quality === '2160p' ? (
                            <span className="text-[10px] opacity-75">HD</span>
                          ) : null}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Playback Speed Selector */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setIsSpeedMenuOpen((prev) => !prev);
                      setIsQualityMenuOpen(false);
                    }}
                    aria-label={`Playback speed ${playbackRate}x`}
                    aria-expanded={isSpeedMenuOpen}
                    title="Playback Speed"
                    className="flex h-9 items-center rounded-lg px-2 font-mono text-xs font-semibold tabular-nums transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white"
                  >
                    {playbackRate}x
                  </button>

                  {isSpeedMenuOpen && (
                    <div
                      role="menu"
                      aria-label="Playback speed options"
                      className="absolute right-0 bottom-11 z-30 w-24 overflow-hidden rounded-lg border border-white/15 bg-[#181818]/95 py-1 shadow-xl backdrop-blur-md"
                    >
                      {SPEED_OPTIONS.map((rate) => (
                        <button
                          key={rate}
                          type="button"
                          role="menuitemradio"
                          aria-checked={playbackRate === rate}
                          onClick={() => handleSpeedSelect(rate)}
                          className={`flex w-full items-center justify-between px-3 py-1.5 font-mono text-xs tabular-nums transition-colors ${
                            playbackRate === rate
                              ? 'bg-red-600 font-semibold text-white'
                              : 'text-neutral-200 hover:bg-white/10'
                          }`}
                        >
                          <span>{rate}x</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Floating Mini-Player Mode */}
                <button
                  type="button"
                  onClick={onMinimizeToMini}
                  aria-label="Minimize to Mini-Player"
                  title="Mini-Player (I)"
                  className="flex h-9 w-9 items-center justify-center rounded-lg transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white"
                >
                  <Minimize2 className="h-4 w-4" />
                </button>

                {/* Browser Picture-in-Picture (for HTML5 / local streams) */}
                {supportsPip && !useYouTubeIframe && (
                  <button
                    type="button"
                    onClick={() => void togglePip()}
                    aria-label={isPipActive ? 'Exit Picture-in-Picture' : 'Picture-in-Picture'}
                    title="Browser Picture-in-Picture"
                    className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white ${
                      isPipActive ? 'text-red-400' : ''
                    }`}
                  >
                    <PictureInPicture2 className="h-4.5 w-4.5" />
                  </button>
                )}

                {/* Theater Mode */}
                <button
                  type="button"
                  onClick={onToggleTheaterMode}
                  aria-label={isTheaterMode ? 'Exit theater mode' : 'Theater mode'}
                  aria-pressed={isTheaterMode}
                  title={isTheaterMode ? 'Default View' : 'Theater Mode'}
                  className={`hidden h-9 w-9 items-center justify-center rounded-lg transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white sm:flex ${
                    isTheaterMode ? 'text-red-400' : ''
                  }`}
                >
                  <RectangleHorizontal className="h-4.5 w-4.5" />
                </button>

                {/* Landscape Rotation Toggle in Fullscreen on Portrait Screens */}
                {effectiveFullscreen && isPortraitViewport && (
                  <button
                    type="button"
                    onClick={() => setLandscapeRotationDisabled((prev) => !prev)}
                    aria-label={isLandscapeRotated ? 'Switch to portrait view' : 'Rotate to landscape'}
                    title={isLandscapeRotated ? 'Portrait View' : 'Landscape View'}
                    className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white ${
                      isLandscapeRotated ? 'text-emerald-400' : ''
                    }`}
                  >
                    <RotateCw className="h-4 w-4" />
                  </button>
                )}

                {/* Fullscreen */}
                <button
                  type="button"
                  onClick={() => void toggleFullscreen()}
                  aria-label={effectiveFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                  title={effectiveFullscreen ? 'Exit Fullscreen (F)' : 'Fullscreen (F)'}
                  className="flex h-9 w-9 items-center justify-center rounded-lg transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white"
                >
                  {effectiveFullscreen ? (
                    <Minimize className="h-4.5 w-4.5" />
                  ) : (
                    <Maximize className="h-4.5 w-4.5" />
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
      {!isMini &&
        backgroundPlay &&
        isYouTube &&
        !isCapacitorNative() &&
        !playbackSrcOverride &&
        ytBgAudioStatus === 'unavailable' && (
          <div className="mx-3 mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200 sm:mx-0">
            <span className="flex min-w-0 flex-1 items-center gap-1.5">
              <Headphones className="h-3.5 w-3.5 shrink-0 text-amber-500" />
              <span>
                YouTube blocks background audio in mobile web browsers. Use the Android APK or Offline/MP4 files for lock-screen playback.
              </span>
            </span>
            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="shrink-0 rounded-md bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-black transition-colors hover:bg-amber-400"
              >
                Get APK
              </button>
            )}
          </div>
        )}
    </div>
  );
};
