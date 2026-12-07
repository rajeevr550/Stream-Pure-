import React, { useState } from 'react';
import { Check, Clock, Download, Loader2 } from 'lucide-react';
import type { VideoItem } from '../types/video';
import { formatCompactCount } from '../utils/videoLogic';
import { VideoPosterArtwork } from './VideoPosterArtwork';

interface VideoCardProps {
  video: VideoItem;
  isInWatchLater: boolean;
  isOfflineSaved?: boolean;
  downloadProgress?: number | null;
  onSelect: (video: VideoItem) => void;
  onToggleWatchLater: (videoId: string) => void;
  onOpenDownloadSheet?: (video: VideoItem) => void;
}

export const VideoCard: React.FC<VideoCardProps> = ({
  video,
  isInWatchLater,
  isOfflineSaved = false,
  downloadProgress = null,
  onSelect,
  onToggleWatchLater,
  onOpenDownloadSheet,
}) => {
  const [imgError, setImgError] = useState(false);

  const showImage = Boolean(video.thumbnailUrl) && !imgError;
  const isDownloading = typeof downloadProgress === 'number';
  const isYouTube = video.sourceType === 'youtube' || Boolean(video.youtubeId);

  return (
    <article className="group flex flex-col">
      {/* 16:9 Thumbnail Frame */}
      <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-neutral-200 dark:bg-[#1a1a1a]">
        <button
          type="button"
          onClick={() => onSelect(video)}
          aria-label={`Watch ${video.title}`}
          className="block h-full w-full text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500"
        >
          {showImage ? (
            <img
              src={video.thumbnailUrl}
              alt={video.title}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              loading="lazy"
              className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
            />
          ) : (
            <div className="h-full w-full transition-transform duration-200 group-hover:scale-[1.02]">
              <VideoPosterArtwork
                theme={video.artworkTheme}
                title={video.title}
                category={video.category}
              />
            </div>
          )}

          {/* Duration Badge */}
          <span className="pointer-events-none absolute right-2 bottom-2 rounded-md bg-black/80 px-1.5 py-0.5 font-mono text-xs font-medium tabular-nums text-white">
            {video.duration}
          </span>
        </button>

        {/* Quick Actions: Download (MP3 & Video Sheet) + Watch Later */}
        <div className="absolute top-2 right-2 flex items-center gap-1.5">
          {onOpenDownloadSheet && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenDownloadSheet(video);
              }}
              aria-label={
                isOfflineSaved
                  ? `Download MP3 or Video for ${video.title} (saved offline)`
                  : isDownloading
                    ? `Downloading ${video.title} (${downloadProgress}%)`
                    : `Download ${video.title} (MP3 or Video)`
              }
              title={
                isDownloading
                  ? `Downloading (${downloadProgress}%)`
                  : 'Download MP3 or Video'
              }
              className={`flex h-8 w-8 items-center justify-center rounded-lg bg-black/75 text-white transition-opacity focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-white ${
                isOfflineSaved || isDownloading
                  ? 'opacity-100'
                  : 'opacity-90 md:opacity-0 md:group-hover:opacity-100'
              }`}
            >
              {isDownloading ? (
                <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
              ) : isOfflineSaved ? (
                <Check className="h-4 w-4 text-emerald-400" />
              ) : (
                <Download className="h-4 w-4" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleWatchLater(video.id);
            }}
            aria-label={
              isInWatchLater
                ? `Remove ${video.title} from Watch Later`
                : `Save ${video.title} to Watch Later`
            }
            title={isInWatchLater ? 'Saved to Watch Later' : 'Save to Watch Later'}
            className={`flex h-8 w-8 items-center justify-center rounded-lg bg-black/75 text-white transition-opacity focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-white ${
              isInWatchLater
                ? 'opacity-100'
                : 'opacity-90 md:opacity-0 md:group-hover:opacity-100'
            }`}
          >
            {isInWatchLater ? (
              <Check className="h-4 w-4 text-emerald-400" />
            ) : (
              <Clock className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {/* Metadata Row */}
      <div className="mt-3 flex items-start gap-3">
        <div
          className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-display text-xs font-bold text-white"
          style={{ backgroundColor: video.channelAvatarColor }}
          aria-hidden="true"
        >
          {video.channelInitials}
        </div>

        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={() => onSelect(video)}
            className="block w-full text-left focus-visible:outline-2 focus-visible:outline-red-500"
          >
            <h3 className="line-clamp-2 font-display text-[15px] leading-snug font-semibold text-[#0f0f0f] group-hover:text-red-600 dark:text-[#f1f1f1] dark:group-hover:text-red-400">
              {video.title}
            </h3>
          </button>

          <p className="mt-1 truncate text-xs font-medium text-neutral-600 dark:text-[#aaaaaa]">
            {video.channelName}
          </p>

          <div className="mt-0.5 flex items-center gap-1.5 text-xs tabular-nums text-neutral-600 dark:text-[#aaaaaa]">
            <span>{formatCompactCount(video.views)} views</span>
            <span aria-hidden="true">·</span>
            <span>{video.uploadedAt}</span>
            {isYouTube && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-red-600 dark:text-red-400">YouTube</span>
              </>
            )}
            {isOfflineSaved && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-emerald-600 dark:text-emerald-400">Offline</span>
              </>
            )}
          </div>
        </div>
      </div>
    </article>
  );
};
