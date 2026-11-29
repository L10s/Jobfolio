const CACHE = 'jobfolio-v7';
const ASSETS = ['./', './index.html', './style.css', './config.js', './supabase.min.js', './lib.js', './sync-core.js', './cloud.js', './gmail.js', './ai.js', './app.js', './logo.jpg', './favicon.png', './manifest.webmanifest', './icon-192.png', './icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Network first so updates show up; fall back to cache when offline.
// Android share sheet -> POST with text and files. Keep everything in IndexedDB so nothing is lost even if the
// app cannot open (offline, signed out). The page picks the queue up and saves it to the inbox.
function idbQueue(item) {
  return new Promise((res, rej) => {
    const r = indexedDB.open('jobtrack', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files');
    r.onerror = () => rej(r.error);
    r.onsuccess = () => {
      const db = r.result, tx = db.transaction('files', 'readwrite'), st = tx.objectStore('files');
      const g = st.get('shares');
      g.onsuccess = () => { st.put((g.result || []).concat([item]), 'shares'); };
      tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error);
    };
  });
}
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method === 'POST' && /\/index\.html$|\/$/.test(u.pathname)) {
    e.respondWith((async () => {
      try {
        const fd = await e.request.formData();
        await idbQueue({ title: fd.get('title') || '', text: fd.get('text') || '', url: fd.get('url') || '', files: fd.getAll('files').filter((f) => f && f.size), at: Date.now() });
      } catch (err) { /* fall through to the app anyway */ }
      return Response.redirect('./index.html?shared=1', 303);
    })());
    return;
  }
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('./index.html')))
  );
});
