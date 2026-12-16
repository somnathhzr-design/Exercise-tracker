// sw.js — the "service worker": a small script the browser keeps beside the app.
// It sits between the app and the network, like a caching layer in front of a table.
// Its only job here is to keep a copy of the app's OWN files, so the Home Screen app
// still opens with no signal (for example in a gym basement).
//
// Rule used: "network first". When online, the latest files are fetched and the copy
// is refreshed, so updates you publish show up on the next open. When offline (or the
// network is too slow), the saved copy is used. Your workout data is NOT here: it stays
// in the SQLite database in IndexedDB, which this file never touches.
//
// Change CACHE_VERSION whenever the list of files below changes.

const CACHE_VERSION = 'workout-tracker-v7';
const APP_FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/style.css',
  'icons/apple-touch-icon.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'js/app.js',
  'js/backup.js',
  'js/catch-up.js',
  'js/charts.js',
  'js/day-status.js',
  'js/icons.js',
  'js/ui.js',
  'js/theme.js',
  'js/units.js',
  'js/update-check.js',
  'js/version.js',
  'js/data/exceptions-data.js',
  'js/data/library-data.js',
  'js/data/log-data.js',
  'js/data/plan-data.js',
  'js/data/progress-data.js',
  'js/data/swap-data.js',
  'js/data/user-data.js',
  'js/db/db.js',
  'js/db/schema.js',
  'js/db/storage.js',
  'js/tabs/backup.js',
  'js/tabs/calendar.js',
  'js/tabs/progress.js',
  'js/tabs/sessions.js',
  'js/tabs/today.js',
  'js/tabs/user.js',
  'js/tabs/weekly-plan.js',
  'vendor/lucide/sprite.svg',
  'vendor/lucide/tags.json',
  'vendor/sql.js/sql-wasm.js',
  'vendor/sql.js/sql-wasm.wasm',
];
const NETWORK_WAIT_MS = 3000;   // after this, use the saved copy instead of waiting

// Install: save a copy of every app file
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_VERSION).then((c) => c.addAll(APP_FILES)).then(() => self.skipWaiting()));
});

// Activate: delete copies saved by older versions of this file
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Every file request: try the network first, fall back to the saved copy
self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/version.json')) return;   // the update check must always reach the server
  event.respondWith(networkFirst(req));
});

async function networkFirst(req) {
  const cache = await caches.open(CACHE_VERSION);
  // 'no-cache' = always ask the server if the file changed, never trust the browser's own copy
  const fromNetwork = fetch(req, { cache: 'no-cache' }).then((res) => {
    if (res.ok) cache.put(req, res.clone());
    return res;
  });
  const timeout = new Promise((resolve) => setTimeout(resolve, NETWORK_WAIT_MS, null));
  try {
    const res = await Promise.race([fromNetwork, timeout]);
    if (res) return res;
  } catch { /* offline: fall through to the saved copy */ }
  const saved = await cache.match(req, { ignoreSearch: true });
  return saved || fromNetwork;   // nothing saved: keep waiting for the network
}
