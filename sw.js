/* Service worker: เก็บหน้าเว็บไว้ในเครื่อง เปิดได้แม้ไม่มีอินเทอร์เน็ต (ข้อมูลยังส่งผ่าน Apps Script ตามปกติ) */
const CACHE = 'coop-v13';
const SHELL = ['./', 'index.html', 'admin.html', 'style.css', 'common.js', 'shop.js', 'admin.js', 'reports.js', 'xlsx.js', 'config.js', 'manifest.json', 'icon.svg'];
const CDN = ['https://cdn.jsdelivr.net/', 'https://unpkg.com/', 'https://fonts.googleapis.com/', 'https://fonts.gstatic.com/'];

self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;                                   // คำขอส่งข้อมูลไม่ยุ่ง
  const url = req.url;
  const sameOrigin = url.startsWith(self.location.origin);
  if (!sameOrigin && !CDN.some(c => url.startsWith(c))) return;       // Apps Script / Google ไม่เก็บ
  // ใช้ของในเครื่องก่อน แล้วอัปเดตเบื้องหลัง (เน็ตหลุดก็ยังเปิดได้)
  e.respondWith(caches.open(CACHE).then(async cache => {
    const hit = await cache.match(req, { ignoreSearch: sameOrigin });
    const net = fetch(req).then(res => { if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone()); return res; }).catch(() => null);
    return hit || (await net) || new Response('ออฟไลน์', { status: 503 });
  }));
});
