// Keeps the app usable with no reception. Code: network first. Songbook, loops and libraries: cache first.
const C = 'martelo-1';
const CORE = ['./', 'index.html', 'parser.js', 'chords.js', 'batucada.js', 'projeto.js', 'pdf.min.js', 'data/book.bin', 'data/loop80.bin', 'data/loop95.bin', 'manifest.webmanifest', 'icon-180.png'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => Promise.all(CORE.map(u => c.add(u).catch(() => {}))))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('martelo-') && x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  const font = /fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);
  if (e.request.method !== 'GET' || (u.origin !== location.origin && !font)) return;
  const save = r => { if (r.ok) { const k = r.clone(); caches.open(C).then(c => c.put(e.request, k)); } return r; };
  const hit = () => caches.match(e.request, { ignoreSearch: true });
  const fixed = font || /\/data\/loop|pdf\./.test(u.pathname);
  e.respondWith(fixed ? hit().then(r => r || fetch(e.request).then(save)) : fetch(e.request).then(save).catch(() => hit().then(r => r || Response.error())));
});
