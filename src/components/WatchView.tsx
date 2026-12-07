import React, { useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  FolderDown,
  Headphones,
  Loader2,
  MessageSquare,
  Minimize2,
  Music,
  Share2,
  ThumbsDown,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import type { CommentItem, VideoItem } from '../types/video';
import { formatBytes } from '../utils/offlineStorage';
import { formatCompactCount, getAvatarColor, getInitials } from '../utils/videoLogic';
import { AdBanner } from './AdBanner';
import { VideoPosterArtwork } from './VideoPosterArtwork';

interface WatchHeaderBarProps {
  backgroundPlay: boolean;
  onBackToFeedMini: () => void;
  onToggleBackgroundPlay: () => void;
}

export const WatchHeaderBar: React.FC<WatchHeaderBarProps> = ({
  backgroundPlay,
  onBackToFeedMini,
  onToggleBackgroundPlay,
}) => (
  <div className="mb-2 flex items-center justify-between gap-2 sm:mb-3">
    <button
      type="button"
      onClick={onBackToFeedMini}
      className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-[#0f0f0f] dark:text-neutral-400 dark:hover:bg-[#222222] dark:hover:text-white sm:px-2.5 sm:text-sm"
    >
      <ArrowLeft className="h-4 w-4" />
      <span className="hidden sm:inline">Back to Feed</span>
      <span className="sm:hidden">Feed</span>
    </button>

    <div className="flex items-center gap-1.5 sm:gap-2">
      <button
        type="button"
        onClick={onToggleBackgroundPlay}
        aria-pressed={backgroundPlay}
        className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-red-500 sm:px-2.5 ${
          backgroundPlay
            ? 'border-emerald-600/30 bg-emerald-500/10 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-400'
            : 'border-neutral-200 bg-neutral-100 text-neutral-600 dark:border-[#303030] dark:bg-[#222222] dark:text-neutral-400'
        }`}
      >
        <Headphones className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Background Play: {backgroundPlay ? 'On' : 'Off'}</span>
        <span className="sm:hidden">BG: {backgroundPlay ? 'On' : 'Off'}</span>
      </button>

      <button
        type="button"
        onClick={onBackToFeedMini}
        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-neutral-200 bg-neutral-100 px-2 text-xs font-semibold whitespace-nowrap text-neutral-700 transition-colors hover:bg-neutral-200 focus-visible:outline-2 focus-visible:outline-red-500 dark:border-[#303030] dark:bg-[#222222] dark:text-neutral-200 dark:hover:bg-[#2d2d2d] sm:px-2.5"
      >
        <Minimize2 className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Mini-Player</span>
        <span className="sm:hidden">Mini</span>
      </button>
    </div>
  </div>
);

interface WatchDetailsPanelProps {
  video: VideoItem;
  isSubscribed: boolean;
  isLiked: boolean;
  isDisliked: boolean;
  isInWatchLater: boolean;
  isOfflineSaved: boolean;
  offlineSizeBytes?: number;
  downloadProgress: number | null;
  downloadNotice: string | null;
  adsEnabled?: boolean;
  comments: CommentItem[];
  onToggleSubscribe: (channelName: string) => void;
  onToggleLike: (videoId: string) => void;
  onToggleDislike: (videoId: string) => void;
  onToggleWatchLater: (videoId: string) => void;
  onOpenDownloadSheet: (video: VideoItem) => void;
  onExportOfflineFile: (video: VideoItem) => void;
  onRemoveOffline: (videoId: string) => void;
  onDismissDownloadNotice: () => void;
  onAddComment: (videoId: string, author: string, text: string) => void;
}

export const WatchDetailsPanel: React.FC<WatchDetailsPanelProps> = ({
  video,
  isSubscribed,
  isLiked,
  isDisliked,
  isInWatchLater,
  isOfflineSaved,
  offlineSizeBytes,
  downloadProgress,
  downloadNotice,
  adsEnabled = true,
  comments,
  onToggleSubscribe,
  onToggleLike,
  onToggleDislike,
  onToggleWatchLater,
  onOpenDownloadSheet,
  onExportOfflineFile,
  onRemoveOffline,
  onDismissDownloadNotice,
  onAddComment,
}) => {
  const [isDescExpanded, setIsDescExpanded] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [commentAuthor, setCommentAuthor] = useState('');
  const [commentText, setCommentText] = useState('');
  const [commentError, setCommentError] = useState('');

  const liveLikes = video.likes + (isLiked ? 1 : 0);
  const liveDislikes = video.dislikes + (isDisliked ? 1 : 0);
  const liveSubscribers = video.channelSubscribers + (isSubscribed ? 1 : 0);

  const handleShare = async () => {
    const shareUrl = `${window.location.origin}${window.location.pathname}#watch=${encodeURIComponent(video.id)}`;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      }
    } catch {
      // Fallback: still show copied indicator for UX feedback
    }
    setShareCopied(true);
    window.setTimeout(() => setShareCopied(false), 2400);
  };

  const handleCommentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = commentText.trim();
    if (!trimmed) {
      setCommentError('Please write a comment before posting.');
      return;
    }
    onAddComment(video.id, commentAuthor.trim() || 'Viewer', trimmed);
    setCommentText('');
    setCommentError('');
  };

  return (
    <div>
      {/* Video Title */}
      <h1 className="font-display text-lg leading-snug font-bold text-[#0f0f0f] dark:text-white sm:text-xl">
        {video.title}
      </h1>

      {/* Channel Info + Action Buttons Row */}
      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-display text-sm font-bold text-white"
            style={{ backgroundColor: video.channelAvatarColor }}
            aria-hidden="true"
          >
            {video.channelInitials}
          </div>

          <div>
            <p className="font-display text-sm font-semibold text-[#0f0f0f] dark:text-white">
              {video.channelName}
            </p>
            <p className="text-xs tabular-nums text-neutral-600 dark:text-[#aaaaaa]">
              {formatCompactCount(liveSubscribers)} subscribers
            </p>
          </div>

          <button
            type="button"
            onClick={() => onToggleSubscribe(video.channelName)}
            aria-pressed={isSubscribed}
            className={`ml-2 inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-red-500 ${
              isSubscribed
                ? 'bg-neutral-200 text-[#0f0f0f] hover:bg-neutral-300 dark:bg-[#272727] dark:text-white dark:hover:bg-[#383838]'
                : 'bg-[#0f0f0f] text-white hover:bg-neutral-800 dark:bg-white dark:text-[#0f0f0f] dark:hover:bg-neutral-200'
            }`}
          >
            {isSubscribed && <Bell className="h-3.5 w-3.5" />}
            <span>{isSubscribed ? 'Subscribed' : 'Subscribe'}</span>
          </button>
        </div>

        {/* Like / Dislike / Watch Later / Download (Video & MP3) / Share */}
        <div className="sp-scrollbar flex w-full items-center gap-2 overflow-x-auto pb-1 sm:w-auto sm:flex-wrap sm:overflow-visible sm:pb-0">
          <div className="inline-flex h-9 shrink-0 items-center overflow-hidden rounded-full bg-neutral-100 dark:bg-[#222222]">
            <button
              type="button"
              onClick={() => onToggleLike(video.id)}
              aria-pressed={isLiked}
              aria-label={`Like video (${formatCompactCount(liveLikes)})`}
              className={`flex h-full items-center gap-1.5 px-3.5 text-sm font-medium transition-colors hover:bg-neutral-200 dark:hover:bg-[#303030] ${
                isLiked
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-[#0f0f0f] dark:text-[#f1f1f1]'
              }`}
            >
              <ThumbsUp className={`h-4 w-4 ${isLiked ? 'fill-current' : ''}`} />
              <span className="font-mono text-xs tabular-nums">
                {formatCompactCount(liveLikes)}
              </span>
            </button>
            <span className="h-5 w-px bg-neutral-300 dark:bg-[#383838]" aria-hidden="true" />
            <button
              type="button"
              onClick={() => onToggleDislike(video.id)}
              aria-pressed={isDisliked}
              aria-label={`Dislike video (${formatCompactCount(liveDislikes)})`}
              className={`flex h-full items-center gap-1.5 px-3.5 text-sm font-medium transition-colors hover:bg-neutral-200 dark:hover:bg-[#303030] ${
                isDisliked
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-[#0f0f0f] dark:text-[#f1f1f1]'
              }`}
            >
              <ThumbsDown className={`h-4 w-4 ${isDisliked ? 'fill-current' : ''}`} />
              <span className="font-mono text-xs tabular-nums">
                {formatCompactCount(liveDislikes)}
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => onToggleWatchLater(video.id)}
            aria-pressed={isInWatchLater}
            className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-red-500 ${
              isInWatchLater
                ? 'bg-emerald-600/15 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                : 'bg-neutral-100 text-[#0f0f0f] hover:bg-neutral-200 dark:bg-[#222222] dark:text-[#f1f1f1] dark:hover:bg-[#303030]'
            }`}
          >
            {isInWatchLater ? (
              <Check className="h-4 w-4" />
            ) : (
              <Clock className="h-4 w-4" />
            )}
            <span>{isInWatchLater ? 'Saved' : 'Watch Later'}</span>
          </button>

          {isOfflineSaved ? (
            <div className="inline-flex h-9 shrink-0 items-center overflow-hidden rounded-full bg-emerald-600/15 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
              <span className="inline-flex h-full items-center gap-1.5 px-3 text-sm font-medium whitespace-nowrap">
                <Check className="h-4 w-4 shrink-0" />
                <span>
                  Offline{offlineSizeBytes ? ` (${formatBytes(offlineSizeBytes)})` : ''}
                </span>
              </span>
              <span className="h-4 w-px bg-emerald-600/25 dark:bg-emerald-400/25" aria-hidden="true" />
              <button
                type="button"
                onClick={() => onExportOfflineFile(video)}
                title="Save video file to device Downloads"
                aria-label="Save video file to device"
                className="flex h-full items-center gap-1 px-2.5 text-xs font-semibold whitespace-nowrap transition-colors hover:bg-emerald-600/20"
              >
                <FolderDown className="h-3.5 w-3.5" />
                <span>Video</span>
              </button>
              <span className="h-4 w-px bg-emerald-600/25 dark:bg-emerald-400/25" aria-hidden="true" />
              <button
                type="button"
                data-download-trigger="true"
                onClick={() => onOpenDownloadSheet(video)}
                title="Download MP3 or another Video quality"
                aria-label="Open MP3 and Video quality download sheet"
                className="flex h-full items-center gap-1 px-2.5 text-xs font-semibold whitespace-nowrap transition-colors hover:bg-emerald-600/20"
              >
                <Music className="h-3.5 w-3.5" />
                <span>{typeof downloadProgress === 'number' ? `${downloadProgress}%` : 'MP3 / HD'}</span>
              </button>
              <span className="h-4 w-px bg-emerald-600/25 dark:bg-emerald-400/25" aria-hidden="true" />
              <button
                type="button"
                onClick={() => onRemoveOffline(video.id)}
                title="Remove from offline storage"
                aria-label="Remove offline download"
                className="flex h-full items-center px-2.5 transition-colors hover:bg-red-600/20 hover:text-red-500"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              data-download-trigger="true"
              onClick={() => onOpenDownloadSheet(video)}
              aria-label="Download Video or MP3"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-neutral-100 px-3.5 text-sm font-medium whitespace-nowrap text-[#0f0f0f] transition-colors hover:bg-neutral-200 focus-visible:outline-2 focus-visible:outline-red-500 dark:bg-[#222222] dark:text-[#f1f1f1] dark:hover:bg-[#303030]"
            >
              {typeof downloadProgress === 'number' ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin text-amber-500" />
                  <span className="font-mono text-xs tabular-nums">
                    Saving {downloadProgress}%
                  </span>
                </>
              ) : (
                <>
                  <Download className="h-4 w-4" />
                  <span>Download</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleShare()}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-neutral-100 px-3.5 text-sm font-medium whitespace-nowrap text-[#0f0f0f] transition-colors hover:bg-neutral-200 focus-visible:outline-2 focus-visible:outline-red-500 dark:bg-[#222222] dark:text-[#f1f1f1] dark:hover:bg-[#303030]"
          >
            {shareCopied ? (
              <Check className="h-4 w-4 text-emerald-500" />
            ) : (
              <Share2 className="h-4 w-4" />
            )}
            <span>{shareCopied ? 'Link copied' : 'Share'}</span>
          </button>
        </div>
      </div>

      {downloadNotice && (
        <div
          role="status"
          className={`mt-3 flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs font-medium ${
            downloadNotice.includes('saved for offline')
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
              : 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300'
          }`}
        >
          <span>{downloadNotice}</span>
          <button
            type="button"
            onClick={onDismissDownloadNotice}
            className="shrink-0 font-semibold underline hover:no-underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Collapsible Description Box */}
      <div className="mt-4 rounded-xl bg-neutral-100 p-4 dark:bg-[#1a1a1a]">
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold tabular-nums text-[#0f0f0f] dark:text-[#f1f1f1]">
          <span>{formatCompactCount(video.views)} views</span>
          <span aria-hidden="true">·</span>
          <span>{video.uploadedAt}</span>
          <span aria-hidden="true">·</span>
          <span>{video.category}</span>
          {video.sourceType === 'youtube' && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-red-600 dark:text-red-400">YouTube</span>
            </>
          )}
        </div>

        <p
          className={`mt-2 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300 ${
            isDescExpanded ? '' : 'line-clamp-2'
          }`}
        >
          {video.description}
        </p>

        <button
          type="button"
          onClick={() => setIsDescExpanded((prev) => !prev)}
          aria-expanded={isDescExpanded}
          className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[#0f0f0f] hover:text-red-600 dark:text-white dark:hover:text-red-400"
        >
          <span>{isDescExpanded ? 'Show less' : 'Show more'}</span>
          {isDescExpanded ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
        </button>
      </div>

      {adsEnabled && <AdBanner placement="watch" />}

      {/* Comments Section */}
      <section aria-label="Comments" className="mt-6">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-5 w-5 text-neutral-600 dark:text-neutral-300" />
          <h2 className="font-display text-base font-bold tabular-nums text-[#0f0f0f] dark:text-white">
            {comments.length} {comments.length === 1 ? 'Comment' : 'Comments'}
          </h2>
        </div>

        {/* New Comment Form */}
        <form onSubmit={handleCommentSubmit} className="mt-4 space-y-2.5">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
            <div className="sm:col-span-1">
              <label htmlFor="comment-author" className="sr-only">
                Your name (optional)
              </label>
              <input
                id="comment-author"
                type="text"
                value={commentAuthor}
                onChange={(e) => setCommentAuthor(e.target.value)}
                placeholder="Your name (optional)"
                className="h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-[#0f0f0f] placeholder:text-neutral-500 focus:border-red-500 focus:outline-none dark:border-[#303030] dark:bg-[#121212] dark:text-white dark:placeholder:text-neutral-400"
              />
            </div>

            <div className="flex gap-2 sm:col-span-3">
              <label htmlFor="comment-input" className="sr-only">
                Add a comment
              </label>
              <input
                id="comment-input"
                type="text"
                value={commentText}
                onChange={(e) => {
                  setCommentText(e.target.value);
                  if (commentError) setCommentError('');
                }}
                placeholder="Add a comment..."
                className="h-10 flex-1 rounded-lg border border-neutral-300 bg-white px-3 text-sm text-[#0f0f0f] placeholder:text-neutral-500 focus:border-red-500 focus:outline-none dark:border-[#303030] dark:bg-[#121212] dark:text-white dark:placeholder:text-neutral-400"
              />
              <button
                type="submit"
                className="h-10 shrink-0 rounded-lg bg-red-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-red-500"
              >
                Comment
              </button>
            </div>
          </div>
          {commentError && (
            <p className="text-xs font-medium text-red-600 dark:text-red-400" role="alert">
              {commentError}
            </p>
          )}
        </form>

        {/* Comments List */}
        <ul className="mt-5 space-y-4">
          {comments.length === 0 ? (
            <li className="rounded-xl border border-neutral-200 px-4 py-6 text-center text-sm text-neutral-500 dark:border-[#272727] dark:text-neutral-400">
              No comments yet. Share the first thought on this video.
            </li>
          ) : (
            comments.map((comment) => (
              <li key={comment.id} className="flex items-start gap-3">
                <div
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-display text-xs font-bold text-white"
                  style={{
                    backgroundColor:
                      comment.avatarColor || getAvatarColor(comment.author),
                  }}
                  aria-hidden="true"
                >
                  {comment.avatarInitials || getInitials(comment.author)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-semibold text-[#0f0f0f] dark:text-white">
                      {comment.author}
                    </span>
                    <span className="text-neutral-500 dark:text-neutral-400">
                      {comment.createdAt}
                    </span>
                  </div>
                  <p className="mt-1 text-sm leading-relaxed text-neutral-800 dark:text-neutral-200">
                    {comment.text}
                  </p>
                </div>
              </li>
            ))
          )}
        </ul>
      </section>
    </div>
  );
};

interface UpNextSidebarProps {
  upNextVideos: VideoItem[];
  autoplay: boolean;
  onToggleAutoplay: () => void;
  onSelectVideo: (video: VideoItem) => void;
}

const UpNextItemCard: React.FC<{
  video: VideoItem;
  onSelect: (video: VideoItem) => void;
}> = ({ video, onSelect }) => {
  const [imgError, setImgError] = useState(false);
  const showImage = Boolean(video.thumbnailUrl) && !imgError;

  return (
    <button
      type="button"
      onClick={() => onSelect(video)}
      className="group flex w-full items-start gap-3 rounded-xl p-1.5 text-left transition-colors hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-red-500 dark:hover:bg-[#1f1f1f]"
    >
      <div className="relative aspect-video w-40 shrink-0 overflow-hidden rounded-lg bg-neutral-200 dark:bg-[#1a1a1a]">
        {showImage ? (
          <img
            src={video.thumbnailUrl}
            alt={video.title}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <VideoPosterArtwork
            theme={video.artworkTheme}
            title={video.title}
            category={video.category}
          />
        )}
        <span className="absolute right-1.5 bottom-1.5 rounded bg-black/80 px-1 py-0.5 font-mono text-[11px] font-medium tabular-nums text-white">
          {video.duration}
        </span>
      </div>

      <div className="min-w-0 flex-1">
        <h4 className="line-clamp-2 font-display text-sm leading-snug font-semibold text-[#0f0f0f] group-hover:text-red-600 dark:text-[#f1f1f1] dark:group-hover:text-red-400">
          {video.title}
        </h4>
        <p className="mt-1 truncate text-xs text-neutral-600 dark:text-[#aaaaaa]">
          {video.channelName}
        </p>
        <div className="mt-0.5 flex items-center gap-1 text-xs tabular-nums text-neutral-600 dark:text-[#aaaaaa]">
          <span>{formatCompactCount(video.views)} views</span>
          <span aria-hidden="true">·</span>
          <span>{video.uploadedAt}</span>
        </div>
      </div>
    </button>
  );
};

export const UpNextSidebar: React.FC<UpNextSidebarProps> = ({
  upNextVideos,
  autoplay,
  onToggleAutoplay,
  onSelectVideo,
}) => (
  <aside aria-label="Up Next recommended videos" className="w-full">
    <div className="mb-3 flex items-center justify-between">
      <h2 className="font-display text-base font-bold text-[#0f0f0f] dark:text-white">
        Up Next
      </h2>

      <div className="flex items-center gap-2">
        <span className="text-xs font-medium text-neutral-600 dark:text-neutral-400">
          Autoplay
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={autoplay}
          aria-label="Toggle autoplay next video"
          onClick={onToggleAutoplay}
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-red-500 ${
            autoplay ? 'bg-red-600' : 'bg-neutral-300 dark:bg-[#383838]'
          }`}
        >
          <span
            className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${
              autoplay ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </div>
    </div>

    <div className="space-y-2.5">
      {upNextVideos.map((item) => (
        <UpNextItemCard key={item.id} video={item} onSelect={onSelectVideo} />
      ))}
    </div>
  </aside>
);
