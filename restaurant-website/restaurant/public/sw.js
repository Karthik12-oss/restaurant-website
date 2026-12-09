const CACHE = 'goodfood-v1';
const ASSETS = [
  '/',
  '/home.css',
  '/style.css',
  '/common.js',
  '/manifest.webmanifest',
  '/icon-192.png',
  '/icon-512.png',
  '/img/biryani.jpg',
  '/img/starters.jpg',
  '/img/rice.jpg',
  '/img/tiffin.jpg',
  '/img/other.jpg'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.pathname.startsWith('/api/') || url.pathname === '/events') {
    return;
  }
  e.respondWith(
    fetch(e.request)
      .then(res => {
        if (res.ok && url.origin === location.origin) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request))
  );
});

self.addEventListener('push', e => {
  let d = { title: 'New Order', body: 'Open Good Food Kitchen to view.', url: '/staff.html?owner' };
  try { if (e.data) d = { ...d, ...e.data.json() }; } catch {}
  e.waitUntil(
    self.registration.showNotification(d.title, {
      body: d.body,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      data: { url: d.url || '/staff.html?owner' }
    })
  );
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const target = e.notification.data?.url || '/staff.html?owner';
  e.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      for (const c of list) {
        if (c.url.includes('staff.html') && 'focus' in c) return c.focus();
      }
      return clients.openWindow(target);
    })
  );
});
