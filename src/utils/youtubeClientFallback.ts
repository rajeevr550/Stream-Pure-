import type { SelectableCategory, VideoItem } from '../types/video';
import {
  extractYouTubeId,
  getAvatarColor,
  getInitials,
} from './videoLogic';

interface CapacitorHttpRequestOptions {
  url: string;
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  headers?: Record<string, string>;
  data?: unknown;
  responseType?: 'text' | 'json' | 'blob' | 'arraybuffer';
  connectTimeout?: number;
  readTimeout?: number;
}

interface CapacitorHttpResponse {
  data: unknown;
  status: number;
  headers: Record<string, string>;
  url: string;
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  Plugins?: {
    CapacitorHttp?: {
      request: (options: CapacitorHttpRequestOptions) => Promise<CapacitorHttpResponse>;
    };
  };
}

const CATEGORY_DEFAULT_QUERIES: Record<string, string> = {
  All: '4k open cinema science music documentary',
  Music: 'live studio session acoustic electronic music',
  Tech: 'software engineering webgpu ai systems architecture',
  News: 'global science technology infrastructure documentary',
  Education: 'physics astronomy engineering explained',
  Gaming: 'indie game engine showcase gameplay trailer',
  Nature: '4k wildlife alpine ocean documentary',
};

function getCapacitorHttp() {
  if (typeof window === 'undefined') return null;
  const cap = (window as { Capacitor?: CapacitorGlobal }).Capacitor;
  return cap?.Plugins?.CapacitorHttp ?? null;
}

async function nativeHttpRequest(options: CapacitorHttpRequestOptions): Promise<{
  ok: boolean;
  status: number;
  data: unknown;
}> {
  const capHttp = getCapacitorHttp();
  if (capHttp?.request) {
    const res = await capHttp.request(options);
    return {
      ok: res.status >= 200 && res.status < 300,
      status: res.status,
      data: res.data,
    };
  }

  const fetchRes = await fetch(options.url, {
    method: options.method || 'GET',
    headers: options.headers,
    body:
      options.data === undefined
        ? undefined
        : typeof options.data === 'string'
          ? options.data
          : JSON.stringify(options.data),
  });
  const data =
    options.responseType === 'text'
      ? await fetchRes.text()
      : options.responseType === 'blob'
        ? await fetchRes.blob()
        : await fetchRes.json();

  return {
    ok: fetchRes.ok,
    status: fetchRes.status,
    data,
  };
}

function parseDurationToSeconds(text: string): number {
  const parts = text
    .trim()
    .split(':')
    .map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

function parseViewsCount(text: string): number {
  const clean = text.toLowerCase().replace(/views?/g, '').replace(/,/g, '').trim();
  const match = clean.match(/^([\d.]+)\s*([kmb])?$/i);
  if (!match) return 10000;
  const num = Number(match[1]);
  if (!Number.isFinite(num)) return 10000;
  const unit = (match[2] || '').toUpperCase();
  if (unit === 'B') return Math.round(num * 1_000_000_000);
  if (unit === 'M') return Math.round(num * 1_000_000);
  if (unit === 'K') return Math.round(num * 1_000);
  return Math.round(num);
}

function inferCategory(title: string, requestedCategory?: string): SelectableCategory {
  if (
    requestedCategory === 'Music' ||
    requestedCategory === 'Tech' ||
    requestedCategory === 'News' ||
    requestedCategory === 'Education' ||
    requestedCategory === 'Gaming' ||
    requestedCategory === 'Nature'
  ) {
    return requestedCategory;
  }
  const lower = title.toLowerCase();
  if (/(music|song|concert|audio|synth|acoustic|album|lofi)/.test(lower)) return 'Music';
  if (/(game|gaming|gameplay|trailer|unreal|unity|esports|rpg)/.test(lower)) return 'Gaming';
  if (/(nature|wildlife|ocean|mountain|earth|forest|alpine)/.test(lower)) return 'Nature';
  if (/(news|report|briefing|world|journal|live)/.test(lower)) return 'News';
  if (/(physics|math|history|course|lecture|science|explained|space)/.test(lower)) return 'Education';
  return 'Tech';
}

function extractTextRuns(node: any): string {
  if (!node) return '';
  if (typeof node.simpleText === 'string') return node.simpleText;
  if (Array.isArray(node.runs)) {
    return node.runs.map((run: { text?: string }) => run?.text || '').join('');
  }
  return '';
}

function mapRendererToVideo(
  r: any,
  indexOffset: number,
  categoryHint?: string,
): VideoItem | null {
  if (!r || !r.videoId || typeof r.videoId !== 'string') return null;

  const durationText = extractTextRuns(r.lengthText).trim();
  if (!durationText || durationText.toUpperCase() === 'LIVE') return null;

  const title = extractTextRuns(r.headline || r.title).trim() || 'YouTube Video';
  const channelName =
    extractTextRuns(r.ownerText || r.shortBylineText || r.longBylineText).trim() ||
    'YouTube Creator';
  const viewsRaw =
    extractTextRuns(r.shortViewCountText) || extractTextRuns(r.viewCountText) || '10K views';
  const views = parseViewsCount(viewsRaw);
  const uploadedAt = extractTextRuns(r.publishedTimeText).trim() || 'Recently';
  const snippet =
    extractTextRuns(r.detailedMetadataSnippets?.[0]?.snippetText).trim() ||
    `Streaming ad-free via YouTube in StreamPure from ${channelName}.`;

  const durationSeconds = parseDurationToSeconds(durationText);
  const category = inferCategory(title, categoryHint);

  return {
    id: `yt-${r.videoId}`,
    youtubeId: r.videoId,
    sourceType: 'youtube',
    title,
    channelName,
    channelHandle: `@${channelName.toLowerCase().replace(/[^a-z0-9]+/g, '') || 'youtube'}`,
    channelSubscribers: Math.max(1200, Math.round(views * 0.15)),
    channelAvatarColor: getAvatarColor(channelName),
    channelInitials: getInitials(channelName),
    category,
    videoUrl: `https://www.youtube.com/watch?v=${r.videoId}`,
    thumbnailUrl: `https://i.ytimg.com/vi/${r.videoId}/hqdefault.jpg`,
    duration: durationText,
    durationSeconds,
    views,
    uploadedAt,
    uploadedTimestamp: Date.now() - indexOffset * 3600 * 1000,
    description: snippet,
    likes: Math.max(10, Math.round(views * 0.038)),
    dislikes: Math.max(1, Math.round(views * 0.0008)),
    comments: [],
  };
}

function parseJsonData<T>(raw: unknown): T {
  if (typeof raw === 'string') {
    return JSON.parse(raw) as T;
  }
  return raw as T;
}

export async function searchYouTubeClient(
  query: string,
  categoryHint?: string,
): Promise<VideoItem[]> {
  const effectiveQuery =
    query.trim() || CATEGORY_DEFAULT_QUERIES[categoryHint || 'All'] || CATEGORY_DEFAULT_QUERIES.All;

  try {
    const res = await nativeHttpRequest({
      url: 'https://www.youtube.com/youtubei/v1/search?prettyPrint=false',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent':
          'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      data: {
        context: {
          client: {
            clientName: 'MWEB',
            clientVersion: '2.20250101.00.00',
            hl: 'en',
            gl: 'US',
          },
        },
        query: effectiveQuery,
      },
      responseType: 'json',
      connectTimeout: 6000,
      readTimeout: 6000,
    });

    if (res.ok) {
      const data = parseJsonData<Record<string, any>>(res.data);
      const sections = data?.contents?.sectionListRenderer?.contents || [];
      const collected: VideoItem[] = [];
      const seenIds = new Set<string>();

      for (const section of sections) {
        const items = section?.itemSectionRenderer?.contents || [];
        for (const item of items) {
          const renderer = item?.videoWithContextRenderer || item?.videoRenderer;
          if (!renderer?.videoId || seenIds.has(renderer.videoId)) continue;
          const mapped = mapRendererToVideo(renderer, collected.length, categoryHint);
          if (!mapped) continue;
          seenIds.add(renderer.videoId);
          collected.push(mapped);
          if (collected.length >= 16) break;
        }
        if (collected.length >= 16) break;
      }

      if (collected.length > 0) {
        return collected;
      }
    }
  } catch {
    // Fall back to HTML ytInitialData search below
  }

  const htmlRes = await nativeHttpRequest({
    url: `https://www.youtube.com/results?search_query=${encodeURIComponent(effectiveQuery)}`,
    method: 'GET',
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      'Accept-Language': 'en-US,en;q=0.9',
    },
    responseType: 'text',
    connectTimeout: 7000,
    readTimeout: 7000,
  });

  if (!htmlRes.ok || typeof htmlRes.data !== 'string') {
    throw new Error('Could not load YouTube search results.');
  }

  const match = htmlRes.data.match(/var ytInitialData = (\{.*?\});<\/script>/);
  if (!match) {
    throw new Error('Could not parse YouTube search response.');
  }

  const initialData = JSON.parse(match[1]) as Record<string, any>;
  const sections =
    initialData?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer
      ?.contents || [];
  const collected: VideoItem[] = [];
  const seenIds = new Set<string>();

  for (const section of sections) {
    const items = section?.itemSectionRenderer?.contents || [];
    for (const item of items) {
      const r = item?.videoRenderer;
      if (!r?.videoId || seenIds.has(r.videoId)) continue;
      const mapped = mapRendererToVideo(r, collected.length, categoryHint);
      if (!mapped) continue;
      seenIds.add(r.videoId);
      collected.push(mapped);
      if (collected.length >= 16) break;
    }
    if (collected.length >= 16) break;
  }

  return collected;
}

export async function suggestYouTubeClient(query: string): Promise<string[]> {
  const clean = query.trim();
  if (!clean) return [];
  try {
    const res = await nativeHttpRequest({
      url: `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&q=${encodeURIComponent(clean)}`,
      method: 'GET',
      responseType: 'json',
      connectTimeout: 3000,
      readTimeout: 3000,
    });
    if (!res.ok) return [];
    const payload = parseJsonData<unknown[]>(res.data);
    return Array.isArray(payload?.[1])
      ? payload[1].filter((item): item is string => typeof item === 'string').slice(0, 6)
      : [];
  } catch {
    return [];
  }
}

export async function fetchYouTubeVideoMetaClient(rawUrl: string): Promise<{
  youtubeId: string;
  title: string;
  channelName: string;
  thumbnailUrl: string;
  videoUrl: string;
} | null> {
  const youtubeId = extractYouTubeId(rawUrl);
  if (!youtubeId) return null;
  const canonicalUrl = `https://www.youtube.com/watch?v=${youtubeId}`;
  try {
    const res = await nativeHttpRequest({
      url: `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`,
      method: 'GET',
      responseType: 'json',
      connectTimeout: 5000,
      readTimeout: 5000,
    });
    if (!res.ok) return null;
    const oembed = parseJsonData<{ title?: string; author_name?: string }>(res.data);
    return {
      youtubeId,
      title: oembed.title || 'YouTube Video',
      channelName: oembed.author_name || 'YouTube Creator',
      thumbnailUrl: `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`,
      videoUrl: canonicalUrl,
    };
  } catch {
    return null;
  }
}

interface YouTubeFormat {
  url?: string;
  mimeType?: string;
  height?: number;
  bitrate?: number;
}

export interface ClientYouTubeStreams {
  muxedVideoUrl: string | null;
  audioUrl: string | null;
  userAgent: string;
}

let cachedVisitorData = '';
let cachedVisitorFetchedAt = 0;

async function getYouTubeVisitorData(): Promise<string> {
  if (cachedVisitorData && Date.now() - cachedVisitorFetchedAt < 20 * 60 * 1000) {
    return cachedVisitorData;
  }
  try {
    const res = await nativeHttpRequest({
      url: 'https://www.youtube.com/youtubei/v1/visitor_id?prettyPrint=false',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent':
          'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip',
      },
      data: {
        context: {
          client: {
            clientName: 'ANDROID_VR',
            clientVersion: '1.60.19',
            hl: 'en',
            gl: 'US',
          },
        },
      },
      responseType: 'json',
      connectTimeout: 2000,
      readTimeout: 2000,
    });
    if (res.ok) {
      const data = parseJsonData<{ responseContext?: { visitorData?: string } }>(res.data);
      const visitor = data?.responseContext?.visitorData;
      if (typeof visitor === 'string' && visitor.trim()) {
        cachedVisitorData = visitor.trim();
        cachedVisitorFetchedAt = Date.now();
        return cachedVisitorData;
      }
    }
  } catch {
    // Proceed without visitorData
  }
  return '';
}

export async function resolveYouTubeStreamUrlsClient(
  videoId: string,
): Promise<ClientYouTubeStreams | null> {
  const visitorData = await getYouTubeVisitorData();
  const clients = [
    {
      clientId: '28',
      ua: 'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip',
      client: {
        clientName: 'ANDROID_VR',
        clientVersion: '1.60.19',
        deviceMake: 'Oculus',
        deviceModel: 'Quest 3',
        osName: 'Android',
        osVersion: '12L',
        androidSdkVersion: 32,
        hl: 'en',
        gl: 'US',
        ...(visitorData ? { visitorData } : {}),
      },
    },
    {
      clientId: '5',
      ua: 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)',
      client: {
        clientName: 'IOS',
        clientVersion: '20.10.4',
        deviceMake: 'Apple',
        deviceModel: 'iPhone16,2',
        osName: 'iPhone',
        osVersion: '18.3.2.22D82',
        hl: 'en',
        gl: 'US',
        ...(visitorData ? { visitorData } : {}),
      },
    },
    {
      clientId: '3',
      ua: 'com.google.android.youtube/19.44.38 (Linux; U; Android 14; Pixel 8) gzip',
      client: {
        clientName: 'ANDROID',
        clientVersion: '19.44.38',
        deviceMake: 'Google',
        deviceModel: 'Pixel 8',
        osName: 'Android',
        osVersion: '14',
        androidSdkVersion: 34,
        hl: 'en',
        gl: 'US',
        ...(visitorData ? { visitorData } : {}),
      },
    },
  ];

  let audioOnlyFallback: ClientYouTubeStreams | null = null;

  for (const profile of clients) {
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'User-Agent': profile.ua,
        'X-YouTube-Client-Name': profile.clientId,
        'X-YouTube-Client-Version': profile.client.clientVersion,
      };
      if (visitorData) {
        headers['X-Goog-Visitor-Id'] = visitorData;
      }
      const res = await nativeHttpRequest({
        url: 'https://www.youtube.com/youtubei/v1/player?prettyPrint=false',
        method: 'POST',
        headers,
        data: {
          videoId,
          contentCheckOk: true,
          racyCheckOk: true,
          context: { client: profile.client },
        },
        responseType: 'json',
        connectTimeout: 5500,
        readTimeout: 5500,
      });

      if (!res.ok) continue;
      const payload = parseJsonData<{
        streamingData?: {
          formats?: YouTubeFormat[];
          adaptiveFormats?: YouTubeFormat[];
          hlsManifestUrl?: string;
        };
      }>(res.data);

      const formats = (payload.streamingData?.formats || []).filter((f) => Boolean(f.url));
      const adaptiveFormats = (payload.streamingData?.adaptiveFormats || []).filter((f) =>
        Boolean(f.url),
      );
      const hlsUrl =
        typeof payload.streamingData?.hlsManifestUrl === 'string' &&
        payload.streamingData.hlsManifestUrl.startsWith('http')
          ? payload.streamingData.hlsManifestUrl
          : null;

      const muxedMp4 =
        formats
          .filter((f) => f.mimeType?.includes('video/mp4'))
          .sort((a, b) => (b.height || 0) - (a.height || 0))[0] || formats[0];
      const audio =
        adaptiveFormats
          .filter((f) => f.mimeType?.startsWith('audio/mp4'))
          .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0))[0] ||
        adaptiveFormats.find((f) => f.mimeType?.startsWith('audio/')) ||
        muxedMp4;

      if (muxedMp4?.url) {
        return {
          muxedVideoUrl: muxedMp4.url,
          audioUrl: audio?.url || hlsUrl || muxedMp4.url,
          userAgent: profile.ua,
        };
      }

      if ((audio?.url || hlsUrl) && !audioOnlyFallback) {
        audioOnlyFallback = {
          muxedVideoUrl: null,
          audioUrl: audio?.url || hlsUrl,
          userAgent: profile.ua,
        };
      }
    } catch {
      // Try next profile
    }
  }

  return audioOnlyFallback;
}
