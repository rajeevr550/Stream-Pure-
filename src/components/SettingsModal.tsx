import React, { useEffect, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Database,
  Download,
  FileArchive,
  Film,
  Headphones,
  History,
  LayoutPanelTop,
  MonitorPlay,
  Moon,
  Music,
  PlayCircle,
  RotateCcw,
  Settings,
  SlidersHorizontal,
  Smartphone,
  Sun,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import { ADMOB_CONFIG } from '../config/admob';
import type {
  DoubleTapSeekSeconds,
  DownloadVideoQualityPreference,
  MiniPlayerCorner,
  Mp3BitratePreference,
  PersistedState,
  PlaybackRatePreference,
  ThemeMode,
  VideoQualityPreference,
} from '../types/video';
import { apiUrl } from '../utils/api';
import { formatBytes } from '../utils/offlineStorage';
import {
  DOUBLE_TAP_SEEK_OPTIONS,
  DOWNLOAD_QUALITY_OPTIONS,
  formatQualityLabel,
  MP3_BITRATE_OPTIONS,
  PLAYBACK_RATE_OPTIONS,
  QUALITY_PREFERENCES,
} from '../utils/videoLogic';

export type SettingsTab = 'general' | 'playback' | 'downloads' | 'data';

interface SettingsModalProps {
  isOpen: boolean;
  initialTab?: SettingsTab;
  onClose: () => void;
  settings: PersistedState;
  isTheaterMode: boolean;
  offlineCount: number;
  offlineTotalBytes: number;
  onChangeTheme: (theme: ThemeMode) => void;
  onToggleTheaterMode: (next: boolean) => void;
  onToggleAdsEnabled: (next: boolean) => void;
  onChangeQuality: (quality: VideoQualityPreference) => void;
  onChangePlaybackRate: (rate: PlaybackRatePreference) => void;
  onToggleBackgroundPlay: (next: boolean) => void;
  onToggleAutoplay: (next: boolean) => void;
  onToggleAutoLandscape: (next: boolean) => void;
  onChangeDoubleTapSeek: (seconds: DoubleTapSeekSeconds) => void;
  onChangeMiniCorner: (corner: MiniPlayerCorner) => void;
  onChangeMp3Bitrate: (bitrate: Mp3BitratePreference) => void;
  onChangeDownloadQuality: (quality: DownloadVideoQualityPreference) => void;
  onToggleAutoSaveDevice: (next: boolean) => void;
  onClearHistory: () => void;
  onClearWatchLater: () => void;
  onClearLiked: () => void;
  onClearOffline: () => Promise<void>;
  onResetDefaults: () => void;
}

const TABS: {
  id: SettingsTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'general', label: 'General', icon: SlidersHorizontal },
  { id: 'playback', label: 'Playback', icon: PlayCircle },
  { id: 'downloads', label: 'Downloads', icon: Download },
  { id: 'data', label: 'Library', icon: Database },
];

const CORNER_OPTIONS: { id: MiniPlayerCorner; label: string }[] = [
  { id: 'top-left', label: 'Top Left' },
  { id: 'top-right', label: 'Top Right' },
  { id: 'bottom-left', label: 'Bottom Left' },
  { id: 'bottom-right', label: 'Bottom Right' },
];

interface ToggleRowProps {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  onToggle: (next: boolean) => void;
  icon?: React.ReactNode;
}

const ToggleRow: React.FC<ToggleRowProps> = ({
  id,
  label,
  description,
  checked,
  onToggle,
  icon,
}) => (
  <div className="flex items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-neutral-50/70 px-3.5 py-3 dark:border-[#2a2a2a] dark:bg-[#1e1e1e]">
    <div className="flex min-w-0 items-start gap-2.5">
      {icon && (
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-neutral-200/80 text-neutral-700 dark:bg-[#2a2a2a] dark:text-neutral-200">
          {icon}
        </span>
      )}
      <div className="min-w-0">
        <label
          htmlFor={id}
          className="block cursor-pointer text-sm font-semibold text-[#0f0f0f] dark:text-white"
        >
          {label}
        </label>
        <p className="mt-0.5 text-xs leading-snug text-neutral-600 dark:text-neutral-400">
          {description}
        </p>
      </div>
    </div>
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onToggle(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500 ${
        checked ? 'bg-red-600' : 'bg-neutral-300 dark:bg-[#3a3a3a]'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  </div>
);

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  initialTab = 'general',
  onClose,
  settings,
  isTheaterMode,
  offlineCount,
  offlineTotalBytes,
  onChangeTheme,
  onToggleTheaterMode,
  onToggleAdsEnabled,
  onChangeQuality,
  onChangePlaybackRate,
  onToggleBackgroundPlay,
  onToggleAutoplay,
  onToggleAutoLandscape,
  onChangeDoubleTapSeek,
  onChangeMiniCorner,
  onChangeMp3Bitrate,
  onChangeDownloadQuality,
  onToggleAutoSaveDevice,
  onClearHistory,
  onClearWatchLater,
  onClearLiked,
  onClearOffline,
  onResetDefaults,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<'app' | 'banner' | null>(null);
  const [clearingOffline, setClearingOffline] = useState(false);
  const [downloadingZip, setDownloadingZip] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(initialTab);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, initialTab, onClose]);

  useEffect(() => {
    if (!isOpen) {
      setFeedback(null);
      setCopiedId(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const showToast = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => {
      setFeedback((curr) => (curr === msg ? null : curr));
    }, 2800);
  };

  const handleCopyAdId = async (kind: 'app' | 'banner', value: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      }
    } catch {
      // Fallback confirmation
    }
    setCopiedId(kind);
    window.setTimeout(() => setCopiedId(null), 2000);
  };

  const handleClearOfflineClick = async () => {
    if (clearingOffline || offlineCount === 0) return;
    setClearingOffline(true);
    try {
      await onClearOffline();
      showToast('Cleared all offline cached videos.');
    } finally {
      setClearingOffline(false);
    }
  };

  const handleDownloadProjectZip = async () => {
    if (downloadingZip) return;
    setDownloadingZip(true);
    try {
      const res = await fetch(apiUrl('/api/export/project.zip'));
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'streampure-source.zip';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      showToast('Project source code downloaded (streampure-source.zip).');
    } catch {
      showToast('Could not download project ZIP right now.');
    } finally {
      setDownloadingZip(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[85] flex items-end justify-center bg-black/65 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      data-testid="settings-modal"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border-t border-neutral-200 bg-white text-[#0f0f0f] shadow-2xl dark:border-[#2c2c2c] dark:bg-[#161616] dark:text-[#f1f1f1] sm:rounded-2xl sm:border"
      >
        {/* Mobile Grab Handle */}
        <div className="flex justify-center pt-2.5 pb-1 sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-neutral-300 dark:bg-[#3a3a3a]" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-neutral-200 px-4 py-3 dark:border-[#272727] sm:px-5 sm:py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-red-600/10 text-red-600 dark:bg-red-500/15 dark:text-red-400">
              <Settings className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2
                id="settings-modal-title"
                className="font-display text-base font-bold text-[#0f0f0f] dark:text-white sm:text-lg"
              >
                Settings &amp; Controls
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Playback, downloads, display &amp; library
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-[#0f0f0f] focus-visible:outline-2 focus-visible:outline-red-500 dark:text-neutral-400 dark:hover:bg-[#2a2a2a] dark:hover:text-white"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Category Tabs */}
        <div
          role="tablist"
          aria-label="Settings categories"
          className="grid grid-cols-4 gap-1 border-b border-neutral-200 bg-neutral-50 px-2.5 py-2 dark:border-[#272727] dark:bg-[#121212] sm:px-5"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`settings-tab-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={`flex flex-col items-center justify-center gap-1 rounded-lg px-1.5 py-1.5 text-[11px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-red-500 sm:flex-row sm:gap-1.5 sm:px-2 sm:py-2 sm:text-sm ${
                  active
                    ? 'bg-red-600 text-white shadow-xs'
                    : 'text-neutral-600 hover:bg-neutral-200/70 hover:text-[#0f0f0f] dark:text-neutral-400 dark:hover:bg-[#222222] dark:hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
                <span className="whitespace-nowrap">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Live Action Feedback Banner */}
        {feedback && (
          <div
            role="status"
            className="mx-4 mt-3 flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300 sm:mx-5"
          >
            <Check className="h-4 w-4 shrink-0" />
            <span>{feedback}</span>
          </div>
        )}

        {/* Scrollable Tab Body */}
        <div className="sp-scrollbar flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5">
          {/* TAB 1: GENERAL & APPEARANCE */}
          {activeTab === 'general' && (
            <div role="tabpanel" aria-label="General settings" className="space-y-4">
              {/* Theme Selector */}
              <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-3.5 dark:border-[#2a2a2a] dark:bg-[#1e1e1e]">
                <div className="mb-2.5">
                  <h3 className="text-sm font-semibold text-[#0f0f0f] dark:text-white">
                    App Appearance
                  </h3>
                  <p className="text-xs text-neutral-600 dark:text-neutral-400">
                    Choose Dark or Light interface theme
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    aria-pressed={settings.theme === 'dark'}
                    data-testid="setting-theme-dark"
                    onClick={() => onChangeTheme('dark')}
                    className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-red-500 ${
                      settings.theme === 'dark'
                        ? 'border-red-600 bg-red-600/10 text-red-600 dark:border-red-500 dark:bg-red-500/15 dark:text-red-400'
                        : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100 dark:border-[#323232] dark:bg-[#161616] dark:text-neutral-300 dark:hover:bg-[#242424]'
                    }`}
                  >
                    <Moon className="h-4 w-4" />
                    <span>Dark Mode</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={settings.theme === 'light'}
                    data-testid="setting-theme-light"
                    onClick={() => onChangeTheme('light')}
                    className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-red-500 ${
                      settings.theme === 'light'
                        ? 'border-red-600 bg-red-600/10 text-red-600 dark:border-red-500 dark:bg-red-500/15 dark:text-red-400'
                        : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100 dark:border-[#323232] dark:bg-[#161616] dark:text-neutral-300 dark:hover:bg-[#242424]'
                    }`}
                  >
                    <Sun className="h-4 w-4" />
                    <span>Light Mode</span>
                  </button>
                </div>
              </div>

              <ToggleRow
                id="setting-theater-mode"
                label="Theater Mode Layout"
                description="Open videos in wide full-width player layout on desktop"
                checked={isTheaterMode}
                onToggle={onToggleTheaterMode}
                icon={<LayoutPanelTop className="h-4 w-4" />}
              />

              <ToggleRow
                id="setting-ads-enabled"
                label="Sponsored Banners (AdMob)"
                description="Show or hide AdMob banner placements in feed and watch views"
                checked={settings.adsEnabled}
                onToggle={onToggleAdsEnabled}
                icon={<MonitorPlay className="h-4 w-4" />}
              />

              {/* AdMob Unit Metadata (read-only) */}
              <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-3.5 dark:border-[#2a2a2a] dark:bg-[#1e1e1e]">
                <h3 className="text-xs font-bold tracking-wide uppercase text-neutral-500 dark:text-neutral-400">
                  Connected AdMob Unit
                </h3>
                <div className="mt-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-neutral-200 bg-white px-3 py-2 dark:border-[#303030] dark:bg-[#141414]">
                    <div className="min-w-0">
                      <span className="block text-[10px] font-semibold uppercase text-neutral-500">
                        App ID
                      </span>
                      <span className="block truncate font-mono text-xs text-[#0f0f0f] dark:text-neutral-200">
                        {ADMOB_CONFIG.appId}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopyAdId('app', ADMOB_CONFIG.appId)}
                      aria-label="Copy AdMob App ID"
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-neutral-500 hover:bg-neutral-100 hover:text-[#0f0f0f] dark:text-neutral-400 dark:hover:bg-[#262626] dark:hover:text-white"
                    >
                      {copiedId === 'app' ? (
                        <Check className="h-3.5 w-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 rounded-lg border border-neutral-200 bg-white px-3 py-2 dark:border-[#303030] dark:bg-[#141414]">
                    <div className="min-w-0">
                      <span className="block text-[10px] font-semibold uppercase text-neutral-500">
                        Banner Ad Unit
                      </span>
                      <span className="block truncate font-mono text-xs text-[#0f0f0f] dark:text-neutral-200">
                        {ADMOB_CONFIG.bannerUnitId}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopyAdId('banner', ADMOB_CONFIG.bannerUnitId)}
                      aria-label="Copy AdMob Banner Unit ID"
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-neutral-500 hover:bg-neutral-100 hover:text-[#0f0f0f] dark:text-neutral-400 dark:hover:bg-[#262626] dark:hover:text-white"
                    >
                      {copiedId === 'banner' ? (
                        <Check className="h-3.5 w-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: PLAYBACK CONTROLS */}
          {activeTab === 'playback' && (
            <div role="tabpanel" aria-label="Playback settings" className="space-y-4">
              {/* Default Video Quality */}
              <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-3.5 dark:border-[#2a2a2a] dark:bg-[#1e1e1e]">
                <h3 className="text-sm font-semibold text-[#0f0f0f] dark:text-white">
                  Default Video Quality
                </h3>
                <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">
                  Preferred streaming resolution for YouTube &amp; video playback
                </p>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {QUALITY_PREFERENCES.map((q) => {
                    const active = settings.preferredQuality === q;
                    return (
                      <button
                        key={q}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onChangeQuality(q)}
                        className={`rounded-lg border px-2.5 py-1.5 font-mono text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-red-500 ${
                          active
                            ? 'border-red-600 bg-red-600 text-white'
                            : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100 dark:border-[#323232] dark:bg-[#161616] dark:text-neutral-300 dark:hover:bg-[#242424]'
                        }`}
                      >
                        {formatQualityLabel(q)}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Default Playback Speed */}
              <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-3.5 dark:border-[#2a2a2a] dark:bg-[#1e1e1e]">
                <h3 className="text-sm font-semibold text-[#0f0f0f] dark:text-white">
                  Default Playback Speed
                </h3>
                <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">
                  Applied immediately to the active player and new videos
                </p>
                <div className="mt-2.5 grid grid-cols-6 gap-1.5">
                  {PLAYBACK_RATE_OPTIONS.map((rate) => {
                    const active = settings.defaultPlaybackRate === rate;
                    return (
                      <button
                        key={rate}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onChangePlaybackRate(rate)}
                        className={`rounded-lg border py-1.5 font-mono text-xs font-semibold tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-red-500 ${
                          active
                            ? 'border-red-600 bg-red-600 text-white'
                            : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100 dark:border-[#323232] dark:bg-[#161616] dark:text-neutral-300 dark:hover:bg-[#242424]'
                        }`}
                      >
                        {rate}x
                      </button>
                    );
                  })}
                </div>
              </div>

              <ToggleRow
                id="setting-background-play"
                label="Background Play"
                description="Keep audio & video playing when switching tabs or minimizing"
                checked={settings.backgroundPlay}
                onToggle={onToggleBackgroundPlay}
                icon={<Headphones className="h-4 w-4" />}
              />

              <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[#0f0f0f] dark:text-white">
                      Android APK (YouTube Background &amp; Lock-Screen Controls)
                    </p>
                    <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">
                      Download the updated source ZIP, upload to your GitHub repo, then download the built APK from your repo&apos;s Releases or Actions tab.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={downloadingZip}
                    onClick={() => void handleDownloadProjectZip()}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-black transition-colors hover:bg-amber-400 disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{downloadingZip ? 'Preparing...' : 'Source (.zip)'}</span>
                  </button>
                </div>
              </div>

              <ToggleRow
                id="setting-autoplay"
                label="Autoplay Next Video"
                description="Automatically start the next recommended video when playback ends"
                checked={settings.autoplay}
                onToggle={onToggleAutoplay}
                icon={<PlayCircle className="h-4 w-4" />}
              />

              <ToggleRow
                id="setting-auto-landscape"
                label="Auto-Landscape Fullscreen"
                description="Automatically rotate portrait screens to landscape in fullscreen mode"
                checked={settings.autoLandscapeFullscreen}
                onToggle={onToggleAutoLandscape}
                icon={<Smartphone className="h-4 w-4" />}
              />

              {/* Double-Tap Seek Duration */}
              <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-3.5 dark:border-[#2a2a2a] dark:bg-[#1e1e1e]">
                <h3 className="text-sm font-semibold text-[#0f0f0f] dark:text-white">
                  Double-Tap to Seek
                </h3>
                <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">
                  Skip forward or backward when double-tapping player edges
                </p>
                <div className="mt-2.5 grid grid-cols-4 gap-2">
                  {DOUBLE_TAP_SEEK_OPTIONS.map((sec) => {
                    const active = settings.doubleTapSeekSeconds === sec;
                    return (
                      <button
                        key={sec}
                        type="button"
                        aria-pressed={active}
                        data-testid={`setting-seek-${sec}`}
                        onClick={() => onChangeDoubleTapSeek(sec)}
                        className={`rounded-lg border py-2 font-mono text-xs font-semibold tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-red-500 ${
                          active
                            ? 'border-red-600 bg-red-600 text-white'
                            : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100 dark:border-[#323232] dark:bg-[#161616] dark:text-neutral-300 dark:hover:bg-[#242424]'
                        }`}
                      >
                        {sec}s
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Mini-Player Default Snap Corner */}
              <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-3.5 dark:border-[#2a2a2a] dark:bg-[#1e1e1e]">
                <h3 className="text-sm font-semibold text-[#0f0f0f] dark:text-white">
                  Mini-Player Corner Position
                </h3>
                <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">
                  Default screen corner for the floating draggable mini-player
                </p>
                <div className="mt-2.5 grid grid-cols-2 gap-2">
                  {CORNER_OPTIONS.map((corner) => {
                    const active = settings.miniPlayerCorner === corner.id;
                    return (
                      <button
                        key={corner.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onChangeMiniCorner(corner.id)}
                        className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-red-500 ${
                          active
                            ? 'border-red-600 bg-red-600 text-white'
                            : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100 dark:border-[#323232] dark:bg-[#161616] dark:text-neutral-300 dark:hover:bg-[#242424]'
                        }`}
                      >
                        {corner.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: DOWNLOADS & OFFLINE */}
          {activeTab === 'downloads' && (
            <div role="tabpanel" aria-label="Downloads settings" className="space-y-4">
              {/* Default MP3 Bitrate */}
              <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-3.5 dark:border-[#2a2a2a] dark:bg-[#1e1e1e]">
                <div className="flex items-center gap-2">
                  <Music className="h-4 w-4 text-emerald-500" />
                  <h3 className="text-sm font-semibold text-[#0f0f0f] dark:text-white">
                    Default MP3 Audio Quality
                  </h3>
                </div>
                <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">
                  Highlighted as your preferred MP3 bitrate in the download sheet
                </p>
                <div className="mt-2.5 grid grid-cols-4 gap-2">
                  {MP3_BITRATE_OPTIONS.map((kbps) => {
                    const active = settings.defaultMp3Bitrate === kbps;
                    return (
                      <button
                        key={kbps}
                        type="button"
                        aria-pressed={active}
                        data-testid={`setting-mp3-${kbps}`}
                        onClick={() => onChangeMp3Bitrate(kbps)}
                        className={`rounded-lg border py-2 font-mono text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-emerald-500 ${
                          active
                            ? 'border-emerald-600 bg-emerald-600 text-white'
                            : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100 dark:border-[#323232] dark:bg-[#161616] dark:text-neutral-300 dark:hover:bg-[#242424]'
                        }`}
                      >
                        {kbps}K
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Default Video Download Quality */}
              <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-3.5 dark:border-[#2a2a2a] dark:bg-[#1e1e1e]">
                <div className="flex items-center gap-2">
                  <Film className="h-4 w-4 text-red-500" />
                  <h3 className="text-sm font-semibold text-[#0f0f0f] dark:text-white">
                    Default Video Download Quality
                  </h3>
                </div>
                <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">
                  Highlighted as your preferred MP4 preset in the download sheet
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {DOWNLOAD_QUALITY_OPTIONS.map((q) => {
                    const active = settings.defaultDownloadQuality === q;
                    return (
                      <button
                        key={q}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onChangeDownloadQuality(q)}
                        className={`rounded-lg border px-3 py-2 font-mono text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-red-500 ${
                          active
                            ? 'border-red-600 bg-red-600 text-white'
                            : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100 dark:border-[#323232] dark:bg-[#161616] dark:text-neutral-300 dark:hover:bg-[#242424]'
                        }`}
                      >
                        {q === 'original' ? 'Original' : `${q}p`}
                      </button>
                    );
                  })}
                </div>
              </div>

              <ToggleRow
                id="setting-autosave-device"
                label="Auto-Save Downloads to Device"
                description="Trigger direct browser file download when saving MP4 videos offline"
                checked={settings.autoSaveDownloadsToDevice}
                onToggle={onToggleAutoSaveDevice}
                icon={<Download className="h-4 w-4" />}
              />

              {/* Offline Vault Storage Management */}
              <div className="flex items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-neutral-50/70 px-3.5 py-3 dark:border-[#2a2a2a] dark:bg-[#1e1e1e]">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#0f0f0f] dark:text-white">
                    Offline Video Vault
                  </p>
                  <p className="mt-0.5 font-mono text-xs tabular-nums text-neutral-600 dark:text-neutral-400">
                    {offlineCount} {offlineCount === 1 ? 'video' : 'videos'} ·{' '}
                    {formatBytes(offlineTotalBytes)} used
                  </p>
                </div>
                <button
                  type="button"
                  disabled={offlineCount === 0 || clearingOffline}
                  onClick={() => void handleClearOfflineClick()}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-red-600 transition-colors hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-45 dark:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{clearingOffline ? 'Clearing...' : 'Clear Vault'}</span>
                </button>
              </div>
            </div>
          )}

          {/* TAB 4: LIBRARY, PRIVACY & RESET */}
          {activeTab === 'data' && (
            <div role="tabpanel" aria-label="Library and privacy settings" className="space-y-3">
              {/* Clear Watch History */}
              <div className="flex items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-neutral-50/70 px-3.5 py-3 dark:border-[#2a2a2a] dark:bg-[#1e1e1e]">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-neutral-200/80 text-neutral-700 dark:bg-[#2a2a2a] dark:text-neutral-200">
                    <History className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#0f0f0f] dark:text-white">
                      Watch History
                    </p>
                    <p className="font-mono text-xs tabular-nums text-neutral-600 dark:text-neutral-400">
                      {settings.historyIds.length} watched{' '}
                      {settings.historyIds.length === 1 ? 'video' : 'videos'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={settings.historyIds.length === 0}
                  onClick={() => {
                    onClearHistory();
                    showToast('Watch history cleared.');
                  }}
                  className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 transition-colors hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-45 dark:border-[#343434] dark:bg-[#161616] dark:text-neutral-200 dark:hover:text-red-400"
                >
                  Clear
                </button>
              </div>

              {/* Clear Watch Later */}
              <div className="flex items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-neutral-50/70 px-3.5 py-3 dark:border-[#2a2a2a] dark:bg-[#1e1e1e]">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-neutral-200/80 text-neutral-700 dark:bg-[#2a2a2a] dark:text-neutral-200">
                    <Clock className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#0f0f0f] dark:text-white">
                      Watch Later Queue
                    </p>
                    <p className="font-mono text-xs tabular-nums text-neutral-600 dark:text-neutral-400">
                      {settings.watchLaterIds.length} saved{' '}
                      {settings.watchLaterIds.length === 1 ? 'video' : 'videos'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={settings.watchLaterIds.length === 0}
                  onClick={() => {
                    onClearWatchLater();
                    showToast('Watch Later queue cleared.');
                  }}
                  className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 transition-colors hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-45 dark:border-[#343434] dark:bg-[#161616] dark:text-neutral-200 dark:hover:text-red-400"
                >
                  Clear
                </button>
              </div>

              {/* Clear Liked Videos */}
              <div className="flex items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-neutral-50/70 px-3.5 py-3 dark:border-[#2a2a2a] dark:bg-[#1e1e1e]">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-neutral-200/80 text-neutral-700 dark:bg-[#2a2a2a] dark:text-neutral-200">
                    <ThumbsUp className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#0f0f0f] dark:text-white">
                      Liked Videos
                    </p>
                    <p className="font-mono text-xs tabular-nums text-neutral-600 dark:text-neutral-400">
                      {settings.likedIds.length} liked{' '}
                      {settings.likedIds.length === 1 ? 'video' : 'videos'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={settings.likedIds.length === 0}
                  onClick={() => {
                    onClearLiked();
                    showToast('Liked videos cleared.');
                  }}
                  className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 transition-colors hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-45 dark:border-[#343434] dark:bg-[#161616] dark:text-neutral-200 dark:hover:text-red-400"
                >
                  Clear
                </button>
              </div>

              {/* Export Source Code ZIP for GitHub */}
              <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-3.5 dark:border-[#2a2a2a] dark:bg-[#1e1e1e]">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 flex-1 items-start gap-2.5">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-neutral-200/80 text-neutral-700 dark:bg-[#2a2a2a] dark:text-neutral-200">
                      <FileArchive className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#0f0f0f] dark:text-white">
                        Project Source Code (GitHub Export)
                      </p>
                      <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">
                        Download clean app source files as a ZIP. Unzip it and upload the files
                        inside (src, public, package.json, README.md) directly to your GitHub repo
                        root.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={downloadingZip}
                    onClick={() => void handleDownloadProjectZip()}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-neutral-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-neutral-800 disabled:opacity-50 dark:bg-white dark:text-[#0f0f0f] dark:hover:bg-neutral-200"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{downloadingZip ? 'Preparing...' : 'Download ZIP'}</span>
                  </button>
                </div>
              </div>

              {/* Reset All Preferences */}
              <div className="mt-4 rounded-xl border border-red-500/25 bg-red-500/5 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[#0f0f0f] dark:text-white">
                      Reset Settings to Defaults
                    </p>
                    <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">
                      Restores theme, player, download, and ad preferences without deleting your
                      saved videos.
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid="settings-reset-btn"
                    onClick={() => {
                      onResetDefaults();
                      showToast('All settings restored to default values.');
                    }}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-red-500"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Reset Defaults</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 border-t border-neutral-200 bg-neutral-50/70 px-4 py-2.5 dark:border-[#272727] dark:bg-[#121212] sm:px-5">
          <button
            type="button"
            disabled={downloadingZip}
            data-testid="download-source-zip-btn"
            onClick={() => void handleDownloadProjectZip()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#0f0f0f] transition-colors hover:bg-neutral-100 disabled:opacity-50 dark:border-[#343434] dark:bg-[#1b1b1b] dark:text-neutral-200 dark:hover:bg-[#262626]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{downloadingZip ? 'Preparing ZIP...' : 'Download Source (.zip)'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#0f0f0f] px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-neutral-800 dark:bg-white dark:text-[#0f0f0f] dark:hover:bg-neutral-200"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
