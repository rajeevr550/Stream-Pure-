import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  Download,
  Film,
  History,
  Loader2,
  RefreshCw,
  SearchX,
  ThumbsUp,
  Users,
  X,
  Youtube,
} from 'lucide-react';
import { AdBanner } from './components/AdBanner';
import { AddVideoModal } from './components/AddVideoModal';
import { CategoryBar } from './components/CategoryBar';
import { DownloadSheet } from './components/DownloadSheet';
import { Header } from './components/Header';
import { MobileBottomNav } from './components/MobileBottomNav';
import { SettingsModal, type SettingsTab } from './components/SettingsModal';
import { Sidebar } from './components/Sidebar';
import { VideoCard } from './components/VideoCard';
import { VideoPlayer } from './components/VideoPlayer';
import {
  UpNextSidebar,
  WatchDetailsPanel,
  WatchHeaderBar,
} from './components/WatchView';
import { PRELOADED_VIDEOS } from './data/preloadedVideos';
import type {
  CommentItem,
  DoubleTapSeekSeconds,
  DownloadVideoQualityPreference,
  MiniPlayerCorner,
  Mp3BitratePreference,
  OfflineVideoMeta,
  PersistedState,
  PlaybackRatePreference,
  PlayerMode,
  SidebarSection,
  ThemeMode,
  VideoCategory,
  VideoItem,
  VideoQualityPreference,
} from './types/video';
import { apiUrl, hasCustomApiBase, isCapacitorNative } from './utils/api';
import { initGlobalBgAudioUnlock } from './utils/bgAudioUnlock';
import { searchYouTubeClient } from './utils/youtubeClientFallback';
import {
  clearAllOfflineVideos,
  deleteOfflineVideoRecord,
  downloadMediaForOffline,
  formatBytes,
  getOfflineVideoRecord,
  listOfflineVideos,
  triggerDeviceFileDownload,
} from './utils/offlineStorage';
import {
  buildPersonalizedYouTubeQuery,
  filterVideos,
  getAvatarColor,
  getDominantInterestLabel,
  getInitials,
  getUpNextVideos,
  loadPersistedState,
  mergeYouTubeSearchResults,
  rankVideosForHomeFeed,
  recordWatchSignal,
  resetSettingsPreferences,
  savePersistedState,
  shouldAutoSearchYouTube,
  type DownloadFormatPreset,
} from './utils/videoLogic';

const SECTION_HEADINGS: Record<SidebarSection, string> = {
  home: 'Recommended',
  youtube: 'YouTube Live Feed',
  trending: 'Trending Now',
  subscriptions: 'Subscriptions',
  history: 'Watch History',
  liked: 'Liked Videos',
  watchLater: 'Watch Later',
  offline: 'Offline Downloads',
};

export default function App() {
  const [persisted, setPersisted] = useState<PersistedState>(() =>
    loadPersistedState(typeof window !== 'undefined' ? window.localStorage : null),
  );
  const [sessionLocalVideos, setSessionLocalVideos] = useState<VideoItem[]>([]);
  const [youtubeVideos, setYoutubeVideos] = useState<VideoItem[]>([]);
  const [personalizedYoutubeVideos, setPersonalizedYoutubeVideos] = useState<VideoItem[]>([]);
  const [youtubeSearchResult, setYoutubeSearchResult] = useState<{
    query: string;
    videos: VideoItem[];
  } | null>(null);
  const [isLoadingYoutube, setIsLoadingYoutube] = useState(false);
  const [youtubeError, setYoutubeError] = useState<string | null>(null);
  const [offlineMetas, setOfflineMetas] = useState<OfflineVideoMeta[]>([]);
  const [downloadProgressById, setDownloadProgressById] = useState<Record<string, number>>({});
  const [activeDownloadLabelById, setActiveDownloadLabelById] = useState<Record<string, string>>({});
  const [downloadNotice, setDownloadNotice] = useState<string | null>(null);
  const [downloadSheetVideo, setDownloadSheetVideo] = useState<VideoItem | null>(null);
  const [sheetStatus, setSheetStatus] = useState<{
    videoId: string;
    message: string;
    tone: 'success' | 'warning';
  } | null>(null);
  const [offlinePlaybackUrl, setOfflinePlaybackUrl] = useState<string | null>(null);

  const [activeSection, setActiveSection] = useState<SidebarSection>('home');
  const [activeCategory, setActiveCategory] = useState<VideoCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedVideoId, setSelectedVideoId] = useState<string | null>(null);
  const [playerMode, setPlayerMode] = useState<PlayerMode>('closed');
  const [isTheaterMode, setIsTheaterMode] = useState<boolean>(
    () => persisted.theaterModeDefault,
  );
  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTab>('general');

  const clientSearchCacheRef = useRef<Map<string, VideoItem[]>>(new Map());
  const searchAbortRef = useRef<AbortController | null>(null);
  const inFlightQueryRef = useRef<string | null>(null);
  const autoSearchTimerRef = useRef<number | null>(null);

  // Load IndexedDB offline library and arm global background-audio gesture unlock on mount
  useEffect(() => {
    void listOfflineVideos().then(setOfflineMetas);
    return initGlobalBgAudioUnlock();
  }, []);

  // Resolve cached IndexedDB Blob URL whenever active video changes (enables true offline playback)
  useEffect(() => {
    let cancelled = false;
    let createdUrl: string | null = null;

    if (!selectedVideoId) {
      setOfflinePlaybackUrl(null);
      return;
    }

    const isSaved = offlineMetas.some((m) => m.videoId === selectedVideoId);
    if (!isSaved) {
      setOfflinePlaybackUrl(null);
      return;
    }

    void getOfflineVideoRecord(selectedVideoId).then((record) => {
      if (cancelled) return;
      if (record?.blob) {
        createdUrl = URL.createObjectURL(record.blob);
        setOfflinePlaybackUrl(createdUrl);
      } else {
        setOfflinePlaybackUrl(null);
      }
    });

    return () => {
      cancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [selectedVideoId, offlineMetas]);

  // Sync Tailwind .dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (persisted.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [persisted.theme]);

  // Collapse sidebar drawer below 1024px and restore full desktop sidebar when resizing >= 1024px
  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth < 1024) {
        setIsSidebarOpen(false);
      } else if (!(selectedVideoId && playerMode === 'watch')) {
        setIsSidebarOpen(true);
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [playerMode, selectedVideoId]);

  // Persist user preferences and URL/YouTube-added videos in localStorage
  useEffect(() => {
    savePersistedState(window.localStorage, persisted);
  }, [persisted]);

  const fetchYouTubeFeed = useCallback(
    async (opts: { q?: string; category?: VideoCategory }) => {
      const trimmedQ = opts.q?.trim() || '';
      const qKey = trimmedQ.toLowerCase();

      if (trimmedQ) {
        const cached = clientSearchCacheRef.current.get(qKey);
        if (cached) {
          setYoutubeError(null);
          setYoutubeSearchResult({ query: qKey, videos: cached });
          setIsLoadingYoutube(false);
          return;
        }
        if (inFlightQueryRef.current === qKey && searchAbortRef.current) {
          return;
        }
        searchAbortRef.current?.abort();
        inFlightQueryRef.current = qKey;
      }

      const controller = trimmedQ ? new AbortController() : null;
      if (controller) {
        searchAbortRef.current = controller;
      }

      setIsLoadingYoutube(true);
      setYoutubeError(null);
      try {
        const params = new URLSearchParams();
        if (trimmedQ) {
          params.set('q', trimmedQ);
        } else if (opts.category) {
          params.set('category', opts.category);
        }

        let incoming: VideoItem[] = [];
        if (isCapacitorNative() && !hasCustomApiBase()) {
          incoming = await searchYouTubeClient(trimmedQ, opts.category);
        } else {
          try {
            const res = await fetch(apiUrl(`/api/youtube/search?${params.toString()}`), {
              signal: controller?.signal,
            });
            if (!res.ok) {
              throw new Error(`Request failed (${res.status})`);
            }
            const data = (await res.json()) as { videos?: VideoItem[] };
            incoming = Array.isArray(data.videos) ? data.videos : [];
          } catch (apiErr) {
            if (apiErr instanceof DOMException && apiErr.name === 'AbortError') {
              throw apiErr;
            }
            if (isCapacitorNative()) {
              incoming = await searchYouTubeClient(trimmedQ, opts.category);
            } else {
              throw apiErr;
            }
          }
        }
        if (trimmedQ) {
          if (clientSearchCacheRef.current.size >= 100) {
            const oldest = clientSearchCacheRef.current.keys().next().value;
            if (oldest !== undefined) clientSearchCacheRef.current.delete(oldest);
          }
          clientSearchCacheRef.current.set(qKey, incoming);
          setYoutubeSearchResult({
            query: qKey,
            videos: incoming,
          });
        }
        if (incoming.length > 0) {
          setYoutubeVideos((prev) => {
            const seen = new Set(incoming.map((v) => v.id));
            return [...incoming, ...prev.filter((v) => !seen.has(v.id))].slice(0, 80);
          });
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        setYoutubeError('Could not load live YouTube results right now. Check connection or retry.');
      } finally {
        if (!controller || searchAbortRef.current === controller) {
          if (trimmedQ && inFlightQueryRef.current === qKey) {
            inFlightQueryRef.current = null;
          }
          setIsLoadingYoutube(false);
        }
      }
    },
    [],
  );

  // Load initial YouTube feed on mount and when switching categories
  useEffect(() => {
    void fetchYouTubeFeed({ category: activeCategory });
  }, [activeCategory, fetchYouTubeFeed]);

  // Fetch live YouTube recommendations matching the user's most recently watched video type
  const personalizedQuery = useMemo(
    () => buildPersonalizedYouTubeQuery(persisted.watchSignals),
    [persisted.watchSignals],
  );
  const latestWatchedCategory = persisted.watchSignals[0]?.category;

  useEffect(() => {
    if (!personalizedQuery) {
      setPersonalizedYoutubeVideos([]);
      return;
    }

    const cacheKey = `rec:${personalizedQuery.toLowerCase()}`;
    const cached = clientSearchCacheRef.current.get(cacheKey);
    if (cached) {
      setPersonalizedYoutubeVideos(cached);
      return;
    }

    const controller = new AbortController();
    const loadPersonalized = async (): Promise<VideoItem[] | null> => {
      if (isCapacitorNative() && !hasCustomApiBase()) {
        return searchYouTubeClient(personalizedQuery);
      }
      try {
        const res = await fetch(
          apiUrl(`/api/youtube/search?q=${encodeURIComponent(personalizedQuery)}`),
          { signal: controller.signal },
        );
        if (!res.ok) return isCapacitorNative() ? searchYouTubeClient(personalizedQuery) : null;
        const data = (await res.json()) as { videos?: VideoItem[] } | null;
        return Array.isArray(data?.videos) ? data.videos : null;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return null;
        return isCapacitorNative() ? searchYouTubeClient(personalizedQuery) : null;
      }
    };

    void loadPersonalized()
      .then((videos) => {
        if (!videos) return;
        const tagged = videos.map((v) =>
          latestWatchedCategory ? { ...v, category: latestWatchedCategory } : v,
        );
        if (clientSearchCacheRef.current.size >= 100) {
          const oldest = clientSearchCacheRef.current.keys().next().value;
          if (oldest !== undefined) clientSearchCacheRef.current.delete(oldest);
        }
        clientSearchCacheRef.current.set(cacheKey, tagged);
        setPersonalizedYoutubeVideos(tagged);
      })
      .catch(() => {
        // Ignore aborted or transient background recommendation fetches
      });

    return () => controller.abort();
  }, [personalizedQuery, latestWatchedCategory]);

  // Live auto-search YouTube after a brief 180ms pause while typing so results appear right away
  useEffect(() => {
    if (autoSearchTimerRef.current !== null) {
      window.clearTimeout(autoSearchTimerRef.current);
      autoSearchTimerRef.current = null;
    }

    if (!shouldAutoSearchYouTube(searchQuery, activeSection)) {
      searchAbortRef.current?.abort();
      inFlightQueryRef.current = null;
      setIsLoadingYoutube(false);
      if (!searchQuery.trim()) {
        setYoutubeSearchResult(null);
      }
      return;
    }

    const trimmed = searchQuery.trim();
    const qKey = trimmed.toLowerCase();
    const cached = clientSearchCacheRef.current.get(qKey);
    if (cached) {
      setYoutubeSearchResult({ query: qKey, videos: cached });
      setIsLoadingYoutube(false);
      return;
    }

    setIsLoadingYoutube(true);
    autoSearchTimerRef.current = window.setTimeout(() => {
      autoSearchTimerRef.current = null;
      void fetchYouTubeFeed({ q: trimmed });
    }, 180);

    return () => {
      if (autoSearchTimerRef.current !== null) {
        window.clearTimeout(autoSearchTimerRef.current);
        autoSearchTimerRef.current = null;
      }
    };
  }, [activeSection, fetchYouTubeFeed, searchQuery]);

  // Deduplicated unified video catalog across local files, user URLs/YouTube, personalized YouTube, live YouTube, preloaded streams, and offline vault
  const allVideos = useMemo<VideoItem[]>(() => {
    const combined = [
      ...sessionLocalVideos,
      ...persisted.userUrlVideos,
      ...personalizedYoutubeVideos,
      ...youtubeVideos,
      ...PRELOADED_VIDEOS,
      ...offlineMetas.map((m) => m.video),
    ];
    const seen = new Set<string>();
    const unique: VideoItem[] = [];
    for (const item of combined) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        unique.push(item);
      }
    }
    return unique;
  }, [
    sessionLocalVideos,
    persisted.userUrlVideos,
    personalizedYoutubeVideos,
    youtubeVideos,
    offlineMetas,
  ]);

  const offlineMetaById = useMemo(
    () => new Map(offlineMetas.map((m) => [m.videoId, m])),
    [offlineMetas],
  );
  const offlineIds = useMemo(() => offlineMetas.map((m) => m.videoId), [offlineMetas]);

  // Support #watch=<id> hash navigation on initial mount
  useEffect(() => {
    const hash = window.location.hash;
    if (hash.startsWith('#watch=')) {
      const targetId = decodeURIComponent(hash.slice('#watch='.length));
      if (allVideos.some((v) => v.id === targetId)) {
        setSelectedVideoId(targetId);
        setPlayerMode('watch');
      }
    }
  }, []);

  const selectedVideo = useMemo(
    () => allVideos.find((v) => v.id === selectedVideoId) ?? null,
    [allVideos, selectedVideoId],
  );

  const filteredVideos = useMemo(() => {
    const baseFiltered = filterVideos({
      videos: allVideos,
      section: activeSection,
      category: activeCategory,
      query: searchQuery,
      historyIds: persisted.historyIds,
      likedIds: persisted.likedIds,
      watchLaterIds: persisted.watchLaterIds,
      offlineIds,
      subscribedChannels: persisted.subscribedChannels,
    });

    const normalizedQuery = searchQuery.trim().toLowerCase();
    if (
      normalizedQuery &&
      youtubeSearchResult &&
      youtubeSearchResult.query === normalizedQuery &&
      (activeSection === 'home' || activeSection === 'youtube')
    ) {
      return mergeYouTubeSearchResults(baseFiltered, youtubeSearchResult.videos);
    }

    if (
      activeSection === 'home' &&
      !normalizedQuery &&
      persisted.watchSignals.length > 0
    ) {
      return rankVideosForHomeFeed({
        videos: baseFiltered,
        watchSignals: persisted.watchSignals,
        likedIds: persisted.likedIds,
        subscribedChannels: persisted.subscribedChannels,
      });
    }

    return baseFiltered;
  }, [
    allVideos,
    activeSection,
    activeCategory,
    searchQuery,
    youtubeSearchResult,
    persisted.historyIds,
    persisted.watchSignals,
    persisted.likedIds,
    persisted.watchLaterIds,
    offlineIds,
    persisted.subscribedChannels,
  ]);

  const dominantInterestLabel = useMemo(
    () => getDominantInterestLabel(persisted.watchSignals),
    [persisted.watchSignals],
  );

  const upNextVideos = useMemo(() => {
    if (!selectedVideo) return [];
    return getUpNextVideos(allVideos, selectedVideo.id, 10);
  }, [allVideos, selectedVideo]);

  const previousVideo = useMemo(() => {
    if (!selectedVideo) return null;
    const prevId = persisted.historyIds.find((id) => id !== selectedVideo.id);
    if (prevId) {
      const found = allVideos.find((v) => v.id === prevId);
      if (found) return found;
    }
    const idx = allVideos.findIndex((v) => v.id === selectedVideo.id);
    return idx > 0 ? allVideos[idx - 1] : null;
  }, [allVideos, persisted.historyIds, selectedVideo]);

  const nextVideo = upNextVideos[0] ?? null;

  const isWatchView = Boolean(selectedVideo) && playerMode === 'watch';

  const handleOpenVideo = (video: VideoItem) => {
    setSelectedVideoId(video.id);
    setPlayerMode('watch');
    setDownloadNotice(null);
    setPersisted((prev) => {
      const nextHistory = [
        video.id,
        ...prev.historyIds.filter((id) => id !== video.id),
      ].slice(0, 50);
      return {
        ...prev,
        historyIds: nextHistory,
        watchSignals: recordWatchSignal(prev.watchSignals, video),
      };
    });
    setIsSidebarOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const dockToMiniIfWatching = () => {
    if (selectedVideoId && playerMode === 'watch') {
      setPlayerMode('mini');
    }
  };

  const handleGoHome = () => {
    dockToMiniIfWatching();
    setActiveSection('home');
    setActiveCategory('All');
    setSearchQuery('');
    if (window.innerWidth >= 1024) {
      setIsSidebarOpen(true);
    }
  };

  const handleSelectSection = (section: SidebarSection) => {
    dockToMiniIfWatching();
    setActiveSection(section);
    if (section === 'youtube' && youtubeVideos.length === 0) {
      void fetchYouTubeFeed({ category: activeCategory });
    }
    if (window.innerWidth >= 1024) {
      setIsSidebarOpen(true);
    }
  };

  const handleSelectCategory = (category: VideoCategory) => {
    dockToMiniIfWatching();
    setActiveCategory(category);
    if (window.innerWidth >= 1024) {
      setIsSidebarOpen(true);
    }
  };

  const handleSearchYouTube = (query: string) => {
    dockToMiniIfWatching();
    if (autoSearchTimerRef.current !== null) {
      window.clearTimeout(autoSearchTimerRef.current);
      autoSearchTimerRef.current = null;
    }
    setSearchQuery(query);
    if (activeSection !== 'home' && activeSection !== 'youtube') {
      setActiveSection('youtube');
    }
    void fetchYouTubeFeed({ q: query });
    if (window.innerWidth >= 1024) {
      setIsSidebarOpen(true);
    }
  };

  const handleToggleTheme = () => {
    setPersisted((prev) => ({
      ...prev,
      theme: prev.theme === 'dark' ? 'light' : 'dark',
    }));
  };

  const handleToggleBackgroundPlay = () => {
    setPersisted((prev) => ({
      ...prev,
      backgroundPlay: !prev.backgroundPlay,
    }));
  };

  const handleChangeQuality = (quality: VideoQualityPreference) => {
    setPersisted((prev) => ({
      ...prev,
      preferredQuality: quality,
    }));
  };

  const handleOpenDownloadSheet = (video: VideoItem) => {
    setSheetStatus((prev) => (prev?.videoId === video.id ? prev : null));
    setDownloadSheetVideo(video);
  };

  const handleDownloadPreset = async (video: VideoItem, preset: DownloadFormatPreset) => {
    if (downloadProgressById[video.id] !== undefined) return;
    setDownloadNotice(null);
    setSheetStatus(null);
    const presetDisplay =
      preset.mediaKind === 'audio' ? `MP3 ${preset.label}` : `Video ${preset.label}`;
    setDownloadProgressById((prev) => ({ ...prev, [video.id]: 1 }));
    setActiveDownloadLabelById((prev) => ({ ...prev, [video.id]: presetDisplay }));

    const result = await downloadMediaForOffline(
      video,
      preset.mediaKind,
      preset.label,
      (percent) => {
        setDownloadProgressById((prev) => ({ ...prev, [video.id]: percent }));
      },
      {
        bitrateKbps: preset.bitrateKbps,
        videoQuality: preset.videoQuality,
        saveToDevice: persisted.autoSaveDownloadsToDevice,
      },
    );

    setDownloadProgressById((prev) => {
      const next = { ...prev };
      delete next[video.id];
      return next;
    });
    setActiveDownloadLabelById((prev) => {
      const next = { ...prev };
      delete next[video.id];
      return next;
    });

    if (result.status === 'saved') {
      if (preset.mediaKind === 'video') {
        setOfflineMetas((prev) => [
          result.meta,
          ...prev.filter((m) => m.videoId !== result.meta.videoId),
        ]);
        const msg = `"${video.title}" (${preset.label} MP4, ${formatBytes(result.meta.sizeBytes)}) downloaded and saved for offline playback.`;
        setDownloadNotice(msg);
        setSheetStatus({ videoId: video.id, message: msg, tone: 'success' });
      } else {
        const msg = `"${video.title}" (${preset.label} MP3, ${formatBytes(result.meta.sizeBytes)}) downloaded to your device.`;
        setDownloadNotice(msg);
        setSheetStatus({ videoId: video.id, message: msg, tone: 'success' });
      }
    } else {
      setSheetStatus({ videoId: video.id, message: result.message, tone: 'warning' });
    }
  };

  const handleExportOfflineFile = async (video: VideoItem) => {
    const record = await getOfflineVideoRecord(video.id);
    if (record?.blob) {
      triggerDeviceFileDownload(record.blob, video.title);
    }
  };

  const handleRemoveOffline = async (videoId: string) => {
    await deleteOfflineVideoRecord(videoId);
    setOfflineMetas((prev) => prev.filter((m) => m.videoId !== videoId));
    if (selectedVideoId === videoId) {
      setOfflinePlaybackUrl(null);
    }
  };

  const handleClearAllOffline = async () => {
    await clearAllOfflineVideos();
    setOfflineMetas([]);
    setOfflinePlaybackUrl(null);
  };

  const handleSetTheme = (theme: ThemeMode) => {
    setPersisted((prev) => ({ ...prev, theme }));
  };

  const handleSetTheaterMode = (next: boolean) => {
    setIsTheaterMode(next);
    setPersisted((prev) => ({ ...prev, theaterModeDefault: next }));
  };

  const handleChangePlaybackRate = (rate: PlaybackRatePreference) => {
    setPersisted((prev) => ({ ...prev, defaultPlaybackRate: rate }));
  };

  const handleChangeDoubleTapSeek = (seconds: DoubleTapSeekSeconds) => {
    setPersisted((prev) => ({ ...prev, doubleTapSeekSeconds: seconds }));
  };

  const handleChangeMiniCorner = (corner: MiniPlayerCorner) => {
    setPersisted((prev) => ({ ...prev, miniPlayerCorner: corner }));
  };

  const handleChangeMp3Bitrate = (bitrate: Mp3BitratePreference) => {
    setPersisted((prev) => ({ ...prev, defaultMp3Bitrate: bitrate }));
  };

  const handleChangeDownloadQuality = (quality: DownloadVideoQualityPreference) => {
    setPersisted((prev) => ({ ...prev, defaultDownloadQuality: quality }));
  };

  const handleResetSettingsDefaults = () => {
    setPersisted((prev) => resetSettingsPreferences(prev));
    setIsTheaterMode(false);
  };

  const handleToggleSubscribe = (channelName: string) => {
    setPersisted((prev) => {
      const exists = prev.subscribedChannels.includes(channelName);
      return {
        ...prev,
        subscribedChannels: exists
          ? prev.subscribedChannels.filter((c) => c !== channelName)
          : [...prev.subscribedChannels, channelName],
      };
    });
  };

  const handleToggleLike = (videoId: string) => {
    setPersisted((prev) => {
      const isLiked = prev.likedIds.includes(videoId);
      return {
        ...prev,
        likedIds: isLiked
          ? prev.likedIds.filter((id) => id !== videoId)
          : [...prev.likedIds, videoId],
        dislikedIds: prev.dislikedIds.filter((id) => id !== videoId),
      };
    });
  };

  const handleToggleDislike = (videoId: string) => {
    setPersisted((prev) => {
      const isDisliked = prev.dislikedIds.includes(videoId);
      return {
        ...prev,
        dislikedIds: isDisliked
          ? prev.dislikedIds.filter((id) => id !== videoId)
          : [...prev.dislikedIds, videoId],
        likedIds: prev.likedIds.filter((id) => id !== videoId),
      };
    });
  };

  const handleToggleWatchLater = (videoId: string) => {
    setPersisted((prev) => {
      const exists = prev.watchLaterIds.includes(videoId);
      return {
        ...prev,
        watchLaterIds: exists
          ? prev.watchLaterIds.filter((id) => id !== videoId)
          : [videoId, ...prev.watchLaterIds],
      };
    });
  };

  const handleToggleAutoplay = () => {
    setPersisted((prev) => ({ ...prev, autoplay: !prev.autoplay }));
  };

  const handleAddComment = (videoId: string, author: string, text: string) => {
    const newComment: CommentItem = {
      id: `uc-${Date.now()}`,
      author,
      avatarInitials: getInitials(author),
      avatarColor: getAvatarColor(author),
      text,
      createdAt: 'Just now',
      likes: 0,
    };

    setPersisted((prev) => {
      const existing = prev.userCommentsByVideo[videoId] ?? [];
      return {
        ...prev,
        userCommentsByVideo: {
          ...prev.userCommentsByVideo,
          [videoId]: [newComment, ...existing],
        },
      };
    });
  };

  const handleAddVideo = (video: VideoItem) => {
    if (video.isLocalFile) {
      setSessionLocalVideos((prev) => [video, ...prev]);
    } else {
      setPersisted((prev) => ({
        ...prev,
        userUrlVideos: [video, ...prev.userUrlVideos.filter((v) => v.id !== video.id)],
      }));
    }
    handleOpenVideo(video);
  };

  const handleVideoEnded = () => {
    if (persisted.autoplay && nextVideo) {
      setSelectedVideoId(nextVideo.id);
      setPersisted((prev) => ({
        ...prev,
        historyIds: [
          nextVideo.id,
          ...prev.historyIds.filter((id) => id !== nextVideo.id),
        ].slice(0, 50),
        watchSignals: recordWatchSignal(prev.watchSignals, nextVideo),
      }));
    }
  };

  const getEmptyStateContent = () => {
    if (searchQuery.trim()) {
      return {
        icon: SearchX,
        title: `No videos match "${searchQuery.trim()}"`,
        description:
          'Press Enter to search live YouTube videos, or clear your search and category filters.',
        actionLabel: 'Search YouTube Live',
        onAction: () => handleSearchYouTube(searchQuery.trim()),
      };
    }

    switch (activeSection) {
      case 'youtube':
        return {
          icon: Youtube,
          title: 'YouTube Live Feed is empty',
          description:
            'Fetch trending YouTube videos for this category or add any YouTube URL via + Add Video.',
          actionLabel: 'Load YouTube Videos',
          onAction: () => void fetchYouTubeFeed({ category: activeCategory }),
        };
      case 'history':
        return {
          icon: History,
          title: 'Your watch history is empty',
          description: 'Videos you watch in StreamPure appear here automatically.',
          actionLabel: 'Browse Home Feed',
          onAction: () => setActiveSection('home'),
        };
      case 'liked':
        return {
          icon: ThumbsUp,
          title: 'No liked videos yet',
          description: 'Tap Like on any video you enjoy to keep it in this collection.',
          actionLabel: 'Discover Videos',
          onAction: () => setActiveSection('home'),
        };
      case 'watchLater':
        return {
          icon: Clock,
          title: 'Nothing saved for later',
          description: 'Save videos from the grid or watch page to queue them here.',
          actionLabel: 'Explore Feed',
          onAction: () => setActiveSection('home'),
        };
      case 'subscriptions':
        return {
          icon: Users,
          title: 'No channels subscribed',
          description: 'Subscribe to channels on any watch page to see their videos here.',
          actionLabel: 'Browse Channels',
          onAction: () => setActiveSection('home'),
        };
      case 'offline':
        return {
          icon: Download,
          title: 'No offline videos saved yet',
          description:
            'Click Download on any playable video or direct stream to watch it offline anytime.',
          actionLabel: 'Browse Videos',
          onAction: () => setActiveSection('home'),
        };
      default:
        return {
          icon: Film,
          title: 'No videos in this category',
          description:
            'Switch back to All categories or add your own YouTube, MP4, or local video.',
          actionLabel: 'Show All Videos',
          onAction: () => setActiveCategory('All'),
        };
    }
  };

  const activeVideoComments = selectedVideo
    ? [
        ...(persisted.userCommentsByVideo[selectedVideo.id] ?? []),
        ...selectedVideo.comments,
      ]
    : [];

  const youtubeCount = allVideos.filter(
    (v) => v.sourceType === 'youtube' || Boolean(v.youtubeId),
  ).length;

  return (
    <div className="min-h-screen bg-white text-[#0f0f0f] transition-colors duration-150 dark:bg-[#0f0f0f] dark:text-[#f1f1f1]">
      <Header
        theme={persisted.theme}
        onToggleTheme={handleToggleTheme}
        onToggleSidebar={() => setIsSidebarOpen((prev) => !prev)}
        onGoHome={handleGoHome}
        searchQuery={searchQuery}
        onSearchChange={(q) => {
          setSearchQuery(q);
          dockToMiniIfWatching();
        }}
        onSearchYouTube={handleSearchYouTube}
        onSelectVideo={handleOpenVideo}
        onOpenAddModal={() => setIsAddModalOpen(true)}
        onOpenSettings={() => {
          setSettingsInitialTab('general');
          setIsSettingsOpen(true);
        }}
        videos={allVideos}
      />

      <div className="flex min-h-[calc(100vh-4rem)]">
        <Sidebar
          isOpen={isSidebarOpen}
          isWatchView={isWatchView}
          activeSection={activeSection}
          activeCategory={activeCategory}
          onSelectSection={handleSelectSection}
          onSelectCategory={handleSelectCategory}
          onOpenSettings={() => {
            setSettingsInitialTab('general');
            setIsSettingsOpen(true);
          }}
          onCloseMobile={() => {
            if (isWatchView || window.innerWidth < 1024) {
              setIsSidebarOpen(false);
            }
          }}
          counts={{
            youtube: youtubeCount,
            subscriptions: persisted.subscribedChannels.length,
            history: persisted.historyIds.length,
            liked: persisted.likedIds.length,
            watchLater: persisted.watchLaterIds.length,
            offline: offlineMetas.length,
          }}
        />

        <main
          className={`min-w-0 flex-1 ${
            playerMode === 'mini' && selectedVideo
              ? 'pb-36'
              : !isWatchView
                ? 'pb-16 md:pb-6'
                : ''
          }`}
        >
          {/* Feed View (when Watch View is not full-page) */}
          {!isWatchView && (
            <div className="mx-auto w-full max-w-[1800px] px-3 py-3 sm:px-6 sm:py-5">
              {/* Horizontal Category Filter Strip */}
              <CategoryBar
                activeCategory={activeCategory}
                onSelectCategory={setActiveCategory}
              />

              {/* Section Header */}
              <div className="mt-5 mb-4 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                  <h1 className="font-display text-xl font-bold tracking-tight text-[#0f0f0f] dark:text-white">
                    {SECTION_HEADINGS[activeSection]}
                  </h1>
                  {activeCategory !== 'All' && (
                    <span className="text-sm font-medium text-neutral-500 dark:text-neutral-400">
                      · {activeCategory}
                    </span>
                  )}
                  {activeSection === 'home' &&
                    activeCategory === 'All' &&
                    !searchQuery.trim() &&
                    dominantInterestLabel && (
                      <span
                        data-testid="personalized-feed-label"
                        className="text-xs font-medium text-neutral-500 dark:text-neutral-400 sm:text-sm"
                      >
                        · Based on your {dominantInterestLabel} watches
                      </span>
                    )}
                  {activeSection === 'offline' && offlineMetas.length > 0 && (
                    <span className="font-mono text-xs font-medium text-emerald-600 dark:text-emerald-400">
                      · {formatBytes(offlineMetas.reduce((acc, m) => acc + m.sizeBytes, 0))} cached
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  {activeSection === 'youtube' && (
                    <button
                      type="button"
                      onClick={() =>
                        void fetchYouTubeFeed({
                          q: searchQuery.trim() || undefined,
                          category: activeCategory,
                        })
                      }
                      disabled={isLoadingYoutube}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-neutral-100 px-3 py-1.5 text-xs font-semibold text-neutral-700 transition-colors hover:bg-neutral-200 disabled:opacity-50 dark:border-[#303030] dark:bg-[#222222] dark:text-neutral-200 dark:hover:bg-[#2d2d2d]"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${isLoadingYoutube ? 'animate-spin' : ''}`}
                      />
                      <span>Refresh Feed</span>
                    </button>
                  )}

                  {activeSection === 'history' && persisted.historyIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setPersisted((prev) => ({
                          ...prev,
                          historyIds: [],
                          watchSignals: [],
                        }));
                        setPersonalizedYoutubeVideos([]);
                      }}
                      className="text-xs font-semibold text-neutral-600 hover:text-red-600 dark:text-neutral-400 dark:hover:text-red-400"
                    >
                      Clear Watch History
                    </button>
                  )}
                  {isLoadingYoutube && shouldAutoSearchYouTube(searchQuery, activeSection) && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-500 dark:text-neutral-400">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-red-500" />
                      <span>Searching...</span>
                    </span>
                  )}
                </div>
              </div>

              {youtubeError && activeSection === 'youtube' && (
                <div
                  role="alert"
                  className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300"
                >
                  <span>{youtubeError}</span>
                  <button
                    type="button"
                    onClick={() =>
                      void fetchYouTubeFeed({
                        q: searchQuery.trim() || undefined,
                        category: activeCategory,
                      })
                    }
                    className="rounded-lg bg-red-600 px-3 py-1 text-xs font-semibold text-white hover:bg-red-700"
                  >
                    Retry
                  </button>
                </div>
              )}

              {downloadNotice && (
                <div
                  role="status"
                  className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 sm:text-sm"
                >
                  <span>{downloadNotice}</span>
                  <button
                    type="button"
                    onClick={() => setDownloadNotice(null)}
                    aria-label="Dismiss download notice"
                    className="rounded-full p-1 hover:bg-emerald-500/20"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {persisted.adsEnabled && <AdBanner placement="feed" />}

              {/* Loading Skeleton on initial YouTube feed OR while live search is running with no cached cards yet */}
              {isLoadingYoutube &&
              (activeSection === 'youtube' || shouldAutoSearchYouTube(searchQuery, activeSection)) &&
              filteredVideos.length === 0 ? (
                <div className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 sm:gap-y-8 lg:grid-cols-3 xl:grid-cols-4">
                  {Array.from({ length: 8 }).map((_, idx) => (
                    <div key={idx} className="animate-pulse space-y-3">
                      <div className="aspect-video w-full rounded-xl bg-neutral-200 dark:bg-[#222222]" />
                      <div className="flex gap-3">
                        <div className="h-9 w-9 shrink-0 rounded-full bg-neutral-200 dark:bg-[#222222]" />
                        <div className="flex-1 space-y-2">
                          <div className="h-4 w-5/6 rounded bg-neutral-200 dark:bg-[#222222]" />
                          <div className="h-3 w-1/2 rounded bg-neutral-200 dark:bg-[#222222]" />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : filteredVideos.length > 0 ? (
                <div
                  data-testid="video-grid"
                  className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 sm:gap-y-8 lg:grid-cols-3 xl:grid-cols-4"
                >
                  {filteredVideos.map((video) => (
                    <VideoCard
                      key={video.id}
                      video={video}
                      isInWatchLater={persisted.watchLaterIds.includes(video.id)}
                      isOfflineSaved={offlineMetaById.has(video.id)}
                      downloadProgress={downloadProgressById[video.id] ?? null}
                      onSelect={handleOpenVideo}
                      onToggleWatchLater={handleToggleWatchLater}
                      onOpenDownloadSheet={handleOpenDownloadSheet}
                    />
                  ))}
                </div>
              ) : (
                (() => {
                  const empty = getEmptyStateContent();
                  const EmptyIcon = empty.icon;
                  return (
                    <div className="flex flex-col items-center justify-center rounded-2xl border border-neutral-200 bg-neutral-50 px-6 py-16 text-center dark:border-[#272727] dark:bg-[#161616]">
                      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-neutral-200 text-neutral-700 dark:bg-[#272727] dark:text-neutral-200">
                        <EmptyIcon className="h-6 w-6" />
                      </div>
                      <h2 className="font-display text-lg font-bold text-[#0f0f0f] dark:text-white">
                        {empty.title}
                      </h2>
                      <p className="mt-1.5 max-w-md text-sm text-neutral-600 dark:text-neutral-400">
                        {empty.description}
                      </p>
                      <button
                        type="button"
                        onClick={empty.onAction}
                        className="mt-5 rounded-full bg-red-600 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-red-500"
                      >
                        {empty.actionLabel}
                      </button>
                    </div>
                  );
                })()
              )}
            </div>
          )}

          {/* Persistent VideoPlayer + Watch View Shell
              Keeping VideoPlayer mounted at this exact position ensures ZERO reload/rebuffer
              when transitioning between Watch View, Theater Mode, Mini-Player, and Audio Bar. */}
          {selectedVideo && playerMode !== 'closed' && (
            <div
              className={
                isWatchView
                  ? 'mx-auto w-full max-w-[1600px] px-0 py-2 sm:px-6 sm:py-5'
                  : 'contents'
              }
            >
              {isWatchView && (
                <div className="px-3 sm:px-0">
                  <WatchHeaderBar
                    backgroundPlay={persisted.backgroundPlay}
                    onBackToFeedMini={() => {
                      setPlayerMode('mini');
                      if (window.innerWidth >= 1024) {
                        setIsSidebarOpen(true);
                      }
                    }}
                    onToggleBackgroundPlay={handleToggleBackgroundPlay}
                  />
                </div>
              )}

              <div
                className={
                  isWatchView ? 'grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-12' : 'contents'
                }
              >
                <div
                  className={
                    isWatchView
                      ? isTheaterMode
                        ? 'lg:col-span-12'
                        : 'lg:col-span-8 lg:col-start-1 lg:row-start-1'
                      : 'contents'
                  }
                >
                  <VideoPlayer
                    video={selectedVideo}
                    playerMode={playerMode === 'mini' ? 'mini' : 'watch'}
                    isTheaterMode={isTheaterMode}
                    backgroundPlay={persisted.backgroundPlay}
                    preferredQuality={persisted.preferredQuality}
                    defaultPlaybackRate={persisted.defaultPlaybackRate}
                    autoLandscapeFullscreen={persisted.autoLandscapeFullscreen}
                    doubleTapSeekSeconds={persisted.doubleTapSeekSeconds}
                    defaultMiniCorner={persisted.miniPlayerCorner}
                    playbackSrcOverride={offlinePlaybackUrl}
                    isOfflineCached={offlineMetaById.has(selectedVideo.id)}
                    miniBottomClass={!isWatchView ? 'bottom-13 md:bottom-4' : 'bottom-3 sm:bottom-4'}
                    hasPrev={Boolean(previousVideo)}
                    hasNext={Boolean(nextVideo)}
                    onToggleTheaterMode={() => handleSetTheaterMode(!isTheaterMode)}
                    onToggleBackgroundPlay={handleToggleBackgroundPlay}
                    onChangeQuality={handleChangeQuality}
                    onChangePlaybackRate={handleChangePlaybackRate}
                    onChangeMiniCorner={handleChangeMiniCorner}
                    onMinimizeToMini={() => {
                      setPlayerMode('mini');
                      if (window.innerWidth >= 1024) {
                        setIsSidebarOpen(true);
                      }
                    }}
                    onExpandToWatch={() => {
                      setPlayerMode('watch');
                      setIsSidebarOpen(false);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    onClosePlayer={() => {
                      setSelectedVideoId(null);
                      setPlayerMode('closed');
                      if (window.innerWidth >= 1024) {
                        setIsSidebarOpen(true);
                      }
                    }}
                    onPrevVideo={() => {
                      if (previousVideo) {
                        setSelectedVideoId(previousVideo.id);
                      }
                    }}
                    onNextVideo={() => {
                      if (nextVideo) {
                        handleOpenVideo(nextVideo);
                      }
                    }}
                    onEnded={handleVideoEnded}
                    onOpenSettings={() => {
                      setSettingsInitialTab('playback');
                      setIsSettingsOpen(true);
                    }}
                  />
                </div>

                {isWatchView && (
                  <>
                    <div
                      className={
                        isTheaterMode
                          ? 'px-3 sm:px-0 lg:col-span-8 lg:col-start-1 lg:row-start-2'
                          : 'px-3 sm:px-0 lg:col-span-8 lg:col-start-1 lg:row-start-2'
                      }
                    >
                      <WatchDetailsPanel
                        video={selectedVideo}
                        isSubscribed={persisted.subscribedChannels.includes(
                          selectedVideo.channelName,
                        )}
                        isLiked={persisted.likedIds.includes(selectedVideo.id)}
                        isDisliked={persisted.dislikedIds.includes(selectedVideo.id)}
                        isInWatchLater={persisted.watchLaterIds.includes(selectedVideo.id)}
                        isOfflineSaved={offlineMetaById.has(selectedVideo.id)}
                        offlineSizeBytes={offlineMetaById.get(selectedVideo.id)?.sizeBytes}
                        downloadProgress={downloadProgressById[selectedVideo.id] ?? null}
                        downloadNotice={downloadNotice}
                        adsEnabled={persisted.adsEnabled}
                        comments={activeVideoComments}
                        onToggleSubscribe={handleToggleSubscribe}
                        onToggleLike={handleToggleLike}
                        onToggleDislike={handleToggleDislike}
                        onToggleWatchLater={handleToggleWatchLater}
                        onOpenDownloadSheet={handleOpenDownloadSheet}
                        onExportOfflineFile={(target) => void handleExportOfflineFile(target)}
                        onRemoveOffline={(id) => void handleRemoveOffline(id)}
                        onDismissDownloadNotice={() => setDownloadNotice(null)}
                        onAddComment={handleAddComment}
                      />
                    </div>

                    <div
                      className={
                        isTheaterMode
                          ? 'px-3 sm:px-0 lg:col-span-4 lg:col-start-9 lg:row-start-2'
                          : 'px-3 sm:px-0 lg:col-span-4 lg:col-start-9 lg:row-start-1 lg:row-span-2'
                      }
                    >
                      <UpNextSidebar
                        upNextVideos={upNextVideos}
                        autoplay={persisted.autoplay}
                        onToggleAutoplay={handleToggleAutoplay}
                        onSelectVideo={handleOpenVideo}
                      />
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      {!isWatchView && (
        <MobileBottomNav
          activeSection={activeSection}
          onSelectSection={handleSelectSection}
          onOpenAddModal={() => setIsAddModalOpen(true)}
          offlineCount={offlineMetas.length}
        />
      )}

      <AddVideoModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onAddVideo={handleAddVideo}
      />

      <DownloadSheet
        video={downloadSheetVideo}
        isOfflineSaved={
          downloadSheetVideo ? offlineMetaById.has(downloadSheetVideo.id) : false
        }
        offlineSizeBytes={
          downloadSheetVideo
            ? offlineMetaById.get(downloadSheetVideo.id)?.sizeBytes
            : undefined
        }
        downloadProgress={
          downloadSheetVideo ? (downloadProgressById[downloadSheetVideo.id] ?? null) : null
        }
        activePresetLabel={
          downloadSheetVideo ? (activeDownloadLabelById[downloadSheetVideo.id] ?? null) : null
        }
        statusMessage={
          downloadSheetVideo && sheetStatus?.videoId === downloadSheetVideo.id
            ? sheetStatus.message
            : null
        }
        statusTone={
          downloadSheetVideo && sheetStatus?.videoId === downloadSheetVideo.id
            ? sheetStatus.tone
            : 'success'
        }
        defaultMp3Bitrate={persisted.defaultMp3Bitrate}
        defaultVideoQuality={persisted.defaultDownloadQuality}
        onSelectPreset={(target, preset) => void handleDownloadPreset(target, preset)}
        onOpenAddModal={() => {
          setDownloadSheetVideo(null);
          setIsAddModalOpen(true);
        }}
        onClose={() => setDownloadSheetVideo(null)}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        initialTab={settingsInitialTab}
        onClose={() => setIsSettingsOpen(false)}
        settings={persisted}
        isTheaterMode={isTheaterMode}
        offlineCount={offlineMetas.length}
        offlineTotalBytes={offlineMetas.reduce((acc, m) => acc + m.sizeBytes, 0)}
        onChangeTheme={handleSetTheme}
        onToggleTheaterMode={handleSetTheaterMode}
        onToggleAdsEnabled={(next) => setPersisted((prev) => ({ ...prev, adsEnabled: next }))}
        onChangeQuality={handleChangeQuality}
        onChangePlaybackRate={handleChangePlaybackRate}
        onToggleBackgroundPlay={(next) =>
          setPersisted((prev) => ({ ...prev, backgroundPlay: next }))
        }
        onToggleAutoplay={(next) => setPersisted((prev) => ({ ...prev, autoplay: next }))}
        onToggleAutoLandscape={(next) =>
          setPersisted((prev) => ({ ...prev, autoLandscapeFullscreen: next }))
        }
        onChangeDoubleTapSeek={handleChangeDoubleTapSeek}
        onChangeMiniCorner={handleChangeMiniCorner}
        onChangeMp3Bitrate={handleChangeMp3Bitrate}
        onChangeDownloadQuality={handleChangeDownloadQuality}
        onToggleAutoSaveDevice={(next) =>
          setPersisted((prev) => ({ ...prev, autoSaveDownloadsToDevice: next }))
        }
        onClearHistory={() => {
          setPersisted((prev) => ({ ...prev, historyIds: [], watchSignals: [] }));
          setPersonalizedYoutubeVideos([]);
        }}
        onClearWatchLater={() => setPersisted((prev) => ({ ...prev, watchLaterIds: [] }))}
        onClearLiked={() => setPersisted((prev) => ({ ...prev, likedIds: [] }))}
        onClearOffline={handleClearAllOffline}
        onResetDefaults={handleResetSettingsDefaults}
      />
    </div>
  );
}
