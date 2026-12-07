import type { OfflineMediaKind, OfflineVideoMeta, VideoItem } from '../types/video';
import { apiUrl, hasCustomApiBase, isCapacitorNative } from './api';
import { resolveYouTubeStreamUrlsClient } from './youtubeClientFallback';

const DB_NAME = 'streampure_offline_db';
const DB_VERSION = 1;
const STORE_NAME = 'videos';

interface OfflineRecord extends OfflineVideoMeta {
  blob: Blob;
}

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this browser.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'videoId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open offline database.'));
  });
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 100) return `${Math.round(mb)} MB`;
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  const kb = bytes / 1024;
  return `${Math.max(1, Math.round(kb))} KB`;
}

export async function listOfflineVideos(): Promise<OfflineVideoMeta[]> {
  try {
    const db = await openOfflineDb();
    return await new Promise<OfflineVideoMeta[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const records = (req.result as OfflineRecord[]) || [];
        const metas: OfflineVideoMeta[] = records
          .map(({ blob: _blob, ...meta }) => meta)
          .sort((a, b) => b.downloadedAt - a.downloadedAt);
        resolve(metas);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function getOfflineVideoRecord(videoId: string): Promise<OfflineRecord | null> {
  try {
    const db = await openOfflineDb();
    return await new Promise<OfflineRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(videoId);
      req.onsuccess = () => resolve((req.result as OfflineRecord) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function saveOfflineVideoRecord(record: OfflineRecord): Promise<void> {
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(record);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function deleteOfflineVideoRecord(videoId: string): Promise<void> {
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.delete(videoId);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function clearAllOfflineVideos(): Promise<void> {
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.clear();
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

async function fetchStreamAsBlob(
  url: string,
  init?: RequestInit,
  onProgress?: (percent: number) => void,
  fallbackMime = 'video/mp4',
): Promise<Blob> {
  const res = await fetch(url, init);
  if (!res.ok) {
    let errDetail = `HTTP ${res.status}`;
    try {
      const data = (await res.clone().json()) as { error?: string };
      if (data?.error) errDetail = data.error;
    } catch {
      // Keep status error
    }
    throw new Error(errDetail);
  }

  const contentType = res.headers.get('content-type') || fallbackMime;
  if (contentType.includes('application/json')) {
    let errDetail = 'This stream cannot be downloaded directly.';
    try {
      const data = (await res.json()) as { error?: string };
      if (data?.error) errDetail = data.error;
    } catch {
      // Keep default message
    }
    throw new Error(errDetail);
  }
  const totalBytes = Number(res.headers.get('content-length') || 0);

  if (!res.body) {
    const blob = await res.blob();
    onProgress?.(100);
    return blob;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      loaded += value.byteLength;
      if (totalBytes > 0) {
        onProgress?.(Math.min(99, Math.round((loaded / totalBytes) * 100)));
      } else {
        // Progressive feedback when server pipes transcoded MP3 without Content-Length
        onProgress?.(Math.min(92, Math.max(15, Math.round(15 + Math.min(75, loaded / 32768)))));
      }
    }
  }

  onProgress?.(100);
  const blobParts = chunks.map((chunk) => new Uint8Array(chunk));
  return new Blob(blobParts, { type: contentType.split(';')[0] || fallbackMime });
}

export type OfflineDownloadResult =
  | { status: 'saved'; meta: OfflineVideoMeta; blob: Blob }
  | { status: 'youtube-restricted'; message: string }
  | { status: 'error'; message: string };

export interface DownloadMediaOptions {
  bitrateKbps?: '128' | '160' | '192' | '320';
  videoQuality?: 'original' | '360' | '480' | '720' | '1080';
  saveToDevice?: boolean;
}

export async function downloadMediaForOffline(
  video: VideoItem,
  mediaKind: OfflineMediaKind,
  qualityLabel: string,
  onProgress?: (percent: number) => void,
  options?: DownloadMediaOptions,
): Promise<OfflineDownloadResult> {
  const isYouTube = video.sourceType === 'youtube' || Boolean(video.youtubeId);
  const bitrate = options?.bitrateKbps || '192';
  const videoQuality = options?.videoQuality || 'original';
  const saveToDevice = options?.saveToDevice ?? true;

  try {
    onProgress?.(5);
    let blob: Blob;

    if (isYouTube) {
      const ytId = video.youtubeId || '';
      const ytParams = new URLSearchParams({
        id: ytId,
        format: mediaKind === 'audio' ? 'mp3' : 'video',
        bitrate,
        quality: videoQuality,
        title: video.title,
      });
      try {
        if (isCapacitorNative() && !hasCustomApiBase()) {
          const streams = await resolveYouTubeStreamUrlsClient(ytId);
          const directUrl = mediaKind === 'audio' ? streams?.audioUrl : streams?.muxedVideoUrl;
          if (!directUrl) {
            throw new Error('Could not resolve a direct YouTube stream on this device.');
          }
          blob = await fetchStreamAsBlob(
            directUrl,
            undefined,
            onProgress,
            mediaKind === 'audio' ? 'audio/mp4' : 'video/mp4',
          );
        } else {
          blob = await fetchStreamAsBlob(
            apiUrl(`/api/youtube/download?${ytParams.toString()}`),
            undefined,
            onProgress,
            mediaKind === 'audio' ? 'audio/mpeg' : 'video/mp4',
          );
        }
      } catch (err) {
        return {
          status: 'youtube-restricted',
          message:
            err instanceof Error
              ? err.message
              : 'YouTube restricts direct Video/MP3 downloads for this video.',
        };
      }
    } else if (mediaKind === 'audio') {
      if (video.videoUrl.startsWith('blob:')) {
        const localRes = await fetch(video.videoUrl);
        const localBlob = await localRes.blob();
        blob = await fetchStreamAsBlob(
          apiUrl(`/api/download/mp3?title=${encodeURIComponent(video.title)}&bitrate=${bitrate}`),
          {
            method: 'POST',
            headers: { 'Content-Type': localBlob.type || 'application/octet-stream' },
            body: localBlob,
          },
          onProgress,
          'audio/mpeg',
        );
      } else {
        const mp3Url = apiUrl(
          `/api/download/mp3?url=${encodeURIComponent(video.videoUrl)}&bitrate=${bitrate}&title=${encodeURIComponent(video.title)}`,
        );
        blob = await fetchStreamAsBlob(mp3Url, undefined, onProgress, 'audio/mpeg');
      }
    } else if (video.videoUrl.startsWith('blob:')) {
      blob = await fetchStreamAsBlob(video.videoUrl, undefined, onProgress, 'video/mp4');
    } else if (videoQuality === 'original') {
      const proxyUrl = apiUrl(`/api/offline/proxy?url=${encodeURIComponent(video.videoUrl)}`);
      blob = await fetchStreamAsBlob(proxyUrl, undefined, onProgress, 'video/mp4');
    } else {
      const vidUrl = apiUrl(
        `/api/download/video?url=${encodeURIComponent(video.videoUrl)}&quality=${videoQuality}&title=${encodeURIComponent(video.title)}`,
      );
      blob = await fetchStreamAsBlob(vidUrl, undefined, onProgress, 'video/mp4');
    }

    if (blob.size < 512) {
      return {
        status: 'error',
        message: 'Downloaded stream was empty or invalid.',
      };
    }

    const sanitizedVideo: VideoItem = {
      ...video,
      isLocalFile: false,
    };

    const resolvedQualityLabel =
      mediaKind === 'audio'
        ? `MP3 ${bitrate}K`
        : videoQuality === 'original'
          ? qualityLabel
          : `${videoQuality}p MP4`;

    const record: OfflineRecord = {
      videoId: video.id,
      video: sanitizedVideo,
      mediaKind,
      sizeBytes: blob.size,
      mimeType: blob.type || (mediaKind === 'audio' ? 'audio/mpeg' : 'video/mp4'),
      qualityLabel: resolvedQualityLabel,
      downloadedAt: Date.now(),
      blob,
    };

    // Save video streams to IndexedDB offline vault and trigger direct device download (SnapTube-style)
    if (mediaKind === 'video') {
      await saveOfflineVideoRecord(record);
      if (saveToDevice) {
        triggerDeviceFileDownload(
          blob,
          videoQuality === 'original' ? video.title : `${video.title}-${videoQuality}p`,
        );
      }
    } else {
      triggerDeviceFileDownload(blob, `${video.title}-${bitrate}k`);
    }

    const { blob: _b, ...meta } = record;
    return { status: 'saved', meta, blob };
  } catch (err) {
    return {
      status: 'error',
      message:
        err instanceof Error
          ? `Download failed (${err.message}).`
          : 'Download failed.',
    };
  }
}

export async function downloadVideoForOffline(
  video: VideoItem,
  qualityLabel: string,
  onProgress?: (percent: number) => void,
): Promise<OfflineDownloadResult> {
  return downloadMediaForOffline(video, 'video', qualityLabel, onProgress);
}

export function triggerDeviceFileDownload(blob: Blob, title: string): void {
  const safeBase =
    title
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'streampure-media';
  const ext = blob.type.includes('mpeg') || blob.type.includes('mp3')
    ? 'mp3'
    : blob.type.includes('webm')
      ? 'webm'
      : blob.type.includes('ogg')
        ? 'ogv'
        : 'mp4';

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeBase}.${ext}`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
