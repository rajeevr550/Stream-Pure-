import React, { useEffect, useState } from 'react';
import { Film, Link2, Loader2, Upload, X, Youtube } from 'lucide-react';
import type { SelectableCategory, UserVideoInput, VideoItem } from '../types/video';
import { apiUrl, hasCustomApiBase, isCapacitorNative } from '../utils/api';
import { fetchYouTubeVideoMetaClient } from '../utils/youtubeClientFallback';
import {
  buildUserVideoItem,
  extractYouTubeId,
  validateVideoInput,
} from '../utils/videoLogic';

interface AddVideoModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddVideo: (video: VideoItem) => void;
}

const CATEGORIES: SelectableCategory[] = [
  'Tech',
  'Music',
  'Nature',
  'Education',
  'Gaming',
  'News',
];

export const AddVideoModal: React.FC<AddVideoModalProps> = ({
  isOpen,
  onClose,
  onAddVideo,
}) => {
  const [mode, setMode] = useState<'youtube' | 'url' | 'file'>('youtube');
  const [title, setTitle] = useState('');
  const [channelName, setChannelName] = useState('');
  const [category, setCategory] = useState<SelectableCategory>('Tech');
  const [videoUrl, setVideoUrl] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [detectedDuration, setDetectedDuration] = useState<number>(0);
  const [isFetchingMeta, setIsFetchingMeta] = useState(false);
  const [metaNotice, setMetaNotice] = useState<string | null>(null);
  const [errors, setErrors] = useState<
    Partial<Record<'title' | 'channelName' | 'videoUrl' | 'file' | 'thumbnailUrl', string>>
  >({});

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const resetForm = () => {
    setTitle('');
    setChannelName('');
    setCategory('Tech');
    setVideoUrl('');
    setThumbnailUrl('');
    setSelectedFile(null);
    setDetectedDuration(0);
    setMetaNotice(null);
    setErrors({});
  };

  const handleFetchYouTubeMeta = async (rawValue: string) => {
    const ytId = extractYouTubeId(rawValue);
    if (!ytId) return;
    setIsFetchingMeta(true);
    setMetaNotice(null);
    try {
      let data: {
        title?: string;
        channelName?: string;
        thumbnailUrl?: string;
      } | null = null;
      if (isCapacitorNative() && !hasCustomApiBase()) {
        data = await fetchYouTubeVideoMetaClient(rawValue.trim());
      } else {
        const res = await fetch(apiUrl(`/api/youtube/video?url=${encodeURIComponent(rawValue.trim())}`));
        if (res.ok) {
          data = (await res.json()) as {
            title?: string;
            channelName?: string;
            thumbnailUrl?: string;
          };
        } else if (isCapacitorNative()) {
          data = await fetchYouTubeVideoMetaClient(rawValue.trim());
        }
      }
      if (!data) return;
      if (data.title && !title.trim()) setTitle(data.title);
      if (data.channelName && !channelName.trim()) setChannelName(data.channelName);
      if (data.thumbnailUrl && !thumbnailUrl.trim()) setThumbnailUrl(data.thumbnailUrl);
      setMetaNotice('Loaded title, channel, and thumbnail from YouTube.');
    } catch {
      // Ignore metadata fetch errors; user can still fill manually
    } finally {
      setIsFetchingMeta(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setSelectedFile(file);
    setErrors((prev) => ({ ...prev, file: undefined }));

    if (file) {
      if (!title.trim()) {
        const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ');
        setTitle(cleanName);
      }
      const tempUrl = URL.createObjectURL(file);
      const probe = document.createElement('video');
      probe.preload = 'metadata';
      probe.onloadedmetadata = () => {
        if (Number.isFinite(probe.duration) && probe.duration > 0) {
          setDetectedDuration(Math.round(probe.duration));
        }
        URL.revokeObjectURL(tempUrl);
      };
      probe.onerror = () => {
        URL.revokeObjectURL(tempUrl);
      };
      probe.src = tempUrl;
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const input: UserVideoInput = {
      mode,
      title,
      channelName,
      category,
      videoUrl,
      thumbnailUrl,
      file: selectedFile,
      durationSeconds: detectedDuration,
    };

    const validation = validateVideoInput(input);
    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    const resolvedUrl =
      mode === 'file' && selectedFile
        ? URL.createObjectURL(selectedFile)
        : videoUrl.trim();

    const newVideo = buildUserVideoItem(input, resolvedUrl);
    onAddVideo(newVideo);
    resetForm();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-video-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-2xl dark:border-[#2e2e2e] dark:bg-[#181818]"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-neutral-200 px-6 py-4 dark:border-[#2a2a2a]">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-600/10 text-red-600 dark:bg-red-500/15 dark:text-red-400">
              <Film className="h-4 w-4" />
            </span>
            <h2
              id="add-video-title"
              className="font-display text-lg font-bold text-[#0f0f0f] dark:text-white"
            >
              Add Video
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-9 w-9 items-center justify-center rounded-full text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-[#2a2a2a] dark:hover:text-white"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Source Mode Tabs */}
        <div className="px-6 pt-4">
          <div
            role="tablist"
            aria-label="Video source type"
            className="grid grid-cols-3 gap-1 rounded-xl bg-neutral-100 p-1 dark:bg-[#101010]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'youtube'}
              onClick={() => {
                setMode('youtube');
                setMetaNotice(null);
                setErrors({});
              }}
              className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors sm:text-sm ${
                mode === 'youtube'
                  ? 'bg-white text-[#0f0f0f] shadow-xs dark:bg-[#272727] dark:text-white'
                  : 'text-neutral-600 hover:text-[#0f0f0f] dark:text-neutral-400 dark:hover:text-white'
              }`}
            >
              <Youtube className="h-4 w-4 text-red-600 dark:text-red-400" />
              <span>YouTube</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={mode === 'url'}
              onClick={() => {
                setMode('url');
                setMetaNotice(null);
                setErrors({});
              }}
              className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors sm:text-sm ${
                mode === 'url'
                  ? 'bg-white text-[#0f0f0f] shadow-xs dark:bg-[#272727] dark:text-white'
                  : 'text-neutral-600 hover:text-[#0f0f0f] dark:text-neutral-400 dark:hover:text-white'
              }`}
            >
              <Link2 className="h-4 w-4" />
              <span>Direct URL</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={mode === 'file'}
              onClick={() => {
                setMode('file');
                setMetaNotice(null);
                setErrors({});
              }}
              className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors sm:text-sm ${
                mode === 'file'
                  ? 'bg-white text-[#0f0f0f] shadow-xs dark:bg-[#272727] dark:text-white'
                  : 'text-neutral-600 hover:text-[#0f0f0f] dark:text-neutral-400 dark:hover:text-white'
              }`}
            >
              <Upload className="h-4 w-4" />
              <span>Local File</span>
            </button>
          </div>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5" noValidate>
          {mode === 'youtube' ? (
            <div>
              <label
                htmlFor="add-youtube-url"
                className="mb-1.5 block text-xs font-semibold text-neutral-700 dark:text-neutral-300"
              >
                YouTube Video URL or ID *
              </label>
              <div className="flex gap-2">
                <input
                  id="add-youtube-url"
                  type="url"
                  value={videoUrl}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setVideoUrl(nextVal);
                    if (errors.videoUrl) setErrors((p) => ({ ...p, videoUrl: undefined }));
                    if (extractYouTubeId(nextVal)) {
                      void handleFetchYouTubeMeta(nextVal);
                    }
                  }}
                  placeholder="https://www.youtube.com/watch?v=... or youtu.be/..."
                  className="h-10 flex-1 rounded-lg border border-neutral-300 bg-white px-3 text-sm text-[#0f0f0f] placeholder:text-neutral-400 focus:border-red-500 focus:outline-none dark:border-[#343434] dark:bg-[#101010] dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => void handleFetchYouTubeMeta(videoUrl)}
                  disabled={isFetchingMeta || !extractYouTubeId(videoUrl)}
                  className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-neutral-300 bg-neutral-100 px-3 text-xs font-semibold text-[#0f0f0f] transition-colors hover:bg-neutral-200 disabled:opacity-50 dark:border-[#343434] dark:bg-[#242424] dark:text-white dark:hover:bg-[#303030]"
                >
                  {isFetchingMeta ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : null}
                  <span>Auto-Fill</span>
                </button>
              </div>
              {metaNotice && (
                <p className="mt-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  {metaNotice}
                </p>
              )}
              {errors.videoUrl && (
                <p className="mt-1 text-xs font-medium text-red-600 dark:text-red-400" role="alert">
                  {errors.videoUrl}
                </p>
              )}
            </div>
          ) : mode === 'url' ? (
            <div>
              <label
                htmlFor="add-video-url"
                className="mb-1.5 block text-xs font-semibold text-neutral-700 dark:text-neutral-300"
              >
                Direct Video URL (MP4 / WebM) *
              </label>
              <input
                id="add-video-url"
                type="url"
                value={videoUrl}
                onChange={(e) => {
                  setVideoUrl(e.target.value);
                  if (errors.videoUrl) setErrors((p) => ({ ...p, videoUrl: undefined }));
                }}
                placeholder="https://example.com/stream.mp4"
                className="h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-[#0f0f0f] placeholder:text-neutral-400 focus:border-red-500 focus:outline-none dark:border-[#343434] dark:bg-[#101010] dark:text-white"
              />
              {errors.videoUrl && (
                <p className="mt-1 text-xs font-medium text-red-600 dark:text-red-400" role="alert">
                  {errors.videoUrl}
                </p>
              )}
            </div>
          ) : (
            <div>
              <label
                htmlFor="add-video-file"
                className="mb-1.5 block text-xs font-semibold text-neutral-700 dark:text-neutral-300"
              >
                Choose Video File from Device *
              </label>
              <label
                htmlFor="add-video-file"
                className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-neutral-300 bg-neutral-50 px-4 py-5 text-center transition-colors hover:border-red-500 dark:border-[#3a3a3a] dark:bg-[#121212] dark:hover:border-red-500"
              >
                <Upload className="mb-2 h-6 w-6 text-neutral-500 dark:text-neutral-400" />
                <span className="text-sm font-medium text-[#0f0f0f] dark:text-white">
                  {selectedFile ? selectedFile.name : 'Select an MP4, WebM, or Ogg video'}
                </span>
                <span className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                  Plays locally in your browser with zero uploads or ads
                </span>
                <input
                  id="add-video-file"
                  type="file"
                  accept="video/mp4,video/webm,video/ogg,video/*"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>
              {errors.file && (
                <p className="mt-1 text-xs font-medium text-red-600 dark:text-red-400" role="alert">
                  {errors.file}
                </p>
              )}
            </div>
          )}

          <div>
            <label
              htmlFor="add-video-title-input"
              className="mb-1.5 block text-xs font-semibold text-neutral-700 dark:text-neutral-300"
            >
              Video Title *
            </label>
            <input
              id="add-video-title-input"
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (errors.title) setErrors((p) => ({ ...p, title: undefined }));
              }}
              placeholder="e.g. Custom 4K Architecture Walkthrough"
              className="h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-[#0f0f0f] placeholder:text-neutral-400 focus:border-red-500 focus:outline-none dark:border-[#343434] dark:bg-[#101010] dark:text-white"
            />
            {errors.title && (
              <p className="mt-1 text-xs font-medium text-red-600 dark:text-red-400" role="alert">
                {errors.title}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="add-video-channel"
                className="mb-1.5 block text-xs font-semibold text-neutral-700 dark:text-neutral-300"
              >
                Channel Name *
              </label>
              <input
                id="add-video-channel"
                type="text"
                value={channelName}
                onChange={(e) => {
                  setChannelName(e.target.value);
                  if (errors.channelName) setErrors((p) => ({ ...p, channelName: undefined }));
                }}
                placeholder="e.g. Studio North"
                className="h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-[#0f0f0f] placeholder:text-neutral-400 focus:border-red-500 focus:outline-none dark:border-[#343434] dark:bg-[#101010] dark:text-white"
              />
              {errors.channelName && (
                <p className="mt-1 text-xs font-medium text-red-600 dark:text-red-400" role="alert">
                  {errors.channelName}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="add-video-category"
                className="mb-1.5 block text-xs font-semibold text-neutral-700 dark:text-neutral-300"
              >
                Category
              </label>
              <select
                id="add-video-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as SelectableCategory)}
                className="h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-[#0f0f0f] focus:border-red-500 focus:outline-none dark:border-[#343434] dark:bg-[#101010] dark:text-white"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="add-video-thumb"
              className="mb-1.5 block text-xs font-semibold text-neutral-700 dark:text-neutral-300"
            >
              Thumbnail URL (Optional)
            </label>
            <input
              id="add-video-thumb"
              type="url"
              value={thumbnailUrl}
              onChange={(e) => {
                setThumbnailUrl(e.target.value);
                if (errors.thumbnailUrl) setErrors((p) => ({ ...p, thumbnailUrl: undefined }));
              }}
              placeholder="https://example.com/poster.jpg"
              className="h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-[#0f0f0f] placeholder:text-neutral-400 focus:border-red-500 focus:outline-none dark:border-[#343434] dark:bg-[#101010] dark:text-white"
            />
            {errors.thumbnailUrl && (
              <p className="mt-1 text-xs font-medium text-red-600 dark:text-red-400" role="alert">
                {errors.thumbnailUrl}
              </p>
            )}
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-2.5 border-t border-neutral-200 pt-4 dark:border-[#2a2a2a]">
            <button
              type="button"
              onClick={onClose}
              className="h-10 rounded-lg px-4 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-[#272727]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-10 rounded-lg bg-red-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-red-500"
            >
              Add &amp; Watch
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
