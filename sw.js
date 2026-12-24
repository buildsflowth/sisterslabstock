// Service Worker: เธ—เธณเนเธซเนเธ•เธดเธ”เธ•เธฑเนเธเน€เธเนเธเนเธญเธเนเธ”เน เน€เธเธดเธ”เธซเธเนเธฒเนเธญเธเนเธ”เนเน€เธฃเนเธง/เน€เธเธดเธ”เนเธ”เนเนเธกเนเน€เธเนเธ•เธซเธฅเธธเธ”เธเธฑเนเธงเธเธฃเธฒเธง เนเธฅเธฐเธฃเธฑเธเธเธฒเธฃเนเธเนเธเน€เธ•เธทเธญเธ (Web Push)
// เธเนเธญเธกเธนเธฅเธชเธ•เนเธญเธ (/api/...) เธเธฐเธ”เธถเธเธเธฒเธเน€เธเธดเธฃเนเธเน€เธงเธญเธฃเนเน€เธชเธกเธญ เนเธกเนเน€เธเนเธเนเธเธ
const VERSION = 'v22';
const SHELL = `shell-${VERSION}`;
const CDN = `cdn-${VERSION}`;
const SHELL_FILES = ['./', './index.html', './config.js', './assets/app.css', './assets/app.js', './assets/pro.css', './assets/pro.js', './assets/guide.js', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png', './icons/favicon-32.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== SHELL && k !== CDN).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (/\.supabase\.co$/.test(url.hostname)) return;            // API เธเธ Supabase: เนเธกเนเนเธเธ
  if (url.origin === self.location.origin) {
    if (url.pathname.includes('/api/')) return;               // เธเนเธญเธกเธนเธฅเธเธฃเธดเธ: เนเธกเนเนเธเธ
    // เธซเธเนเธฒเนเธญเธ: เนเธเนเธเธญเธเนเธซเธกเนเธเธฒเธเน€เธเธดเธฃเนเธเน€เธงเธญเธฃเนเธเนเธญเธ เธ–เนเธฒเธญเธญเธเนเธฅเธเนเนเธเนเธเธญเธเนเธเนเธเธ
    // cache:'no-cache' = ถามเซิร์ฟเวอร์ทุกครั้ง ไม่ใช้แคช HTTP ของเบราว์เซอร์ (github.io แคชไว้ 10 นาที ทำให้ไม่เห็นเวอร์ชันใหม่)
    // เน็ตช้าหรือค้างเกิน 4 วินาที (เช่น iOS เพิ่งเปิดแอปกลับมา) → เปิดจากของที่เก็บไว้ก่อน ไม่ปล่อยให้หน้าว่าง
    const net = fetch(new Request(req.url, { cache: 'no-cache', credentials: 'same-origin' })).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(SHELL).then(c => c.put(req, copy)); }
      return res;
    });
    const cached = () => caches.match(req, { ignoreSearch: true }).then(r => r || (req.mode === 'navigate' ? caches.match('./') : undefined));
    const late = new Promise(ok => setTimeout(ok, 4000)).then(cached).then(r => r || net);
    e.waitUntil(net.catch(() => {}));
    e.respondWith(Promise.race([net, late]).catch(() => cached().then(r => r || Response.error())));
    return;
  }

  // เนเธฅเธเธฃเธฒเธฃเธตเธเธฒเธ CDN / เธเธญเธเธ•เน / เนเธฅเนเธเน: เนเธเนเนเธเธเธเนเธญเธ (เน€เธงเธญเธฃเนเธเธฑเธเธ–เธนเธเธฅเนเธญเธเนเธงเนเนเธ URL)
  if (/cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com|fonts\.(googleapis|gstatic)\.com|i\.postimg\.cc/.test(url.hostname)) {
    e.respondWith(caches.open(CDN).then(c => c.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok || res.type === 'opaque') c.put(req, res.clone());
      return res;
    }))));
  }
});

// ---- Web Push: เนเธชเธ”เธเธเธฒเธฃเนเธเนเธเน€เธ•เธทเธญเธเนเธกเนเธเธดเธ”เนเธญเธเธญเธขเธนเน ----
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { title: e.data ? e.data.text() : '' }; }
  const title = d.title || 'SistersLabStock';
  e.waitUntil(self.registration.showNotification(title, {
    body: d.body || '', tag: d.tag || 'stock', renotify: true,
    icon: 'icons/icon-192.png', badge: 'icons/favicon-32.png',
    data: { link: d.link || '#/dashboard', tenant: d.tenant || '' },
  }));
});

// เนเธ•เธฐเธเธฒเธฃเนเธเนเธเน€เธ•เธทเธญเธ โ’ เน€เธเธดเธ”เนเธญเธ (เธซเธฃเธทเธญเธชเธฅเธฑเธเนเธเธซเธเนเธฒเธ•เนเธฒเธเธ—เธตเนเน€เธเธดเธ”เธญเธขเธนเน) เธ—เธตเนเธซเธเนเธฒเธ—เธตเนเน€เธเธตเนเธขเธงเธเนเธญเธ
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const d = e.notification.data || {};
  const base = new URL('./', self.registration.scope);
  if (d.tenant) base.searchParams.set('shop', d.tenant);
  const target = base.href + (d.link || '#/dashboard');
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) {
      if (c.url.startsWith(self.registration.scope) && 'focus' in c) { c.postMessage({ type: 'open-link', link: d.link || '#/dashboard' }); return c.focus(); }
    }
    return self.clients.openWindow(target);
  }));
});
