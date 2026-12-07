import test from 'node:test';
import assert from 'node:assert/strict';
import { PRELOADED_VIDEOS } from '../data/preloadedVideos';
import {
  buildDownloadFormatPresets,
  buildPersonalizedYouTubeQuery,
  buildUserVideoItem,
  DEFAULT_PERSISTED_STATE,
  extractTopicKeywords,
  extractYouTubeId,
  filterVideos,
  formatCompactCount,
  formatDuration,
  formatQualityLabel,
  getDominantInterestLabel,
  getSearchSuggestions,
  getUpNextVideos,
  loadPersistedState,
  mapPreferenceToYouTubeQuality,
  mapYouTubeQualityToPreference,
  mergeYouTubeSearchResults,
  rankVideosForHomeFeed,
  recordWatchSignal,
  resetSettingsPreferences,
  resolveMiniPlayerCorner,
  savePersistedState,
  shouldAutoSearchYouTube,
  shouldUseLandscapeRotationFallback,
  STORAGE_KEY,
  validateVideoInput,
} from './videoLogic';

test('extractYouTubeId parses watch, short, embed, youtu.be, and bare IDs', () => {
  assert.equal(
    extractYouTubeId('https://www.youtube.com/watch?v=aqz-KE-bpKQ'),
    'aqz-KE-bpKQ',
  );
  assert.equal(extractYouTubeId('https://youtu.be/WhWc3b3KhnY?t=12'), 'WhWc3b3KhnY');
  assert.equal(
    extractYouTubeId('https://www.youtube.com/shorts/UXqq0ZvbOnk'),
    'UXqq0ZvbOnk',
  );
  assert.equal(
    extractYouTubeId('https://www.youtube-nocookie.com/embed/_cMxraX_5RE'),
    '_cMxraX_5RE',
  );
  assert.equal(extractYouTubeId('u9lj-c29dxI'), 'u9lj-c29dxI');
  assert.equal(extractYouTubeId('https://example.com/video.mp4'), null);
  assert.equal(extractYouTubeId('invalid'), null);
});

test('filterVideos filters by category, section, youtube source, and search query', () => {
  const techVideos = filterVideos({
    videos: PRELOADED_VIDEOS,
    section: 'home',
    category: 'Tech',
    query: '',
    historyIds: [],
    likedIds: [],
    watchLaterIds: [],
    subscribedChannels: [],
  });
  assert.equal(techVideos.length, 2);
  assert.ok(techVideos.every((v) => v.category === 'Tech'));

  const ytItem = buildUserVideoItem(
    {
      mode: 'youtube',
      title: 'Spring Open Movie',
      channelName: 'Blender Studio',
      category: 'Nature',
      videoUrl: 'https://www.youtube.com/watch?v=WhWc3b3KhnY',
    },
    'https://www.youtube.com/watch?v=WhWc3b3KhnY',
  );
  const ytOnly = filterVideos({
    videos: [ytItem, ...PRELOADED_VIDEOS],
    section: 'youtube',
    category: 'All',
    query: '',
    historyIds: [],
    likedIds: [],
    watchLaterIds: [],
    subscribedChannels: [],
  });
  assert.equal(ytOnly.length, 1);
  assert.equal(ytOnly[0].youtubeId, 'WhWc3b3KhnY');
});

test('filterVideos preserves watch history order and trending sort', () => {
  const history = filterVideos({
    videos: PRELOADED_VIDEOS,
    section: 'history',
    category: 'All',
    query: '',
    historyIds: ['sp-tears-of-steel', 'sp-big-buck-bunny'],
    likedIds: [],
    watchLaterIds: [],
    subscribedChannels: [],
  });
  assert.deepEqual(
    history.map((v) => v.id),
    ['sp-tears-of-steel', 'sp-big-buck-bunny'],
  );

  const trending = filterVideos({
    videos: PRELOADED_VIDEOS,
    section: 'trending',
    category: 'All',
    query: '',
    historyIds: [],
    likedIds: [],
    watchLaterIds: [],
    subscribedChannels: [],
  });
  assert.ok(trending[0].views >= trending[1].views);
  assert.ok(trending[1].views >= trending[2].views);
});

test('getSearchSuggestions ranks prefix matches and respects limit', () => {
  const suggestions = getSearchSuggestions(PRELOADED_VIDEOS, 'sin', 4);
  assert.ok(suggestions.length >= 1 && suggestions.length <= 4);
  assert.equal(suggestions[0].id, 'sp-sintel');

  assert.equal(getSearchSuggestions(PRELOADED_VIDEOS, '   ', 4).length, 0);
});

test('getUpNextVideos excludes current video and prioritizes same category', () => {
  const upNext = getUpNextVideos(PRELOADED_VIDEOS, 'sp-big-buck-bunny', 5);
  assert.equal(upNext.length, 5);
  assert.ok(upNext.every((v) => v.id !== 'sp-big-buck-bunny'));
  assert.equal(upNext[0].category, 'Nature');
});

test('formatDuration and formatCompactCount format values accurately', () => {
  assert.equal(formatDuration(0), '0:00');
  assert.equal(formatDuration(75), '1:15');
  assert.equal(formatDuration(3661), '1:01:01');
  assert.equal(formatCompactCount(950), '950');
  assert.equal(formatCompactCount(15400), '15K');
  assert.equal(formatCompactCount(2400000), '2.4M');
});

test('validateVideoInput enforces required fields and validates YouTube and stream URLs', () => {
  const missing = validateVideoInput({
    mode: 'url',
    title: '',
    channelName: '',
    category: 'Tech',
    videoUrl: '',
  });
  assert.equal(missing.valid, false);
  assert.ok(missing.errors.title);
  assert.ok(missing.errors.channelName);
  assert.ok(missing.errors.videoUrl);

  const badYt = validateVideoInput({
    mode: 'youtube',
    title: 'Sample',
    channelName: 'Creator',
    category: 'Tech',
    videoUrl: 'https://example.com/not-youtube.mp4',
  });
  assert.equal(badYt.valid, false);
  assert.ok(badYt.errors.videoUrl);

  const goodYt = validateVideoInput({
    mode: 'youtube',
    title: 'Sample YT',
    channelName: 'Creator',
    category: 'Tech',
    videoUrl: 'https://youtu.be/WhWc3b3KhnY',
  });
  assert.equal(goodYt.valid, true);
});

test('loadPersistedState and savePersistedState round-trip backgroundPlay and YouTube videos', () => {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };

  const ytVideo = buildUserVideoItem(
    {
      mode: 'youtube',
      title: 'YT Clip',
      channelName: 'YT Channel',
      category: 'Music',
      videoUrl: 'https://youtu.be/WhWc3b3KhnY',
    },
    'https://www.youtube.com/watch?v=WhWc3b3KhnY',
  );
  const localVideo = buildUserVideoItem(
    {
      mode: 'file',
      title: 'Local Clip',
      channelName: 'Local Channel',
      category: 'Tech',
      videoUrl: '',
    },
    'blob:http://localhost:3000/abc',
    'local-1',
  );

  savePersistedState(mockStorage, {
    ...DEFAULT_PERSISTED_STATE,
    theme: 'light',
    backgroundPlay: false,
    preferredQuality: '720p',
    likedIds: ['sp-big-buck-bunny'],
    userUrlVideos: [ytVideo, localVideo],
  });

  const restored = loadPersistedState(mockStorage);
  assert.equal(restored.theme, 'light');
  assert.equal(restored.backgroundPlay, false);
  assert.equal(restored.preferredQuality, '720p');
  assert.deepEqual(restored.likedIds, ['sp-big-buck-bunny']);
  assert.equal(restored.userUrlVideos.length, 1);
  assert.equal(restored.userUrlVideos[0].youtubeId, 'WhWc3b3KhnY');
});

test('filterVideos supports offline section and quality mapping helpers', () => {
  const offline = filterVideos({
    videos: PRELOADED_VIDEOS,
    section: 'offline',
    category: 'All',
    query: '',
    historyIds: [],
    likedIds: [],
    watchLaterIds: [],
    offlineIds: ['sp-sintel', 'sp-big-buck-bunny'],
    subscribedChannels: [],
  });
  assert.deepEqual(
    offline.map((v) => v.id),
    ['sp-sintel', 'sp-big-buck-bunny'],
  );

  assert.equal(mapYouTubeQualityToPreference('hd1080'), '1080p');
  assert.equal(mapYouTubeQualityToPreference('hd720'), '720p');
  assert.equal(mapPreferenceToYouTubeQuality('1080p'), 'hd1080');
  assert.equal(mapPreferenceToYouTubeQuality('auto'), 'default');
  assert.equal(formatQualityLabel('2160p'), '4K');
  assert.equal(formatQualityLabel('auto'), 'Auto');
});

test('shouldUseLandscapeRotationFallback detects portrait fullscreen needing auto-landscape', () => {
  assert.equal(
    shouldUseLandscapeRotationFallback({
      isFullscreen: true,
      viewportWidth: 390,
      viewportHeight: 844,
    }),
    true,
  );
  assert.equal(
    shouldUseLandscapeRotationFallback({
      isFullscreen: true,
      viewportWidth: 844,
      viewportHeight: 390,
    }),
    false,
  );
  assert.equal(
    shouldUseLandscapeRotationFallback({
      isFullscreen: false,
      viewportWidth: 390,
      viewportHeight: 844,
    }),
    false,
  );
  assert.equal(
    shouldUseLandscapeRotationFallback({
      isFullscreen: true,
      viewportWidth: 390,
      viewportHeight: 844,
      manualOverride: true,
    }),
    false,
  );
});

test('shouldAutoSearchYouTube and mergeYouTubeSearchResults enforce query thresholds and dedup', () => {
  assert.equal(shouldAutoSearchYouTube('a', 'home'), false);
  assert.equal(shouldAutoSearchYouTube('hi', 'home'), true);
  assert.equal(shouldAutoSearchYouTube('hindi', 'youtube'), true);
  assert.equal(shouldAutoSearchYouTube('hindi', 'liked'), false);

  const first = PRELOADED_VIDEOS[0];
  const second = PRELOADED_VIDEOS[1];
  const merged = mergeYouTubeSearchResults([first], [first, second]);
  assert.deepEqual(
    merged.map((v) => v.id),
    [first.id, second.id],
  );
});

test('resolveMiniPlayerCorner snaps accurately to all 4 screen corners', () => {
  assert.equal(
    resolveMiniPlayerCorner({ centerX: 90, centerY: 160, viewportWidth: 390, viewportHeight: 844 }),
    'top-left',
  );
  assert.equal(
    resolveMiniPlayerCorner({ centerX: 300, centerY: 160, viewportWidth: 390, viewportHeight: 844 }),
    'top-right',
  );
  assert.equal(
    resolveMiniPlayerCorner({ centerX: 90, centerY: 700, viewportWidth: 390, viewportHeight: 844 }),
    'bottom-left',
  );
  assert.equal(
    resolveMiniPlayerCorner({ centerX: 300, centerY: 700, viewportWidth: 390, viewportHeight: 844 }),
    'bottom-right',
  );
});

test('buildDownloadFormatPresets returns MP3 bitrates and MP4 resolutions with monotonic sizes', () => {
  const presets = buildDownloadFormatPresets(300);
  assert.equal(presets.music.length, 4);
  assert.equal(presets.video.length, 5);
  assert.equal(presets.music[0].bitrateKbps, '128');
  assert.equal(presets.music[3].bitrateKbps, '320');
  assert.ok(presets.music[3].estimatedBytes > presets.music[0].estimatedBytes);
  assert.ok(presets.video[3].estimatedBytes > presets.video[0].estimatedBytes);
});

test('Settings preferences persist, sanitize corrupt values, and reset without wiping user library', () => {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };

  const customized = {
    ...DEFAULT_PERSISTED_STATE,
    theme: 'light' as const,
    autoplay: false,
    backgroundPlay: false,
    preferredQuality: '1080p' as const,
    defaultPlaybackRate: 1.5 as const,
    autoLandscapeFullscreen: false,
    doubleTapSeekSeconds: 15 as const,
    miniPlayerCorner: 'top-left' as const,
    theaterModeDefault: true,
    defaultMp3Bitrate: '320' as const,
    defaultDownloadQuality: '1080' as const,
    autoSaveDownloadsToDevice: false,
    adsEnabled: false,
    historyIds: ['sp-sintel'],
    likedIds: ['sp-big-buck-bunny'],
  };

  savePersistedState(mockStorage, customized);
  const restored = loadPersistedState(mockStorage);
  assert.equal(restored.defaultPlaybackRate, 1.5);
  assert.equal(restored.autoLandscapeFullscreen, false);
  assert.equal(restored.doubleTapSeekSeconds, 15);
  assert.equal(restored.miniPlayerCorner, 'top-left');
  assert.equal(restored.theaterModeDefault, true);
  assert.equal(restored.defaultMp3Bitrate, '320');
  assert.equal(restored.defaultDownloadQuality, '1080');
  assert.equal(restored.autoSaveDownloadsToDevice, false);
  assert.equal(restored.adsEnabled, false);

  // Resetting preferences restores defaults while preserving watch history and likes
  const reset = resetSettingsPreferences(restored);
  assert.equal(reset.theme, 'dark');
  assert.equal(reset.autoplay, true);
  assert.equal(reset.doubleTapSeekSeconds, 10);
  assert.equal(reset.miniPlayerCorner, 'bottom-right');
  assert.equal(reset.defaultMp3Bitrate, '192');
  assert.equal(reset.adsEnabled, true);
  assert.deepEqual(reset.historyIds, ['sp-sintel']);
  assert.deepEqual(reset.likedIds, ['sp-big-buck-bunny']);

  // Corrupt values safely fall back to defaults
  store.set(
    STORAGE_KEY,
    JSON.stringify({
      defaultPlaybackRate: 99,
      doubleTapSeekSeconds: 999,
      miniPlayerCorner: 'center-invalid',
      defaultMp3Bitrate: '999',
      defaultDownloadQuality: '8k',
      adsEnabled: 'yes',
    }),
  );
  const sanitized = loadPersistedState(mockStorage);
  assert.equal(sanitized.defaultPlaybackRate, 1);
  assert.equal(sanitized.doubleTapSeekSeconds, 10);
  assert.equal(sanitized.miniPlayerCorner, 'bottom-right');
  assert.equal(sanitized.defaultMp3Bitrate, '192');
  assert.equal(sanitized.defaultDownloadQuality, '720');
  assert.equal(sanitized.adsEnabled, true);
});

test('rankVideosForHomeFeed moves matching-type videos to the front immediately after watching', () => {
  const musicVideo = PRELOADED_VIDEOS.find((v) => v.category === 'Music')!;
  const otherMusicVideos = PRELOADED_VIDEOS.filter(
    (v) => v.category === 'Music' && v.id !== musicVideo.id,
  );
  assert.ok(otherMusicVideos.length >= 1);

  const signals = recordWatchSignal([], musicVideo, 1000);
  assert.equal(getDominantInterestLabel(signals), 'Music');

  const ranked = rankVideosForHomeFeed({
    videos: PRELOADED_VIDEOS,
    watchSignals: signals,
    likedIds: [],
    subscribedChannels: [],
  });

  // Fresh Music video must jump to #1 at the front of the feed!
  assert.equal(ranked[0].category, 'Music');
  assert.notEqual(ranked[0].id, musicVideo.id);

  // Switching taste to Tech immediately brings Tech videos to the front
  const techVideo = PRELOADED_VIDEOS.find((v) => v.category === 'Tech')!;
  const updatedSignals = recordWatchSignal(signals, techVideo, 2000);
  const techRanked = rankVideosForHomeFeed({
    videos: PRELOADED_VIDEOS,
    watchSignals: updatedSignals,
    likedIds: [],
    subscribedChannels: [],
  });
  assert.equal(techRanked[0].category, 'Tech');
  assert.notEqual(techRanked[0].id, techVideo.id);
});

test('extractTopicKeywords and buildPersonalizedYouTubeQuery extract meaningful search topics', () => {
  const kws = extractTopicKeywords('New Song 2026 | Official Hindi Romantic Song | Arijit Singh');
  assert.ok(kws.includes('hindi'));
  assert.ok(kws.includes('romantic'));
  assert.ok(kws.includes('song'));
  assert.ok(!kws.includes('official'));
  assert.ok(!kws.includes('2026'));

  const ytSong = buildUserVideoItem(
    {
      mode: 'youtube',
      title: 'New Hindi Romantic Song 2026 | Arijit Singh Live',
      channelName: 'T-Series',
      category: 'Music',
      videoUrl: 'https://youtu.be/WhWc3b3KhnY',
    },
    'https://www.youtube.com/watch?v=WhWc3b3KhnY',
  );
  const signals = recordWatchSignal([], ytSong);
  const query = buildPersonalizedYouTubeQuery(signals);
  assert.ok(query && query.includes('hindi') && query.includes('romantic'));
});
