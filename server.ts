import 'dotenv/config';
import { spawn } from 'child_process';
import dns from 'dns/promises';
import express from 'express';
import fs from 'fs';
import net from 'net';
import path from 'path';
import { fileURLToPath } from 'url';
import { createZipBuffer, type ZipEntryInput } from './src/utils/zipArchive';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

type SelectableCategory = 'Music' | 'Tech' | 'News' | 'Education' | 'Gaming' | 'Nature';

interface YouTubeSearchVideo {
  id: string;
  youtubeId: string;
  sourceType: 'youtube';
  title: string;
  channelName: string;
  channelHandle: string;
  channelSubscribers: number;
  channelAvatarColor: string;
  channelInitials: string;
  category: SelectableCategory;
  videoUrl: string;
  thumbnailUrl: string;
  duration: string;
  durationSeconds: number;
  views: number;
  uploadedAt: string;
  uploadedTimestamp: number;
  description: string;
  likes: number;
  dislikes: number;
  comments: never[];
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

const AVATAR_PALETTE = [
  '#dc2626',
  '#0284c7',
  '#059669',
  '#7c3aed',
  '#d97706',
  '#0d9488',
  '#be123c',
  '#4338ca',
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'YT';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function getAvatarColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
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

function extractYouTubeId(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;

  try {
    const url = new URL(trimmed);
    const host = url.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const candidate = url.pathname.split('/').filter(Boolean)[0];
      return candidate && /^[a-zA-Z0-9_-]{11}$/.test(candidate) ? candidate : null;
    }
    if (host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com')) {
      const vParam = url.searchParams.get('v');
      if (vParam && /^[a-zA-Z0-9_-]{11}$/.test(vParam)) return vParam;
      const parts = url.pathname.split('/').filter(Boolean);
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

interface CacheEntry {
  expiresAt: number;
  videos: YouTubeSearchVideo[];
}

interface SuggestCacheEntry {
  expiresAt: number;
  suggestions: string[];
}

const MAX_CACHE_ENTRIES = 250;
const searchCache = new Map<string, CacheEntry>();
const inFlightSearches = new Map<string, Promise<YouTubeSearchVideo[]>>();
const suggestCache = new Map<string, SuggestCacheEntry>();

function setBoundedCache<T>(cache: Map<string, T>, key: string, value: T) {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) cache.delete(oldestKey);
  }
  cache.set(key, value);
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
): YouTubeSearchVideo | null {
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

async function fetchYouTubeInnertubeMweb(
  effectiveQuery: string,
  categoryHint?: string,
): Promise<YouTubeSearchVideo[]> {
  const response = await fetch('https://www.youtube.com/youtubei/v1/search?prettyPrint=false', {
    method: 'POST',
    signal: AbortSignal.timeout(4500),
    headers: {
      'Content-Type': 'application/json',
      'User-Agent':
        'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
      'Accept-Language': 'en-US,en;q=0.9',
    },
    body: JSON.stringify({
      context: {
        client: {
          clientName: 'MWEB',
          clientVersion: '2.20250101.00.00',
          hl: 'en',
          gl: 'US',
        },
      },
      query: effectiveQuery,
    }),
  });

  if (!response.ok) {
    throw new Error(`YouTube Innertube returned ${response.status}`);
  }

  const data = (await response.json()) as Record<string, any>;
  const sections = data?.contents?.sectionListRenderer?.contents || [];
  const collected: YouTubeSearchVideo[] = [];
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

  return collected;
}

async function fetchYouTubeHtmlFallback(
  effectiveQuery: string,
  categoryHint?: string,
): Promise<YouTubeSearchVideo[]> {
  const targetUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(effectiveQuery)}`;
  const response = await fetch(targetUrl, {
    signal: AbortSignal.timeout(6000),
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });

  if (!response.ok) {
    throw new Error(`YouTube upstream returned ${response.status}`);
  }

  const html = await response.text();
  const match = html.match(/var ytInitialData = (\{.*?\});<\/script>/);
  if (!match) {
    throw new Error('Could not parse YouTube search payload');
  }

  const initialData = JSON.parse(match[1]) as Record<string, any>;
  const sections =
    initialData?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer
      ?.contents || [];

  const collected: YouTubeSearchVideo[] = [];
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

async function fetchYouTubeSearch(
  query: string,
  categoryHint?: string,
): Promise<YouTubeSearchVideo[]> {
  const effectiveQuery =
    query.trim() || CATEGORY_DEFAULT_QUERIES[categoryHint || 'All'] || CATEGORY_DEFAULT_QUERIES.All;
  const cacheKey = `${effectiveQuery.toLowerCase()}::${categoryHint || 'All'}`;
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.videos;
  }

  const existingPromise = inFlightSearches.get(cacheKey);
  if (existingPromise) {
    return existingPromise;
  }

  const task = (async () => {
    let collected: YouTubeSearchVideo[] = [];
    try {
      collected = await fetchYouTubeInnertubeMweb(effectiveQuery, categoryHint);
    } catch {
      collected = [];
    }

    if (collected.length === 0) {
      collected = await fetchYouTubeHtmlFallback(effectiveQuery, categoryHint);
    }

    setBoundedCache(searchCache, cacheKey, {
      expiresAt: Date.now() + 10 * 60 * 1000,
      videos: collected,
    });

    return collected;
  })();

  inFlightSearches.set(cacheKey, task);
  try {
    return await task;
  } finally {
    inFlightSearches.delete(cacheKey);
  }
}

async function fetchYouTubeSuggestions(query: string): Promise<string[]> {
  const clean = query.trim();
  if (!clean) return [];
  const cacheKey = clean.toLowerCase();
  const cached = suggestCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.suggestions;
  }

  const res = await fetch(
    `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&q=${encodeURIComponent(clean)}`,
    { signal: AbortSignal.timeout(1800) },
  );
  if (!res.ok) return [];
  const payload = (await res.json()) as unknown[];
  const list = Array.isArray(payload?.[1])
    ? payload[1].filter((item): item is string => typeof item === 'string').slice(0, 6)
    : [];

  setBoundedCache(suggestCache, cacheKey, {
    expiresAt: Date.now() + 10 * 60 * 1000,
    suggestions: list,
  });

  return list;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json());

  const ALLOWED_MOBILE_ORIGINS = new Set([
    'https://localhost',
    'http://localhost',
    'capacitor://localhost',
  ]);
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && ALLOWED_MOBILE_ORIGINS.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      if (req.method === 'OPTIONS') {
        res.sendStatus(204);
        return;
      }
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/youtube/search', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 120) : '';
    const category = typeof req.query.category === 'string' ? req.query.category : 'All';
    try {
      const videos = await fetchYouTubeSearch(q, category);
      res.setHeader('Cache-Control', 'private, max-age=120');
      res.json({ videos });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'YouTube search failed';
      res.status(502).json({ error: message, videos: [] });
    }
  });

  app.get('/api/youtube/suggest', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 100) : '';
    if (!q.trim()) {
      res.json({ suggestions: [] });
      return;
    }
    try {
      const suggestions = await fetchYouTubeSuggestions(q);
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.json({ suggestions });
    } catch {
      res.json({ suggestions: [] });
    }
  });

  app.get('/api/youtube/video', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const youtubeId = extractYouTubeId(rawUrl);
    if (!youtubeId) {
      res.status(400).json({ error: 'Invalid YouTube URL or video ID.' });
      return;
    }

    const canonicalUrl = `https://www.youtube.com/watch?v=${youtubeId}`;
    try {
      const oembedRes = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`,
      );
      if (!oembedRes.ok) {
        res.status(404).json({ error: 'YouTube video not found or embed disabled.' });
        return;
      }
      const oembed = (await oembedRes.json()) as {
        title?: string;
        author_name?: string;
        thumbnail_url?: string;
      };
      res.json({
        youtubeId,
        title: oembed.title || 'YouTube Video',
        channelName: oembed.author_name || 'YouTube Creator',
        thumbnailUrl: `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`,
        videoUrl: canonicalUrl,
      });
    } catch {
      res.status(502).json({ error: 'Failed to fetch YouTube video metadata.' });
    }
  });

  const isPrivateIp = (ip: string): boolean => {
    const clean = ip.replace(/^::ffff:/i, '').toLowerCase();
    if (clean === '::1' || clean === '::' || clean === 'localhost') return true;
    if (clean.startsWith('fe80:') || clean.startsWith('fc') || clean.startsWith('fd')) return true;
    if (!net.isIPv4(clean)) return false;
    const parts = clean.split('.').map(Number);
    if (parts[0] === 127 || parts[0] === 10 || parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
    return false;
  };

  const assertSafeRemoteUrl = async (rawUrl: string): Promise<URL> => {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('Only http and https URLs are supported.');
    }
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || isPrivateIp(host)) {
      throw new Error('Private network URLs are blocked.');
    }
    try {
      const resolved = await dns.lookup(host, { all: true });
      if (resolved.some((entry) => isPrivateIp(entry.address))) {
        throw new Error('Private network URLs are blocked.');
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('Private network')) {
        throw err;
      }
    }
    return parsed;
  };

  const sanitizeFilenameBase = (raw: string): string =>
    raw
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 56) || 'streampure-media';

  app.get('/api/offline/proxy', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    let parsed: URL;
    try {
      parsed = await assertSafeRemoteUrl(rawUrl);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid video URL.';
      res.status(msg.includes('blocked') ? 403 : 400).json({ error: msg });
      return;
    }

    try {
      const upstream = await fetch(parsed.toString(), {
        headers: { 'User-Agent': 'StreamPure/1.0' },
      });

      if (!upstream.ok || !upstream.body) {
        res.status(upstream.status || 502).json({ error: 'Unable to fetch remote stream.' });
        return;
      }

      const contentLength = Number(upstream.headers.get('content-length') || 0);
      const maxBytes = 250 * 1024 * 1024; // 250 MB safety cap
      if (contentLength > maxBytes) {
        res.status(413).json({ error: 'Video exceeds 250 MB offline download limit.' });
        return;
      }

      const contentType = upstream.headers.get('content-type') || 'video/mp4';
      res.setHeader('Content-Type', contentType);
      if (contentLength > 0) {
        res.setHeader('Content-Length', String(contentLength));
      }

      const reader = upstream.body.getReader();
      let totalRead = 0;

      req.on('close', () => {
        void reader.cancel();
      });

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          totalRead += value.byteLength;
          if (totalRead > maxBytes) {
            void reader.cancel();
            res.end();
            return;
          }
          res.write(Buffer.from(value));
        }
      }
      res.end();
    } catch {
      if (!res.headersSent) {
        res.status(502).json({ error: 'Offline download stream failed.' });
      } else {
        res.end();
      }
    }
  });

  const ALLOWED_MP3_BITRATES = new Set(['128', '160', '192', '320']);
  const ALLOWED_VIDEO_QUALITIES = new Set(['original', '360', '480', '720', '1080']);

  const parseMp3Bitrate = (raw: unknown): string => {
    const val = typeof raw === 'string' ? raw.trim().replace(/k$/i, '') : '192';
    return ALLOWED_MP3_BITRATES.has(val) ? val : '192';
  };

  const parseVideoQuality = (raw: unknown): string => {
    const val = typeof raw === 'string' ? raw.trim().toLowerCase().replace(/p$/i, '') : 'original';
    return ALLOWED_VIDEO_QUALITIES.has(val) ? val : 'original';
  };

  // Extract MP3 audio at chosen bitrate (128k/160k/192k/320k) from any remote MP4/WebM URL via ffmpeg (no shell)
  app.get('/api/download/mp3', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const title = typeof req.query.title === 'string' ? req.query.title : 'streampure-audio';
    const bitrate = parseMp3Bitrate(req.query.bitrate);
    let parsed: URL;
    try {
      parsed = await assertSafeRemoteUrl(rawUrl);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid video URL.';
      res.status(msg.includes('blocked') ? 403 : 400).json({ error: msg });
      return;
    }

    const filename = `${sanitizeFilenameBase(title)}-${bitrate}k.mp3`;
    const ff = spawn(
      'ffmpeg',
      [
        '-y',
        '-loglevel',
        'error',
        '-i',
        parsed.toString(),
        '-vn',
        '-c:a',
        'libmp3lame',
        '-b:a',
        `${bitrate}k`,
        '-f',
        'mp3',
        'pipe:1',
      ],
      { shell: false },
    );

    let sentHeader = false;
    let totalBytes = 0;
    const maxAudioBytes = 120 * 1024 * 1024;
    let stderrText = '';

    req.on('close', () => {
      if (!ff.killed) ff.kill('SIGKILL');
    });

    ff.stderr.on('data', (chunk: Buffer) => {
      if (stderrText.length < 400) stderrText += chunk.toString('utf8');
    });

    ff.stdout.on('data', (chunk: Buffer) => {
      if (!sentHeader) {
        sentHeader = true;
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      }
      totalBytes += chunk.byteLength;
      if (totalBytes > maxAudioBytes) {
        ff.kill('SIGKILL');
        res.end();
        return;
      }
      res.write(chunk);
    });

    ff.on('error', () => {
      if (!res.headersSent) {
        res.status(500).json({ error: 'MP3 encoder is unavailable on this server.' });
      } else {
        res.end();
      }
    });

    ff.on('close', (code) => {
      if (!sentHeader) {
        res.status(code === 0 ? 422 : 502).json({
          error: stderrText.trim() || 'Could not extract MP3 audio from this stream.',
        });
      } else {
        res.end();
      }
    });
  });

  // Extract MP3 audio at chosen bitrate from an uploaded local video blob
  app.post(
    '/api/download/mp3',
    express.raw({ type: '*/*', limit: '150mb' }),
    (req, res) => {
      const body = req.body;
      if (!Buffer.isBuffer(body) || body.byteLength === 0) {
        res.status(400).json({ error: 'No local video data received.' });
        return;
      }

      const title = typeof req.query.title === 'string' ? req.query.title : 'streampure-audio';
      const bitrate = parseMp3Bitrate(req.query.bitrate);
      const filename = `${sanitizeFilenameBase(title)}-${bitrate}k.mp3`;

      const ff = spawn(
        'ffmpeg',
        [
          '-y',
          '-loglevel',
          'error',
          '-i',
          'pipe:0',
          '-vn',
          '-c:a',
          'libmp3lame',
          '-b:a',
          `${bitrate}k`,
          '-f',
          'mp3',
          'pipe:1',
        ],
        { shell: false },
      );

      let sentHeader = false;
      ff.stdout.on('data', (chunk: Buffer) => {
        if (!sentHeader) {
          sentHeader = true;
          res.setHeader('Content-Type', 'audio/mpeg');
          res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        }
        res.write(chunk);
      });

      ff.on('error', () => {
        if (!res.headersSent) {
          res.status(500).json({ error: 'MP3 conversion failed.' });
        } else {
          res.end();
        }
      });

      ff.on('close', () => {
        if (!sentHeader) {
          res.status(422).json({ error: 'Could not convert this local file into MP3.' });
        } else {
          res.end();
        }
      });

      ff.stdin.end(body);
    },
  );

  // Download video in original stream or transcoded MP4 resolution (360p/480p/720p/1080p) via ffmpeg (no shell)
  app.get('/api/download/video', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const title = typeof req.query.title === 'string' ? req.query.title : 'streampure-video';
    const quality = parseVideoQuality(req.query.quality);

    let parsed: URL;
    try {
      parsed = await assertSafeRemoteUrl(rawUrl);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid video URL.';
      res.status(msg.includes('blocked') ? 403 : 400).json({ error: msg });
      return;
    }

    if (quality === 'original') {
      res.redirect(`/api/offline/proxy?url=${encodeURIComponent(parsed.toString())}`);
      return;
    }

    const filename = `${sanitizeFilenameBase(title)}-${quality}p.mp4`;
    const ff = spawn(
      'ffmpeg',
      [
        '-y',
        '-loglevel',
        'error',
        '-i',
        parsed.toString(),
        '-vf',
        `scale=-2:min(${quality}\\,ih)`,
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-crf',
        '25',
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        '-movflags',
        'frag_keyframe+empty_moov',
        '-f',
        'mp4',
        'pipe:1',
      ],
      { shell: false },
    );

    let sentHeader = false;
    let totalBytes = 0;
    const maxVideoBytes = 250 * 1024 * 1024;
    let stderrText = '';

    req.on('close', () => {
      if (!ff.killed) ff.kill('SIGKILL');
    });

    ff.stderr.on('data', (chunk: Buffer) => {
      if (stderrText.length < 400) stderrText += chunk.toString('utf8');
    });

    ff.stdout.on('data', (chunk: Buffer) => {
      if (!sentHeader) {
        sentHeader = true;
        res.setHeader('Content-Type', 'video/mp4');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      }
      totalBytes += chunk.byteLength;
      if (totalBytes > maxVideoBytes) {
        ff.kill('SIGKILL');
        res.end();
        return;
      }
      res.write(chunk);
    });

    ff.on('error', () => {
      if (!res.headersSent) {
        res.status(500).json({ error: 'MP4 video encoder is unavailable on this server.' });
      } else {
        res.end();
      }
    });

    ff.on('close', (code) => {
      if (!sentHeader) {
        res.status(code === 0 ? 422 : 502).json({
          error: stderrText.trim() || 'Could not encode MP4 video at this quality.',
        });
      } else {
        res.end();
      }
    });
  });

  const isAllowedYouTubeMediaHost = (hostname: string): boolean => {
    const h = hostname.toLowerCase();
    return (
      h === 'googlevideo.com' ||
      h.endsWith('.googlevideo.com') ||
      h === 'youtube.com' ||
      h.endsWith('.youtube.com')
    );
  };

  interface YouTubeFormat {
    url?: string;
    mimeType?: string;
    height?: number;
    bitrate?: number;
    audioQuality?: string;
  }

  interface ResolvedYouTubeStreams {
    userAgent: string;
    formats: YouTubeFormat[];
    adaptiveFormats: YouTubeFormat[];
  }

  const resolveYouTubeStreams = async (
    videoId: string,
  ): Promise<ResolvedYouTubeStreams | null> => {
    const serverCookie = (process.env.YOUTUBE_COOKIES || '').trim();
    const clients = [
      {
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
        },
      },
      {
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
        },
      },
    ];

    for (const profile of clients) {
      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          'User-Agent': profile.ua,
        };
        if (serverCookie) {
          headers.Cookie = serverCookie;
        }
        const ytRes = await fetch(
          'https://www.youtube.com/youtubei/v1/player?prettyPrint=false',
          {
            method: 'POST',
            signal: AbortSignal.timeout(5000),
            headers,
            body: JSON.stringify({
              videoId,
              contentCheckOk: true,
              racyCheckOk: true,
              context: { client: profile.client },
            }),
          },
        );
        if (!ytRes.ok) continue;
        const payload = (await ytRes.json()) as {
          playabilityStatus?: { status?: string };
          streamingData?: {
            formats?: YouTubeFormat[];
            adaptiveFormats?: YouTubeFormat[];
          };
        };
        const formats = (payload.streamingData?.formats || []).filter((f) => Boolean(f.url));
        const adaptiveFormats = (payload.streamingData?.adaptiveFormats || []).filter((f) =>
          Boolean(f.url),
        );
        if (formats.length > 0 || adaptiveFormats.length > 0) {
          return {
            userAgent: profile.ua,
            formats,
            adaptiveFormats,
          };
        }
      } catch {
        // Try next client profile
      }
    }

    return null;
  };

  // Attempt YouTube stream extraction (ANDROID_VR -> IOS) for MP3 or MP4 download
  app.get('/api/youtube/download', async (req, res) => {
    const videoId = typeof req.query.id === 'string' ? req.query.id.trim() : '';
    const format = req.query.format === 'mp3' ? 'mp3' : 'video';
    const bitrate = parseMp3Bitrate(req.query.bitrate);
    const quality = parseVideoQuality(req.query.quality);
    const title = typeof req.query.title === 'string' ? req.query.title : 'youtube-media';

    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      res.status(400).json({ error: 'Invalid YouTube video ID.' });
      return;
    }

    try {
      const resolved = await resolveYouTubeStreams(videoId);
      if (!resolved) {
        res.status(200).json({
          restricted: true,
          reason: 'bot_check',
          error:
            'YouTube blocks direct downloads from cloud servers on this video (bot verification). Copy the link or open on YouTube, or add a direct MP4/local file for instant MP3 & MP4 conversion.',
        });
        return;
      }

      const { userAgent, formats, adaptiveFormats } = resolved;

      const pickAudioStream = (): YouTubeFormat | undefined => {
        const audioStreams = adaptiveFormats
          .filter((f) => f.url && f.mimeType?.startsWith('audio/'))
          .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
        return (
          audioStreams.find((f) => f.mimeType?.startsWith('audio/mp4')) ||
          audioStreams[0] ||
          formats.find((f) => f.url)
        );
      };

      const assertYouTubeStreamUrl = async (raw: string): Promise<string> => {
        const safe = await assertSafeRemoteUrl(raw);
        if (!isAllowedYouTubeMediaHost(safe.hostname)) {
          throw new Error('Unexpected media stream host.');
        }
        return safe.toString();
      };

      if (format === 'mp3') {
        const audio = pickAudioStream();
        if (!audio?.url) {
          res.status(200).json({
            restricted: true,
            error: 'No downloadable audio stream was returned by YouTube for this video.',
          });
          return;
        }
        const safeAudioUrl = await assertYouTubeStreamUrl(audio.url);
        const filename = `${sanitizeFilenameBase(title)}-${bitrate}k.mp3`;

        const ff = spawn(
          'ffmpeg',
          [
            '-y',
            '-loglevel',
            'error',
            '-user_agent',
            userAgent,
            '-i',
            safeAudioUrl,
            '-vn',
            '-c:a',
            'libmp3lame',
            '-b:a',
            `${bitrate}k`,
            '-f',
            'mp3',
            'pipe:1',
          ],
          { shell: false },
        );

        let sentHeader = false;
        let totalBytes = 0;
        const maxAudioBytes = 120 * 1024 * 1024;

        req.on('close', () => {
          if (!ff.killed) ff.kill('SIGKILL');
        });

        ff.stdout.on('data', (chunk: Buffer) => {
          if (!sentHeader) {
            sentHeader = true;
            res.setHeader('Content-Type', 'audio/mpeg');
            res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
          }
          totalBytes += chunk.byteLength;
          if (totalBytes > maxAudioBytes) {
            ff.kill('SIGKILL');
            res.end();
            return;
          }
          res.write(chunk);
        });

        ff.on('error', () => {
          if (!res.headersSent) {
            res.status(200).json({
              restricted: true,
              error: 'MP3 encoder unavailable for this stream.',
            });
          } else {
            res.end();
          }
        });

        ff.on('close', () => {
          if (!sentHeader) {
            res.status(200).json({
              restricted: true,
              error:
                'YouTube rejected audio stream extraction for this video. Copy the link or open on YouTube.',
            });
          } else {
            res.end();
          }
        });
        return;
      }

      // Video MP4 download: prefer adaptive MP4 video matching requested quality + adaptive audio muxed via stream-copy
      const targetHeight = quality === 'original' ? 1080 : Number(quality);
      const mp4Videos = adaptiveFormats
        .filter((f) => f.url && f.mimeType?.startsWith('video/mp4') && (f.height || 0) > 0)
        .sort((a, b) => (b.height || 0) - (a.height || 0));

      const chosenAdaptiveVideo =
        mp4Videos.find((f) => (f.height || 0) <= targetHeight) || mp4Videos[mp4Videos.length - 1];
      const chosenAudio = pickAudioStream();
      const muxedFallback =
        formats.find((f) => f.url && f.mimeType?.includes('video/mp4')) || formats[0];

      const filename = `${sanitizeFilenameBase(title)}-${quality === 'original' ? 'hd' : `${quality}p`}.mp4`;
      let ffArgs: string[];

      if (chosenAdaptiveVideo?.url && chosenAudio?.url) {
        const safeVideoUrl = await assertYouTubeStreamUrl(chosenAdaptiveVideo.url);
        const safeAudioUrl = await assertYouTubeStreamUrl(chosenAudio.url);
        ffArgs = [
          '-y',
          '-loglevel',
          'error',
          '-user_agent',
          userAgent,
          '-i',
          safeVideoUrl,
          '-user_agent',
          userAgent,
          '-i',
          safeAudioUrl,
          '-map',
          '0:v:0',
          '-map',
          '1:a:0',
          '-c:v',
          'copy',
          '-c:a',
          'aac',
          '-b:a',
          '128k',
          '-movflags',
          'frag_keyframe+empty_moov',
          '-f',
          'mp4',
          'pipe:1',
        ];
      } else if (muxedFallback?.url) {
        const safeMuxedUrl = await assertYouTubeStreamUrl(muxedFallback.url);
        ffArgs = [
          '-y',
          '-loglevel',
          'error',
          '-user_agent',
          userAgent,
          '-i',
          safeMuxedUrl,
          '-c',
          'copy',
          '-movflags',
          'frag_keyframe+empty_moov',
          '-f',
          'mp4',
          'pipe:1',
        ];
      } else {
        res.status(200).json({
          restricted: true,
          error:
            'YouTube blocks direct downloads from cloud servers on this video (bot verification). Copy the link or open on YouTube.',
        });
        return;
      }

      const ff = spawn('ffmpeg', ffArgs, { shell: false });
      let sentHeader = false;
      let totalBytes = 0;
      const maxVideoBytes = 250 * 1024 * 1024;

      req.on('close', () => {
        if (!ff.killed) ff.kill('SIGKILL');
      });

      ff.stdout.on('data', (chunk: Buffer) => {
        if (!sentHeader) {
          sentHeader = true;
          res.setHeader('Content-Type', 'video/mp4');
          res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        }
        totalBytes += chunk.byteLength;
        if (totalBytes > maxVideoBytes) {
          ff.kill('SIGKILL');
          res.end();
          return;
        }
        res.write(chunk);
      });

      ff.on('error', () => {
        if (!res.headersSent) {
          res.status(200).json({
            restricted: true,
            error: 'Video muxer unavailable for this stream.',
          });
        } else {
          res.end();
        }
      });

      ff.on('close', () => {
        if (!sentHeader) {
          res.status(200).json({
            restricted: true,
            error:
              'YouTube rejected direct video stream download for this video. Copy the link or open on YouTube.',
          });
        } else {
          res.end();
        }
      });
    } catch {
      res.status(200).json({
        restricted: true,
        error:
          'YouTube blocks direct downloads from cloud servers on this video (bot verification). Copy the link or open on YouTube, or add a direct MP4/local file for instant MP3 & MP4 conversion.',
      });
    }
  });

  interface CachedAudioStreamEntry {
    expiresAt: number;
    audioUrl: string;
    userAgent: string;
    mimeType: string;
  }
  const youtubeAudioCache = new Map<string, CachedAudioStreamEntry>();

  const resolveCachedYouTubeAudio = async (
    videoId: string,
  ): Promise<CachedAudioStreamEntry | null> => {
    const cached = youtubeAudioCache.get(videoId);
    if (cached && cached.expiresAt > Date.now()) {
      return cached;
    }

    const resolved = await resolveYouTubeStreams(videoId);
    if (!resolved) return null;

    const audioStreams = resolved.adaptiveFormats
      .filter((f) => f.url && f.mimeType?.startsWith('audio/'))
      .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
    const chosen =
      audioStreams.find((f) => f.mimeType?.startsWith('audio/mp4')) ||
      audioStreams[0] ||
      resolved.formats.find((f) => f.url);

    if (!chosen?.url) return null;

    const safe = await assertSafeRemoteUrl(chosen.url);
    if (!isAllowedYouTubeMediaHost(safe.hostname)) {
      return null;
    }

    const entry: CachedAudioStreamEntry = {
      expiresAt: Date.now() + 10 * 60 * 1000,
      audioUrl: safe.toString(),
      userAgent: resolved.userAgent,
      mimeType: (chosen.mimeType || 'audio/mp4').split(';')[0].trim() || 'audio/mp4',
    };
    setBoundedCache(youtubeAudioCache, videoId, entry);
    return entry;
  };

  app.get('/api/youtube/audio-info', async (req, res) => {
    const videoId = typeof req.query.id === 'string' ? req.query.id.trim() : '';
    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      res.status(400).json({ available: false, reason: 'invalid_id' });
      return;
    }
    try {
      const entry = await resolveCachedYouTubeAudio(videoId);
      if (!entry) {
        res.json({ available: false, reason: 'bot_check' });
        return;
      }
      res.json({
        available: true,
        streamUrl: `/api/youtube/audio-stream?id=${encodeURIComponent(videoId)}`,
      });
    } catch {
      res.json({ available: false, reason: 'bot_check' });
    }
  });

  app.get('/api/youtube/audio-stream', async (req, res) => {
    const videoId = typeof req.query.id === 'string' ? req.query.id.trim() : '';
    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      res.status(400).json({ error: 'Invalid YouTube video ID.' });
      return;
    }

    try {
      const entry = await resolveCachedYouTubeAudio(videoId);
      if (!entry) {
        res.status(404).json({ error: 'Audio stream unavailable for this video.' });
        return;
      }

      const headers: Record<string, string> = {
        'User-Agent': entry.userAgent,
      };
      if (typeof req.headers.range === 'string' && req.headers.range.trim()) {
        headers.Range = req.headers.range.trim();
      }

      const upstream = await fetch(entry.audioUrl, {
        headers,
        signal: AbortSignal.timeout(15000),
      });

      if (!upstream.ok || !upstream.body) {
        youtubeAudioCache.delete(videoId);
        res.status(upstream.status || 502).json({ error: 'Upstream audio stream failed.' });
        return;
      }

      res.status(upstream.status);
      res.setHeader('Content-Type', upstream.headers.get('content-type') || entry.mimeType);
      res.setHeader('Accept-Ranges', upstream.headers.get('accept-ranges') || 'bytes');
      const contentLength = upstream.headers.get('content-length');
      if (contentLength) res.setHeader('Content-Length', contentLength);
      const contentRange = upstream.headers.get('content-range');
      if (contentRange) res.setHeader('Content-Range', contentRange);

      const reader = upstream.body.getReader();
      req.on('close', () => {
        void reader.cancel();
      });

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          res.write(Buffer.from(value));
        }
      }
      res.end();
    } catch {
      if (!res.headersSent) {
        res.status(502).json({ error: 'Audio stream failed.' });
      } else {
        res.end();
      }
    }
  });

  // Safe project source export as ZIP (excludes secrets, node_modules, dist, logs, and scratch assets)
  app.get('/api/export/project.zip', (_req, res) => {
    try {
      const rootDir = path.resolve(__dirname);
      const allowedRootFiles = [
        '.env.example',
        '.gitignore',
        'README.md',
        'bun.lock',
        'capacitor.config.json',
        'index.html',
        'metadata.json',
        'package.json',
        'server.ts',
        'tsconfig.json',
        'vite.config.ts',
      ];
      const allowedRootDirs = ['src', 'public', '.github'];
      const entries: ZipEntryInput[] = [];

      const addFileIfSafe = (absPath: string, relName: string) => {
        const resolved = path.resolve(absPath);
        if (!resolved.startsWith(rootDir + path.sep)) return;
        const stat = fs.lstatSync(resolved);
        if (stat.isSymbolicLink() || !stat.isFile()) return;
        if (stat.size > 5 * 1024 * 1024) return;
        const base = path.basename(resolved);
        if (base.startsWith('.env') && base !== '.env.example') return;
        if (base.endsWith('.log')) return;

        entries.push({
          name: relName.replace(/\\/g, '/'),
          data: fs.readFileSync(resolved),
          mtime: stat.mtime,
        });
      };

      const walkDir = (absDir: string, relDir: string) => {
        const resolvedDir = path.resolve(absDir);
        if (!resolvedDir.startsWith(rootDir + path.sep)) return;
        const dirItems = fs.readdirSync(resolvedDir, { withFileTypes: true });
        for (const item of dirItems) {
          if (item.isSymbolicLink()) continue;
          const nextRel = path.posix.join(relDir, item.name);
          if (
            nextRel === 'public/assets/aistudio' ||
            item.name === 'node_modules' ||
            item.name === 'dist' ||
            item.name === '.git' ||
            item.name === '.playwright-cli'
          ) {
            continue;
          }
          const nextAbs = path.join(resolvedDir, item.name);
          if (item.isDirectory()) {
            walkDir(nextAbs, nextRel);
          } else if (item.isFile()) {
            addFileIfSafe(nextAbs, nextRel);
          }
        }
      };

      for (const fileName of allowedRootFiles) {
        const target = path.join(rootDir, fileName);
        if (fs.existsSync(target)) {
          addFileIfSafe(target, fileName);
        }
      }

      for (const dirName of allowedRootDirs) {
        const targetDir = path.join(rootDir, dirName);
        if (fs.existsSync(targetDir)) {
          walkDir(targetDir, dirName);
        }
      }

      const zipBuf = createZipBuffer(entries);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="streampure-source.zip"');
      res.setHeader('Content-Length', String(zipBuf.length));
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).send(zipBuf);
    } catch {
      res.status(500).json({ error: 'Failed to package project source ZIP.' });
    }
  });

  if (!isProduction) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`StreamPure server listening on http://localhost:${PORT}`);
    // Non-blocking warm-up so initial Home & popular category searches respond immediately
    void Promise.allSettled([
      fetchYouTubeSearch('', 'All'),
      fetchYouTubeSearch('', 'Music'),
      fetchYouTubeSearch('', 'Tech'),
    ]);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
