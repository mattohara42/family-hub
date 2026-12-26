/**
 * Family Hub — Service Worker
 * Strategy: network-first for app shell (edits show immediately; cache is
 * offline fallback only), network-only for all external APIs.
 */

const CACHE_VERSION = 'fh-1783821658408';
const CACHE_NAME    = `family-hub-${CACHE_VERSION}`;

// Tactile's fonts (~184 KB) are pre-cached: it's the default theme. Glass and
// Paper fonts (fonts/inter-tight, newsreader-*, ibm-plex-sans) are not: the
// fetch handler runtime-caches them on first use. The Pond Chimes screensaver (pond/index.html + pond/vendor/Tone.js,
// ~426 KB) is deliberately not: only the pond screensaver mode loads it, and
// the fetch handler runtime-caches it on first use, so one run keeps it
// available offline.
const APP_SHELL = [
  '/family-hub.html',
  '/hub-theme.css',
  '/home-view.css',
  '/home-view.js',
  '/ha-voice.js',
  '/family-hub.css',
  '/family-hub.js',
  '/config.js',
  '/favicon.svg',
  '/manifest.json',
  '/icon-192.png',
  '/icon-512.png',
  '/fonts/fraunces-roman.woff2',
  '/fonts/fraunces-italic.woff2',
  '/fonts/hanken-grotesk.woff2',
];

// ── Install: pre-cache app shell ──────────────────────────────
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

// ── Activate: delete old caches ───────────────────────────────
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(k => k.startsWith('family-hub-') && k !== CACHE_NAME)
            .map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

// ── Fetch: network-first for same-origin, passthrough for external ──
self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);

  // Pass through non-GET and all cross-origin requests (APIs, Firebase, Google)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(request)
      .then(response => {
        // Network succeeded — update cache and return fresh response
        if (response.ok) {
          caches.open(CACHE_NAME)
            .then(cache => cache.put(request, response.clone()));
          return response;
        }
        // Server error (e.g. mid-deploy 5xx) — prefer the cached copy
        return caches.match(request).then(cached => cached || response);
      })
      .catch(() => caches.match(request)) // Offline fallback
  );
});
