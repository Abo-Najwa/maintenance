'use strict';
/* يستقبل الإشعارات حتى والموقع مقفل. ما يخزن أي ملفات */

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

/* الآيفون يشترط عرض إشعار لكل رسالة توصل */
self.addEventListener('push', (e) => {
  let data = {};
  try { data = e.data.json(); } catch { /* رسالة بدون محتوى */ }
  e.waitUntil(self.registration.showNotification(data.title || 'صيانة العليان', {
    body: data.body || '',
    icon: 'icon-192.png',
    lang: 'ar',
    dir: 'rtl',
    tag: data.tag,
    data: { hash: data.url || '' },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const hash = e.notification.data?.hash || '';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const open = list.find((client) => client.url.startsWith(self.registration.scope));
    if (!open) return self.clients.openWindow(self.registration.scope + hash);
    open.postMessage({ hash });
    return open.focus();
  }));
});
