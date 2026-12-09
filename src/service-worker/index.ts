/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />

import { self } from '$app/service-worker';
import { version } from '$app/env';
import { immutable, assets, prerendered } from '$app/manifest';
import { resolve } from '$app/paths';

const SHELL_CACHE = `hadaleng-shell-${version}`;
const AUDIO_CACHE = 'hadaleng-audio-v1';

// Precache app shell, SVGs, and JSON — exclude /audio/ so users control data usage
const SHELL_ASSETS = [
  ...immutable.map((a) => resolve(a.path as any)),
  ...prerendered.map((p) => resolve(p.path as any)),
  ...assets.map((a) => resolve(a.path as any)).filter((p) => !p.startsWith('/audio/'))
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then(async (keys) => {
      for (const key of keys) {
        if (key !== SHELL_CACHE && key !== AUDIO_CACHE) {
          await caches.delete(key);
        }
      }
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith('/audio/')) {
    event.respondWith(
      caches.open(AUDIO_CACHE).then(async (cache) => {
        const cached = await cache.match(event.request);
        if (cached) return cached;
        const fresh = await fetch(event.request);
        if (fresh.ok) cache.put(event.request, fresh.clone());
        return fresh;
      })
    );
    return;
  }

  if (url.pathname.startsWith('/data/')) {
    event.respondWith(
      fetch(event.request)
        .then(async (fresh) => {
          const cache = await caches.open(SHELL_CACHE);
          if (fresh.ok) cache.put(event.request, fresh.clone());
          return fresh;
        })
        .catch(() => caches.match(event.request) as Promise<Response>)
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request))
  );
});
