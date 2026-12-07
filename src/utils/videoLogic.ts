import type {
  DoubleTapSeekSeconds,
  DownloadVideoQualityPreference,
  MiniPlayerCorner,
  Mp3BitratePreference,
  PersistedState,
  PlaybackRatePreference,
  SelectableCategory,
  SidebarSection,
  UserVideoInput,
  VideoCategory,
  VideoItem,
  VideoQualityPreference,
  WatchSignal,
} from '../types/video';

export type { MiniPlayerCorner };

export const STORAGE_KEY = 'streampure_state_v1';

export const QUALITY_PREFERENCES: VideoQualityPreference[] = [
  'auto',
  '2160p',
  '1440p',
  '1080p',
  '720p',
  '480p',
  '360p',
];

export const PLAYBACK_RATE_OPTIONS: PlaybackRatePreference[] = [0.5, 0.75, 1, 1.25, 1.5, 2];

export const DOUBLE_TAP_SEEK_OPTIONS: DoubleTapSeekSeconds[] = [5, 10, 15, 30];

export const MINI_PLAYER_CORNERS: MiniPlayerCorner[] = [
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right',
];

export const MP3_BITRATE_OPTIONS: Mp3BitratePreference[] = ['128', '160', '192', '320'];

export const DOWNLOAD_QUALITY_OPTIONS: DownloadVideoQualityPreference[] = [
  '360',
  '480',
  '720',
  '1080',
  'original',
];

export const DEFAULT_PERSISTED_STATE: PersistedState = {
  theme: 'dark',
  historyIds: [],
  watchSignals: [],
  likedIds: [],
  dislikedIds: [],
  watchLaterIds: [],
  subscribedChannels: ['Blender Open Studio', 'Mango VFX Lab'],
  userUrlVideos: [],
  userCommentsByVideo: {},
  autoplay: true,
  backgroundPlay: true,
  preferredQuality: 'auto',
  defaultPlaybackRate: 1,
  autoLandscapeFullscreen: true,
  doubleTapSeekSeconds: 10,
  miniPlayerCorner: 'bottom-right',
  theaterModeDefault: false,
  defaultMp3Bitrate: '192',
  defaultDownloadQuality: '720',
  autoSaveDownloadsToDevice: true,
  adsEnabled: true,
};

export function mapYouTubeQualityToPreference(ytQuality: string): VideoQualityPreference {
  switch (ytQuality) {
    case 'hd2160':
      return '2160p';
    case 'hd1440':
      return '1440p';
    case 'hd1080':
      return '1080p';
    case 'hd720':
      return '720p';
    case 'large':
      return '480p';
    case 'medium':
    case 'small':
    case 'tiny':
      return '360p';
    default:
      return 'auto';
  }
}

export function mapPreferenceToYouTubeQuality(pref: VideoQualityPreference): string {
  switch (pref) {
    case '2160p':
      return 'hd2160';
    case '1440p':
      return 'hd1440';
    case '1080p':
      return 'hd1080';
    case '720p':
      return 'hd720';
    case '480p':
      return 'large';
    case '360p':
      return 'medium';
    default:
      return 'default';
  }
}

export function formatQualityLabel(pref: VideoQualityPreference): string {
  if (pref === 'auto') return 'Auto';
  if (pref === '2160p') return '4K';
  return pref;
}

export function shouldUseLandscapeRotationFallback(params: {
  isFullscreen: boolean;
  viewportWidth: number;
  viewportHeight: number;
  manualOverride?: boolean;
}): boolean {
  if (!params.isFullscreen || params.manualOverride) return false;
  if (params.viewportWidth <= 0 || params.viewportHeight <= 0) return false;
  return params.viewportHeight > params.viewportWidth;
}

export function resolveMiniPlayerCorner(params: {
  centerX: number;
  centerY: number;
  viewportWidth: number;
  viewportHeight: number;
}): MiniPlayerCorner {
  const vertical = params.centerY < params.viewportHeight / 2 ? 'top' : 'bottom';
  const horizontal = params.centerX < params.viewportWidth / 2 ? 'left' : 'right';
  return `${vertical}-${horizontal}`;
}

export interface DownloadFormatPreset {
  id: string;
  mediaKind: 'audio' | 'video';
  formatBadge: 'MP3' | 'MP4';
  label: string;
  sublabel: string;
  bitrateKbps?: '128' | '160' | '192' | '320';
  videoQuality?: 'original' | '360' | '480' | '720' | '1080';
  estimatedBytes: number;
}

export function buildDownloadFormatPresets(durationSeconds: number): {
  music: DownloadFormatPreset[];
  video: DownloadFormatPreset[];
} {
  const safeSeconds = Number.isFinite(durationSeconds) && durationSeconds > 0 ? durationSeconds : 180;
  const estimate = (kbps: number) => Math.max(64 * 1024, Math.round((kbps * 1000 * safeSeconds) / 8));

  const music: DownloadFormatPreset[] = [
    {
      id: 'mp3-128',
      mediaKind: 'audio',
      formatBadge: 'MP3',
      label: '128K',
      sublabel: 'Fast & Compact',
      bitrateKbps: '128',
      estimatedBytes: estimate(128),
    },
    {
      id: 'mp3-160',
      mediaKind: 'audio',
      formatBadge: 'MP3',
      label: '160K',
      sublabel: 'Balanced Audio',
      bitrateKbps: '160',
      estimatedBytes: estimate(160),
    },
    {
      id: 'mp3-192',
      mediaKind: 'audio',
      formatBadge: 'MP3',
      label: '192K',
      sublabel: 'High Quality',
      bitrateKbps: '192',
      estimatedBytes: estimate(192),
    },
    {
      id: 'mp3-320',
      mediaKind: 'audio',
      formatBadge: 'MP3',
      label: '320K',
      sublabel: 'Studio HQ',
      bitrateKbps: '320',
      estimatedBytes: estimate(320),
    },
  ];

  const video: DownloadFormatPreset[] = [
    {
      id: 'mp4-360',
      mediaKind: 'video',
      formatBadge: 'MP4',
      label: '360p',
      sublabel: 'Data Saver',
      videoQuality: '360',
      estimatedBytes: estimate(700),
    },
    {
      id: 'mp4-480',
      mediaKind: 'video',
      formatBadge: 'MP4',
      label: '480p',
      sublabel: 'Standard SD',
      videoQuality: '480',
      estimatedBytes: estimate(1200),
    },
    {
      id: 'mp4-720',
      mediaKind: 'video',
      formatBadge: 'MP4',
      label: '720p HD',
      sublabel: 'Crisp HD',
      videoQuality: '720',
      estimatedBytes: estimate(2600),
    },
    {
      id: 'mp4-1080',
      mediaKind: 'video',
      formatBadge: 'MP4',
      label: '1080p HD',
      sublabel: 'Full HD',
      videoQuality: '1080',
      estimatedBytes: estimate(4800),
    },
    {
      id: 'mp4-original',
      mediaKind: 'video',
      formatBadge: 'MP4',
      label: 'Original',
      sublabel: 'Instant Direct Save',
      videoQuality: 'original',
      estimatedBytes: estimate(1800),
    },
  ];

  return { music, video };
}

export function extractYouTubeId(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();

    if (host === 'youtu.be') {
      const candidate = parsed.pathname.split('/').filter(Boolean)[0];
      return candidate && /^[a-zA-Z0-9_-]{11}$/.test(candidate) ? candidate : null;
    }

    if (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'youtube-nocookie.com'
    ) {
      const vParam = parsed.searchParams.get('v');
      if (vParam && /^[a-zA-Z0-9_-]{11}$/.test(vParam)) return vParam;

      const parts = parsed.pathname.split('/').filter(Boolean);
      if (
        parts.length >= 2 &&
        (parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live')
      ) {
        const candidate = parts[1];
        return candidate && /^[a-zA-Z0-9_-]{11}$/.test(candidate) ? candidate : null;
      }
    }
  } catch {
    return null;
  }

  return null;
}

export interface FilterVideosParams {
  videos: VideoItem[];
  section: SidebarSection;
  category: VideoCategory;
  query: string;
  historyIds: string[];
  likedIds: string[];
  watchLaterIds: string[];
  offlineIds?: string[];
  subscribedChannels: string[];
}

export function filterVideos({
  videos,
  section,
  category,
  query,
  historyIds,
  likedIds,
  watchLaterIds,
  offlineIds = [],
  subscribedChannels,
}: FilterVideosParams): VideoItem[] {
  const normalizedQuery = query.trim().toLowerCase();

  let list: VideoItem[];

  switch (section) {
    case 'youtube': {
      list = videos.filter((v) => v.sourceType === 'youtube' || Boolean(v.youtubeId));
      break;
    }
    case 'offline': {
      const byId = new Map(videos.map((v) => [v.id, v]));
      list = offlineIds
        .map((id) => byId.get(id))
        .filter((v): v is VideoItem => Boolean(v));
      break;
    }
    case 'trending': {
      list = [...videos].sort((a, b) => b.views - a.views);
      break;
    }
    case 'subscriptions': {
      const subSet = new Set(subscribedChannels);
      list = videos.filter((v) => subSet.has(v.channelName));
      break;
    }
    case 'history': {
      const byId = new Map(videos.map((v) => [v.id, v]));
      list = historyIds
        .map((id) => byId.get(id))
        .filter((v): v is VideoItem => Boolean(v));
      break;
    }
    case 'liked': {
      const likedSet = new Set(likedIds);
      list = videos.filter((v) => likedSet.has(v.id));
      break;
    }
    case 'watchLater': {
      const laterSet = new Set(watchLaterIds);
      list = videos.filter((v) => laterSet.has(v.id));
      break;
    }
    case 'home':
    default: {
      list = videos;
      break;
    }
  }

  if (category !== 'All') {
    list = list.filter((v) => v.category === category);
  }

  if (normalizedQuery) {
    list = list.filter(
      (v) =>
        v.title.toLowerCase().includes(normalizedQuery) ||
        v.channelName.toLowerCase().includes(normalizedQuery) ||
        v.category.toLowerCase().includes(normalizedQuery) ||
        v.description.toLowerCase().includes(normalizedQuery),
    );
  }

  return list;
}

export function getSearchSuggestions(
  videos: VideoItem[],
  query: string,
  limit = 6,
): VideoItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];

  const startsWithMatches: VideoItem[] = [];
  const containsMatches: VideoItem[] = [];

  for (const video of videos) {
    const titleLower = video.title.toLowerCase();
    const channelLower = video.channelName.toLowerCase();
    const catLower = video.category.toLowerCase();

    if (titleLower.startsWith(q) || channelLower.startsWith(q)) {
      startsWithMatches.push(video);
    } else if (
      titleLower.includes(q) ||
      channelLower.includes(q) ||
      catLower.includes(q)
    ) {
      containsMatches.push(video);
    }
  }

  return [...startsWithMatches, ...containsMatches].slice(0, limit);
}

export function shouldAutoSearchYouTube(query: string, section: SidebarSection): boolean {
  if (section !== 'home' && section !== 'youtube') return false;
  return query.trim().length >= 2;
}

export function mergeYouTubeSearchResults(
  baseFiltered: VideoItem[],
  liveResults: VideoItem[],
): VideoItem[] {
  if (liveResults.length === 0) return baseFiltered;
  const seen = new Set(baseFiltered.map((v) => v.id));
  const extras = liveResults.filter((v) => !seen.has(v.id));
  return [...baseFiltered, ...extras];
}

const TOPIC_STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'this',
  'that',
  'your',
  'into',
  'over',
  'how',
  'why',
  'what',
  'when',
  'where',
  'who',
  'official',
  'video',
  'videos',
  'full',
  'new',
  'latest',
  'best',
  'top',
  'free',
  'watch',
  'live',
  'short',
  'shorts',
  'feat',
  'part',
  'episode',
  'open',
  'youtube',
  'streampure',
  '2024',
  '2025',
  '2026',
  '1080p',
  '720p',
  '60fps',
]);

export function extractTopicKeywords(title: string, channelName = ''): string[] {
  const combined = `${title} ${channelName}`.toLowerCase();
  const rawTokens = combined.match(/[a-z0-9\u0900-\u097f]{3,}/g) || [];
  const seen = new Set<string>();
  const keywords: string[] = [];

  for (const token of rawTokens) {
    if (TOPIC_STOP_WORDS.has(token)) continue;
    if (/^\d+$/.test(token)) continue;
    if (!seen.has(token)) {
      seen.add(token);
      keywords.push(token);
      if (keywords.length >= 8) break;
    }
  }
  return keywords;
}

export function recordWatchSignal(
  existing: WatchSignal[],
  video: VideoItem,
  now = Date.now(),
): WatchSignal[] {
  const nextSignal: WatchSignal = {
    videoId: video.id,
    title: video.title,
    channelName: video.channelName,
    category: video.category,
    keywords: extractTopicKeywords(video.title, video.channelName),
    watchedAt: now,
  };
  return [nextSignal, ...existing.filter((s) => s.videoId !== video.id)].slice(0, 25);
}

export function buildPersonalizedYouTubeQuery(signals: WatchSignal[]): string | null {
  if (signals.length === 0) return null;
  const latest = signals[0];
  const titleTokens = extractTopicKeywords(latest.title);
  if (titleTokens.length >= 2) {
    return titleTokens.slice(0, 4).join(' ');
  }
  if (titleTokens.length === 1) {
    return `${titleTokens[0]} ${latest.category.toLowerCase()}`;
  }
  const cleanChannel = latest.channelName.trim();
  if (cleanChannel) {
    return `${cleanChannel} ${latest.category.toLowerCase()}`;
  }
  return `${latest.category.toLowerCase()} trending`;
}

export function getDominantInterestLabel(signals: WatchSignal[]): string | null {
  if (signals.length === 0) return null;
  return signals[0].category;
}

export interface RankHomeFeedParams {
  videos: VideoItem[];
  watchSignals: WatchSignal[];
  likedIds: string[];
  subscribedChannels: string[];
}

export function rankVideosForHomeFeed({
  videos,
  watchSignals,
  likedIds,
  subscribedChannels,
}: RankHomeFeedParams): VideoItem[] {
  if (watchSignals.length === 0 || videos.length <= 1) return videos;

  const likedSet = new Set(likedIds);
  const subSet = new Set(subscribedChannels.map((c) => c.toLowerCase()));
  const watchedIdRank = new Map<string, number>();

  const categoryWeights = new Map<SelectableCategory, number>();

  watchSignals.forEach((signal, idx) => {
    watchedIdRank.set(signal.videoId, idx);
    const recencyWeight = Math.pow(0.7, idx) * (likedSet.has(signal.videoId) ? 1.35 : 1);

    categoryWeights.set(
      signal.category,
      (categoryWeights.get(signal.category) ?? 0) + recencyWeight,
    );
  });

  const latestCategory = watchSignals[0].category;

  const scored = videos.map((video, originalIndex) => {
    const watchedIdx = watchedIdRank.get(video.id);
    const chanKey = video.channelName.trim().toLowerCase();
    const candidateText = `${video.title} ${video.channelName} ${video.description}`.toLowerCase();

    let score = 0;

    // Strong immediate match for the most recently watched video's category
    if (video.category === latestCategory) {
      score += 65;
    }

    const catWeight = categoryWeights.get(video.category) ?? 0;
    score += catWeight * 40;

    if (subSet.has(chanKey)) {
      score += 6;
    }

    // Score channel & keyword overlap from OTHER watched videos (preventing self-match inflation)
    let keywordScore = 0;
    let channelScore = 0;
    watchSignals.forEach((signal, idx) => {
      if (signal.videoId === video.id) return;
      const recencyWeight = Math.pow(0.7, idx) * (likedSet.has(signal.videoId) ? 1.35 : 1);
      if (signal.channelName.trim().toLowerCase() === chanKey && chanKey) {
        channelScore += recencyWeight * 35;
      }
      for (const kw of signal.keywords) {
        if (candidateText.includes(kw)) {
          keywordScore += recencyWeight * 28;
        }
      }
    });

    score += channelScore + Math.min(180, keywordScore);

    // Keep fresh unwatched videos of the matched type ahead of the exact video just watched
    if (watchedIdx === 0) {
      score -= 80;
    } else if (watchedIdx !== undefined) {
      score -= 24;
    }

    return { video, score, originalIndex };
  });

  scored.sort((a, b) => {
    if (Math.abs(b.score - a.score) > 0.001) {
      return b.score - a.score;
    }
    return a.originalIndex - b.originalIndex;
  });

  return scored.map((entry) => entry.video);
}

export function getUpNextVideos(
  videos: VideoItem[],
  currentVideoId: string,
  limit = 10,
): VideoItem[] {
  const current = videos.find((v) => v.id === currentVideoId);
  const remaining = videos.filter((v) => v.id !== currentVideoId);

  if (!current) {
    return remaining.slice(0, limit);
  }

  const currentKeywords = extractTopicKeywords(current.title, current.channelName);
  const currentChannel = current.channelName.trim().toLowerCase();

  const scored = remaining.map((candidate, idx) => {
    let score = 0;
    if (candidate.category === current.category) score += 50;
    if (candidate.channelName.trim().toLowerCase() === currentChannel) score += 35;
    const text = `${candidate.title} ${candidate.channelName}`.toLowerCase();
    for (const kw of currentKeywords) {
      if (text.includes(kw)) score += 20;
    }
    return { candidate, score, idx };
  });

  scored.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.idx - b.idx));
  return scored.slice(0, limit).map((s) => s.candidate);
}

export function formatDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '0:00';
  const rounded = Math.floor(totalSeconds);
  const hours = Math.floor(rounded / 3600);
  const minutes = Math.floor((rounded % 3600) / 60);
  const seconds = rounded % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function formatCompactCount(count: number): string {
  if (!Number.isFinite(count) || count < 0) return '0';
  if (count >= 1_000_000) {
    const val = count / 1_000_000;
    return `${val >= 10 ? Math.round(val) : val.toFixed(1).replace(/\.0$/, '')}M`;
  }
  if (count >= 1_000) {
    const val = count / 1_000;
    return `${val >= 10 ? Math.round(val) : val.toFixed(1).replace(/\.0$/, '')}K`;
  }
  return String(Math.round(count));
}

export function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'SP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function getAvatarColor(name: string): string {
  const palette = [
    '#dc2626',
    '#0284c7',
    '#059669',
    '#7c3aed',
    '#d97706',
    '#0d9488',
    '#be123c',
    '#4338ca',
  ];
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return palette[hash % palette.length];
}

export interface ValidationResult {
  valid: boolean;
  errors: Partial<Record<'title' | 'channelName' | 'videoUrl' | 'file' | 'thumbnailUrl', string>>;
}

export function isValidHttpOrBlobUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'blob:';
  } catch {
    return false;
  }
}

export function validateVideoInput(input: UserVideoInput): ValidationResult {
  const errors: ValidationResult['errors'] = {};

  if (!input.title.trim()) {
    errors.title = 'Please enter a video title.';
  } else if (input.title.trim().length < 2) {
    errors.title = 'Title must be at least 2 characters.';
  }

  if (!input.channelName.trim()) {
    errors.channelName = 'Please enter a channel name.';
  }

  if (input.mode === 'youtube') {
    const url = input.videoUrl.trim();
    if (!url) {
      errors.videoUrl = 'Please paste a YouTube video URL or 11-character video ID.';
    } else if (!extractYouTubeId(url)) {
      errors.videoUrl = 'Enter a valid YouTube link (youtube.com/watch?v=..., youtu.be/..., or Shorts).';
    }
  } else if (input.mode === 'url') {
    const url = input.videoUrl.trim();
    if (!url) {
      errors.videoUrl = 'Please paste a direct MP4 or WebM video URL.';
    } else if (!isValidHttpOrBlobUrl(url)) {
      errors.videoUrl = 'Enter a valid http:// or https:// video stream URL.';
    }
  } else {
    if (!input.file) {
      errors.file = 'Please select a local video file from your device.';
    }
  }

  if (input.thumbnailUrl && input.thumbnailUrl.trim()) {
    if (!isValidHttpOrBlobUrl(input.thumbnailUrl.trim())) {
      errors.thumbnailUrl = 'Thumbnail must be a valid http:// or https:// image URL.';
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function buildUserVideoItem(
  input: UserVideoInput,
  resolvedUrl: string,
  id = `user-${Date.now()}`,
): VideoItem {
  const channel = input.channelName.trim();
  const handle = `@${channel.toLowerCase().replace(/[^a-z0-9]+/g, '') || 'creator'}`;
  const seconds = input.durationSeconds && input.durationSeconds > 0 ? input.durationSeconds : 0;

  if (input.mode === 'youtube') {
    const youtubeId = extractYouTubeId(resolvedUrl) || extractYouTubeId(input.videoUrl) || '';
    const canonicalUrl = youtubeId ? `https://www.youtube.com/watch?v=${youtubeId}` : resolvedUrl;
    const thumb =
      input.thumbnailUrl?.trim() ||
      (youtubeId ? `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg` : undefined);

    return {
      id: youtubeId ? `yt-${youtubeId}` : id,
      youtubeId,
      sourceType: 'youtube',
      title: input.title.trim(),
      channelName: channel,
      channelHandle: handle,
      channelSubscribers: 1,
      channelAvatarColor: getAvatarColor(channel),
      channelInitials: getInitials(channel),
      category: input.category as SelectableCategory,
      videoUrl: canonicalUrl,
      thumbnailUrl: thumb,
      artworkTheme: 'custom-fallback',
      duration: seconds > 0 ? formatDuration(seconds) : 'YT',
      durationSeconds: seconds,
      views: 1,
      uploadedAt: 'Just now',
      uploadedTimestamp: Date.now(),
      description: `Connected from YouTube (${canonicalUrl}). Playing in StreamPure with Mini-Player & Background Play support.`,
      likes: 0,
      dislikes: 0,
      isUserAdded: true,
      isLocalFile: false,
      comments: [],
    };
  }

  return {
    id,
    sourceType: input.mode === 'file' ? 'local' : 'stream',
    title: input.title.trim(),
    channelName: channel,
    channelHandle: handle,
    channelSubscribers: 1,
    channelAvatarColor: getAvatarColor(channel),
    channelInitials: getInitials(channel),
    category: input.category as SelectableCategory,
    videoUrl: resolvedUrl,
    thumbnailUrl: input.thumbnailUrl?.trim() || undefined,
    artworkTheme: 'custom-fallback',
    duration: seconds > 0 ? formatDuration(seconds) : 'LIVE',
    durationSeconds: seconds,
    views: 1,
    uploadedAt: 'Just now',
    uploadedTimestamp: Date.now(),
    description:
      input.mode === 'file'
        ? `Added from your local device (${input.file?.name ?? 'local media'}). Plays directly in StreamPure with zero ads or tracking.`
        : `Direct stream added by you (${resolvedUrl}). Playing cleanly in StreamPure Ad-Free Mode.`,
    likes: 0,
    dislikes: 0,
    isUserAdded: true,
    isLocalFile: input.mode === 'file',
    comments: [],
  };
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const VALID_CATEGORIES = new Set<SelectableCategory>([
  'Music',
  'Tech',
  'News',
  'Education',
  'Gaming',
  'Nature',
]);

export function loadPersistedState(storage: StorageLike | null | undefined): PersistedState {
  if (!storage) return { ...DEFAULT_PERSISTED_STATE };
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PERSISTED_STATE };
    const parsed = JSON.parse(raw) as Partial<PersistedState>;

    const watchSignals: WatchSignal[] = Array.isArray(parsed.watchSignals)
      ? parsed.watchSignals
          .filter(
            (s): s is WatchSignal =>
              Boolean(s) &&
              typeof s.videoId === 'string' &&
              typeof s.title === 'string' &&
              typeof s.channelName === 'string' &&
              VALID_CATEGORIES.has(s.category as SelectableCategory),
          )
          .slice(0, 25)
          .map((s) => ({
            videoId: s.videoId,
            title: s.title,
            channelName: s.channelName,
            category: s.category,
            keywords: Array.isArray(s.keywords)
              ? s.keywords.filter((k): k is string => typeof k === 'string').slice(0, 8)
              : extractTopicKeywords(s.title, s.channelName),
            watchedAt: typeof s.watchedAt === 'number' ? s.watchedAt : Date.now(),
          }))
      : [];

    return {
      theme: parsed.theme === 'light' ? 'light' : 'dark',
      historyIds: Array.isArray(parsed.historyIds) ? parsed.historyIds.filter((x) => typeof x === 'string') : [],
      watchSignals,
      likedIds: Array.isArray(parsed.likedIds) ? parsed.likedIds.filter((x) => typeof x === 'string') : [],
      dislikedIds: Array.isArray(parsed.dislikedIds) ? parsed.dislikedIds.filter((x) => typeof x === 'string') : [],
      watchLaterIds: Array.isArray(parsed.watchLaterIds)
        ? parsed.watchLaterIds.filter((x) => typeof x === 'string')
        : [],
      subscribedChannels: Array.isArray(parsed.subscribedChannels)
        ? parsed.subscribedChannels.filter((x) => typeof x === 'string')
        : DEFAULT_PERSISTED_STATE.subscribedChannels,
      userUrlVideos: Array.isArray(parsed.userUrlVideos)
        ? parsed.userUrlVideos.filter((v) => v && typeof v.id === 'string' && typeof v.videoUrl === 'string' && !v.isLocalFile)
        : [],
      userCommentsByVideo:
        parsed.userCommentsByVideo && typeof parsed.userCommentsByVideo === 'object'
          ? parsed.userCommentsByVideo
          : {},
      autoplay: typeof parsed.autoplay === 'boolean' ? parsed.autoplay : true,
      backgroundPlay: typeof parsed.backgroundPlay === 'boolean' ? parsed.backgroundPlay : true,
      preferredQuality: QUALITY_PREFERENCES.includes(
        parsed.preferredQuality as VideoQualityPreference,
      )
        ? (parsed.preferredQuality as VideoQualityPreference)
        : 'auto',
      defaultPlaybackRate: PLAYBACK_RATE_OPTIONS.includes(
        parsed.defaultPlaybackRate as PlaybackRatePreference,
      )
        ? (parsed.defaultPlaybackRate as PlaybackRatePreference)
        : 1,
      autoLandscapeFullscreen:
        typeof parsed.autoLandscapeFullscreen === 'boolean'
          ? parsed.autoLandscapeFullscreen
          : true,
      doubleTapSeekSeconds: DOUBLE_TAP_SEEK_OPTIONS.includes(
        parsed.doubleTapSeekSeconds as DoubleTapSeekSeconds,
      )
        ? (parsed.doubleTapSeekSeconds as DoubleTapSeekSeconds)
        : 10,
      miniPlayerCorner: MINI_PLAYER_CORNERS.includes(
        parsed.miniPlayerCorner as MiniPlayerCorner,
      )
        ? (parsed.miniPlayerCorner as MiniPlayerCorner)
        : 'bottom-right',
      theaterModeDefault:
        typeof parsed.theaterModeDefault === 'boolean' ? parsed.theaterModeDefault : false,
      defaultMp3Bitrate: MP3_BITRATE_OPTIONS.includes(
        parsed.defaultMp3Bitrate as Mp3BitratePreference,
      )
        ? (parsed.defaultMp3Bitrate as Mp3BitratePreference)
        : '192',
      defaultDownloadQuality: DOWNLOAD_QUALITY_OPTIONS.includes(
        parsed.defaultDownloadQuality as DownloadVideoQualityPreference,
      )
        ? (parsed.defaultDownloadQuality as DownloadVideoQualityPreference)
        : '720',
      autoSaveDownloadsToDevice:
        typeof parsed.autoSaveDownloadsToDevice === 'boolean'
          ? parsed.autoSaveDownloadsToDevice
          : true,
      adsEnabled: typeof parsed.adsEnabled === 'boolean' ? parsed.adsEnabled : true,
    };
  } catch {
    return { ...DEFAULT_PERSISTED_STATE };
  }
}

export function resetSettingsPreferences(state: PersistedState): PersistedState {
  return {
    ...state,
    theme: DEFAULT_PERSISTED_STATE.theme,
    autoplay: DEFAULT_PERSISTED_STATE.autoplay,
    backgroundPlay: DEFAULT_PERSISTED_STATE.backgroundPlay,
    preferredQuality: DEFAULT_PERSISTED_STATE.preferredQuality,
    defaultPlaybackRate: DEFAULT_PERSISTED_STATE.defaultPlaybackRate,
    autoLandscapeFullscreen: DEFAULT_PERSISTED_STATE.autoLandscapeFullscreen,
    doubleTapSeekSeconds: DEFAULT_PERSISTED_STATE.doubleTapSeekSeconds,
    miniPlayerCorner: DEFAULT_PERSISTED_STATE.miniPlayerCorner,
    theaterModeDefault: DEFAULT_PERSISTED_STATE.theaterModeDefault,
    defaultMp3Bitrate: DEFAULT_PERSISTED_STATE.defaultMp3Bitrate,
    defaultDownloadQuality: DEFAULT_PERSISTED_STATE.defaultDownloadQuality,
    autoSaveDownloadsToDevice: DEFAULT_PERSISTED_STATE.autoSaveDownloadsToDevice,
    adsEnabled: DEFAULT_PERSISTED_STATE.adsEnabled,
  };
}

export function savePersistedState(
  storage: StorageLike | null | undefined,
  state: PersistedState,
): void {
  if (!storage) return;
  try {
    const sanitised: PersistedState = {
      ...state,
      // Local blob URLs cannot survive page reloads, so only persist URL & YouTube-added videos
      userUrlVideos: state.userUrlVideos.filter((v) => !v.isLocalFile),
    };
    storage.setItem(STORAGE_KEY, JSON.stringify(sanitised));
  } catch {
    // Ignore storage quota errors gracefully
  }
}
