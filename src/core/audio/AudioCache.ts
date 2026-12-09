import { logLocalError } from '../diagnostics/ErrorRingBuffer';

export const AUDIO_CACHE_NAME = 'hadaleng-audio-v1';

export function extractAudioUrls(items: any[]): string[] {
  const set = new Set<string>();
  const scan = (obj: any) => {
    if (!obj || typeof obj !== 'object') return;
    if (typeof obj.audioEnHash === 'string' && obj.audioEnHash) set.add(`/audio/${obj.audioEnHash}`);
    if (typeof obj.audioSoHash === 'string' && obj.audioSoHash) set.add(`/audio/${obj.audioSoHash}`);
    if (typeof obj.audioStreetHash === 'string' && obj.audioStreetHash) set.add(`/audio/${obj.audioStreetHash}`);
    if (typeof obj.audioBookHash === 'string' && obj.audioBookHash) set.add(`/audio/${obj.audioBookHash}`);
    if (Array.isArray(obj)) obj.forEach(scan);
    else Object.values(obj).forEach(scan);
  };
  scan(items);
  return Array.from(set);
}

export async function isPackCached(items: any[]): Promise<boolean> {
  if (typeof window !== 'undefined' && (window as any).Capacitor?.isNativePlatform?.()) return true;
  if (typeof caches === 'undefined') return false;
  const urls = extractAudioUrls(items);
  if (urls.length === 0) return false;
  try {
    const cache = await caches.open(AUDIO_CACHE_NAME);
    const checks = await Promise.all(urls.map((u) => cache.match(u)));
    return checks.every(Boolean);
  } catch {
    return false;
  }
}

export async function cachePackAudio(
  items: any[],
  onProgress?: (done: number, total: number) => void
): Promise<boolean> {
  if (typeof caches === 'undefined') return false;
  const urls = extractAudioUrls(items);
  const cache = await caches.open(AUDIO_CACHE_NAME);

  let done = 0;
  const BATCH = 4;
  try {
    for (let i = 0; i < urls.length; i += BATCH) {
      const slice = urls.slice(i, i + BATCH);
      await Promise.all(
        slice.map(async (url) => {
          const hit = await cache.match(url);
          if (!hit) {
            const res = await fetch(url);
            if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
            await cache.put(url, res);
          }
          done += 1;
          onProgress?.(done, urls.length);
        })
      );
    }
    return true;
  } catch (e) {
    logLocalError('AudioCache.cachePackAudio', e);
    return false;
  }
}

export async function evictPackAudio(items: any[]): Promise<void> {
  if (typeof caches === 'undefined') return;
  const urls = extractAudioUrls(items);
  const cache = await caches.open(AUDIO_CACHE_NAME);
  await Promise.all(urls.map((u) => cache.delete(u)));
}
