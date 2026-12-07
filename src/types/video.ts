export type VideoCategory =
  | 'All'
  | 'Music'
  | 'Tech'
  | 'News'
  | 'Education'
  | 'Gaming'
  | 'Nature';

export type SelectableCategory = Exclude<VideoCategory, 'All'>;

export type SidebarSection =
  | 'home'
  | 'youtube'
  | 'trending'
  | 'subscriptions'
  | 'history'
  | 'liked'
  | 'watchLater'
  | 'offline';

export type ThemeMode = 'dark' | 'light';

export type VideoSourceType = 'stream' | 'youtube' | 'local';

export type PlayerMode = 'closed' | 'watch' | 'mini';

export type VideoQualityPreference =
  | 'auto'
  | '2160p'
  | '1440p'
  | '1080p'
  | '720p'
  | '480p'
  | '360p';

export type ArtworkTheme =
  | 'tech-gpu'
  | 'news-fiber'
  | 'news-transit'
  | 'music-acoustics'
  | 'edu-physics'
  | 'gaming-rally'
  | 'custom-fallback';

export interface CommentItem {
  id: string;
  author: string;
  avatarInitials: string;
  avatarColor: string;
  text: string;
  createdAt: string;
  likes: number;
}

export interface VideoItem {
  id: string;
  title: string;
  channelName: string;
  channelHandle: string;
  channelSubscribers: number;
  channelAvatarColor: string;
  channelInitials: string;
  category: SelectableCategory;
  videoUrl: string;
  sourceType?: VideoSourceType;
  youtubeId?: string;
  thumbnailUrl?: string;
  artworkTheme?: ArtworkTheme;
  duration: string;
  durationSeconds: number;
  views: number;
  uploadedAt: string;
  uploadedTimestamp: number;
  description: string;
  likes: number;
  dislikes: number;
  isUserAdded?: boolean;
  isLocalFile?: boolean;
  comments: CommentItem[];
}

export type OfflineMediaKind = 'video' | 'audio';

export interface OfflineVideoMeta {
  videoId: string;
  video: VideoItem;
  mediaKind?: OfflineMediaKind;
  sizeBytes: number;
  mimeType: string;
  qualityLabel: string;
  downloadedAt: number;
}

export interface UserVideoInput {
  mode: 'youtube' | 'url' | 'file';
  title: string;
  channelName: string;
  category: SelectableCategory;
  videoUrl: string;
  thumbnailUrl?: string;
  file?: File | null;
  durationSeconds?: number;
}

export type PlaybackRatePreference = 0.5 | 0.75 | 1 | 1.25 | 1.5 | 2;

export type DoubleTapSeekSeconds = 5 | 10 | 15 | 30;

export type MiniPlayerCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export type Mp3BitratePreference = '128' | '160' | '192' | '320';

export type DownloadVideoQualityPreference = 'original' | '360' | '480' | '720' | '1080';

export interface WatchSignal {
  videoId: string;
  title: string;
  channelName: string;
  category: SelectableCategory;
  keywords: string[];
  watchedAt: number;
}

export interface PersistedState {
  theme: ThemeMode;
  historyIds: string[];
  watchSignals: WatchSignal[];
  likedIds: string[];
  dislikedIds: string[];
  watchLaterIds: string[];
  subscribedChannels: string[];
  userUrlVideos: VideoItem[];
  userCommentsByVideo: Record<string, CommentItem[]>;
  autoplay: boolean;
  backgroundPlay: boolean;
  preferredQuality: VideoQualityPreference;
  defaultPlaybackRate: PlaybackRatePreference;
  autoLandscapeFullscreen: boolean;
  doubleTapSeekSeconds: DoubleTapSeekSeconds;
  miniPlayerCorner: MiniPlayerCorner;
  theaterModeDefault: boolean;
  defaultMp3Bitrate: Mp3BitratePreference;
  defaultDownloadQuality: DownloadVideoQualityPreference;
  autoSaveDownloadsToDevice: boolean;
  adsEnabled: boolean;
}
