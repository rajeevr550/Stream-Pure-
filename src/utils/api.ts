function normalizeBaseUrl(raw: string | undefined): string {
  const trimmed = (raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString().replace(/\/+$/, '');
    }
  } catch {
    // Fall back to relative origin paths
  }
  return '';
}

const API_BASE_URL = normalizeBaseUrl(import.meta.env.VITE_API_BASE_URL);

export function hasCustomApiBase(): boolean {
  return Boolean(API_BASE_URL);
}

export function isCapacitorNative(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return API_BASE_URL ? `${API_BASE_URL}${normalized}` : normalized;
}

export interface NativeBackgroundSyncPayload {
  enabled: boolean;
  playing: boolean;
  inBackground: boolean;
  audioUrl: string;
  fallbackUrl: string;
  userAgent: string;
  title: string;
  channelName: string;
  thumbnailUrl: string;
  positionMs: number;
  durationMs: number;
  playbackRate: number;
  hasPrev: boolean;
  hasNext: boolean;
}

export interface NativeBackgroundPlaybackState {
  nativeActive: boolean;
  isPlaying: boolean;
  positionMs: number;
  durationMs: number;
}

interface StreamPureBackgroundBridge {
  syncPlayback?: (jsonPayload: string) => void;
  updatePosition?: (positionMs: number) => void;
  stopNativeAudio?: () => void;
  getPlaybackStateJson?: () => string;
}

export function syncNativeBackgroundPlayback(payload: NativeBackgroundSyncPayload): void {
  if (typeof window === 'undefined') return;
  const bridge = (window as { StreamPureBackground?: StreamPureBackgroundBridge })
    .StreamPureBackground;
  try {
    bridge?.syncPlayback?.(JSON.stringify(payload));
  } catch {
    // Ignore native bridge unavailability in web browsers
  }
}

export function updateNativeBackgroundPosition(positionMs: number): void {
  if (typeof window === 'undefined' || !Number.isFinite(positionMs)) return;
  const bridge = (window as { StreamPureBackground?: StreamPureBackgroundBridge })
    .StreamPureBackground;
  try {
    bridge?.updatePosition?.(Math.max(0, Math.round(positionMs)));
  } catch {
    // Ignore native bridge unavailability in web browsers
  }
}

export function stopNativeBackgroundAudio(): void {
  if (typeof window === 'undefined') return;
  const bridge = (window as { StreamPureBackground?: StreamPureBackgroundBridge })
    .StreamPureBackground;
  try {
    bridge?.stopNativeAudio?.();
  } catch {
    // Ignore native bridge unavailability in web browsers
  }
}

export function readNativeBackgroundState(): NativeBackgroundPlaybackState | null {
  if (typeof window === 'undefined') return null;
  const bridge = (window as { StreamPureBackground?: StreamPureBackgroundBridge })
    .StreamPureBackground;
  try {
    const raw = bridge?.getPlaybackStateJson?.();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<NativeBackgroundPlaybackState>;
    return {
      nativeActive: Boolean(parsed.nativeActive),
      isPlaying: Boolean(parsed.isPlaying),
      positionMs: Number(parsed.positionMs) || 0,
      durationMs: Number(parsed.durationMs) || 0,
    };
  } catch {
    return null;
  }
}
