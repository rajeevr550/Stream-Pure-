import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Film,
  Loader2,
  Music,
  Plus,
  X,
} from 'lucide-react';
import type {
  DownloadVideoQualityPreference,
  Mp3BitratePreference,
  VideoItem,
} from '../types/video';
import { formatBytes } from '../utils/offlineStorage';
import {
  buildDownloadFormatPresets,
  type DownloadFormatPreset,
} from '../utils/videoLogic';
import { VideoPosterArtwork } from './VideoPosterArtwork';

interface DownloadSheetProps {
  video: VideoItem | null;
  isOfflineSaved: boolean;
  offlineSizeBytes?: number;
  downloadProgress: number | null;
  activePresetLabel?: string | null;
  statusMessage?: string | null;
  statusTone?: 'success' | 'warning';
  defaultMp3Bitrate?: Mp3BitratePreference;
  defaultVideoQuality?: DownloadVideoQualityPreference;
  onSelectPreset: (video: VideoItem, preset: DownloadFormatPreset) => void;
  onOpenAddModal?: () => void;
  onClose: () => void;
}

export const DownloadSheet: React.FC<DownloadSheetProps> = ({
  video,
  isOfflineSaved,
  offlineSizeBytes,
  downloadProgress,
  activePresetLabel,
  statusMessage,
  statusTone = 'success',
  defaultMp3Bitrate = '192',
  defaultVideoQuality = '720',
  onSelectPreset,
  onOpenAddModal,
  onClose,
}) => {
  const [linkCopied, setLinkCopied] = useState(false);

  const presets = useMemo(
    () => buildDownloadFormatPresets(video?.durationSeconds ?? 180),
    [video?.durationSeconds],
  );

  useEffect(() => {
    setLinkCopied(false);
  }, [video?.id]);

  useEffect(() => {
    if (!video) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, video]);

  if (!video) return null;

  const isDownloading = typeof downloadProgress === 'number';
  const isYouTube = video.sourceType === 'youtube' || Boolean(video.youtubeId);
  const youtubeWatchUrl = video.youtubeId
    ? `https://www.youtube.com/watch?v=${video.youtubeId}`
    : video.videoUrl;

  const handleCopyVideoLink = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(youtubeWatchUrl);
      }
    } catch {
      // Fallback visual confirmation
    }
    setLinkCopied(true);
    window.setTimeout(() => setLinkCopied(false), 2400);
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/65 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="download-sheet-title"
      data-testid="snaptube-download-sheet"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-hidden rounded-t-2xl border-t border-neutral-200 bg-white text-[#0f0f0f] shadow-2xl dark:border-[#2c2c2c] dark:bg-[#171717] dark:text-[#f1f1f1] sm:rounded-2xl sm:border"
      >
        {/* Mobile Sheet Handle */}
        <div className="flex justify-center pt-2.5 pb-1 sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-neutral-300 dark:bg-[#3a3a3a]" />
        </div>

        {/* Header: Video Thumbnail + Title + Close */}
        <div className="flex items-start gap-3 border-b border-neutral-200 px-4 py-3 dark:border-[#272727]">
          <div className="relative aspect-video w-24 shrink-0 overflow-hidden rounded-lg bg-neutral-900">
            {video.thumbnailUrl ? (
              <img
                src={video.thumbnailUrl}
                alt={video.title}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            ) : (
              <VideoPosterArtwork
                theme={video.artworkTheme}
                title={video.title}
                category={video.category}
              />
            )}
            <span className="absolute right-1 bottom-1 rounded bg-black/80 px-1 py-0.5 font-mono text-[10px] font-medium tabular-nums text-white">
              {video.duration}
            </span>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
              <Download className="h-3.5 w-3.5" />
              <span>Download as MP3 or Video</span>
            </div>
            <h2
              id="download-sheet-title"
              className="mt-0.5 line-clamp-2 font-display text-sm leading-snug font-bold text-[#0f0f0f] dark:text-white"
            >
              {video.title}
            </h2>
            <p className="mt-0.5 truncate text-xs text-neutral-500 dark:text-neutral-400">
              {video.channelName}
              {isOfflineSaved && offlineSizeBytes ? ` · Saved (${formatBytes(offlineSizeBytes)})` : ''}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close download sheet"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-[#0f0f0f] dark:text-neutral-400 dark:hover:bg-[#2a2a2a] dark:hover:text-white"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Scrollable Format Picker Body */}
        <div className="max-h-[72vh] space-y-4 overflow-y-auto px-4 py-4">
          {/* Active Download Progress Bar */}
          {isDownloading && (
            <div
              role="progressbar"
              aria-valuenow={downloadProgress}
              aria-valuemin={0}
              aria-valuemax={100}
              className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3"
            >
              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-amber-700 dark:text-amber-300">
                <span className="inline-flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>
                    Downloading {activePresetLabel || 'media'}...
                  </span>
                </span>
                <span className="font-mono tabular-nums">{downloadProgress}%</span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-amber-500/20">
                <div
                  className="h-full rounded-full bg-amber-500 transition-[width] duration-150"
                  style={{ width: `${Math.max(6, downloadProgress)}%` }}
                />
              </div>
            </div>
          )}

          {/* Result / Notice Banner */}
          {statusMessage && !isDownloading && (
            <div
              role="status"
              className={`rounded-xl border px-3 py-2.5 text-xs leading-relaxed font-medium ${
                statusTone === 'success'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200'
              }`}
            >
              <div className="flex items-start gap-2">
                {statusTone === 'success' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                )}
                <div className="min-w-0 flex-1">
                  <p>{statusMessage}</p>
                  {isYouTube && statusTone === 'warning' && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCopyVideoLink()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/20 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 transition-colors hover:bg-amber-500/30 dark:text-amber-100"
                      >
                        {linkCopied ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                            <span>Link Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>Copy Video Link</span>
                          </>
                        )}
                      </button>
                      <a
                        href={youtubeWatchUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-white/80 px-2.5 py-1.5 text-[11px] font-semibold text-[#0f0f0f] transition-colors hover:bg-white dark:bg-white/10 dark:text-white dark:hover:bg-white/15"
                      >
                        <span>Open YouTube</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                      {onOpenAddModal && (
                        <button
                          type="button"
                          onClick={onOpenAddModal}
                          className="inline-flex items-center gap-1 rounded-lg bg-white/80 px-2.5 py-1.5 text-[11px] font-semibold text-[#0f0f0f] transition-colors hover:bg-white dark:bg-white/10 dark:text-white dark:hover:bg-white/15"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>Add MP4 / File</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Section 1: Music (MP3) */}
          <section aria-label="Music MP3 options">
            <div className="mb-2 flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <Music className="h-3.5 w-3.5" />
              </span>
              <h3 className="font-display text-xs font-bold tracking-wide uppercase text-neutral-600 dark:text-neutral-300">
                Music · MP3
              </h3>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {presets.music.map((preset) => {
                const isDefault = preset.bitrateKbps === defaultMp3Bitrate;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={isDownloading}
                    data-testid={`download-preset-${preset.id}`}
                    onClick={() => onSelectPreset(video, preset)}
                    className={`group flex flex-col justify-between gap-1 rounded-xl border px-3 py-2.5 text-left transition-all hover:border-emerald-500/60 hover:bg-emerald-500/5 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-55 focus-visible:outline-2 focus-visible:outline-emerald-500 dark:hover:border-emerald-500/60 dark:hover:bg-emerald-500/10 ${
                      isDefault
                        ? 'border-emerald-500/60 bg-emerald-500/5 dark:border-emerald-500/50 dark:bg-emerald-500/10'
                        : 'border-neutral-200 bg-neutral-50 dark:border-[#2c2c2c] dark:bg-[#202020]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-mono text-sm font-bold whitespace-nowrap text-[#0f0f0f] dark:text-white">
                        {preset.label}
                      </span>
                      <span className="shrink-0 rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                        {isDefault ? 'Default' : preset.formatBadge}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
                        {preset.sublabel}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] font-medium tabular-nums text-neutral-500 dark:text-neutral-400">
                        ~{formatBytes(preset.estimatedBytes)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Section 2: Video (MP4) */}
          <section aria-label="Video MP4 options">
            <div className="mb-2 flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-red-500/15 text-red-600 dark:text-red-400">
                <Film className="h-3.5 w-3.5" />
              </span>
              <h3 className="font-display text-xs font-bold tracking-wide uppercase text-neutral-600 dark:text-neutral-300">
                Video · MP4
              </h3>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {presets.video.map((preset) => {
                const isDefault = preset.videoQuality === defaultVideoQuality;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={isDownloading}
                    data-testid={`download-preset-${preset.id}`}
                    onClick={() => onSelectPreset(video, preset)}
                    className={`group flex flex-col justify-between gap-1 rounded-xl border px-3 py-2.5 text-left transition-all hover:border-red-500/60 hover:bg-red-500/5 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-55 focus-visible:outline-2 focus-visible:outline-red-500 dark:hover:border-red-500/60 dark:hover:bg-red-500/10 ${
                      isDefault
                        ? 'border-red-500/60 bg-red-500/5 dark:border-red-500/50 dark:bg-red-500/10'
                        : 'border-neutral-200 bg-neutral-50 dark:border-[#2c2c2c] dark:bg-[#202020]'
                    } ${preset.videoQuality === 'original' ? 'col-span-2' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-mono text-sm font-bold whitespace-nowrap text-[#0f0f0f] dark:text-white">
                        {preset.label}
                      </span>
                      <span className="shrink-0 rounded bg-red-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-red-600 dark:text-red-400">
                        {isDefault ? 'Default' : preset.formatBadge}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
                        {preset.sublabel}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] font-medium tabular-nums text-neutral-500 dark:text-neutral-400">
                        ~{formatBytes(preset.estimatedBytes)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
