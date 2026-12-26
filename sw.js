'use strict';
/* يستقبل الإشعارات حتى والموقع مقفل. ما يخزن أي ملفات */
importScripts('lang.js');

const CATEGORY_NAMES = {
  electric: 'كهرباء', plumbing: 'سباكة', ac: 'تكييف وتبريد', carpentry: 'نجارة وأثاث',
  paint: 'دهان', electronics: 'تلفزيون وإلكترونيات', general: 'صيانة عامة',
};
const TITLES = { new: 'بلاغ جديد', assigned: 'بلاغ موجّه لك', closed: 'تم إنجاز البلاغ', test: 'إشعار تجريبي', low_stock: 'وصلت حد الطلب', vacant: 'الغرفة صارت فاضية', guest: 'بلاغ من نزيل' };

/* اللغة اللي اختارها صاحب الجوال */
async function savedLanguage() {
  try {
    const saved = await (await caches.open('hms-lang')).match('lang');
    return saved ? await saved.text() : 'ar';
  } catch { return 'ar'; }
}

/* نكتب العنوان والنص من بيانات البلاغ. لو ما وصلت نعرض النص العربي الجاهز */
function compose(message, lang) {
  const info = message.info;
  if (!info || !TITLES[info.event]) return message;
  const word = (text) => tr(text, null, lang);
  if (info.event === 'test') return { title: word(TITLES.test), body: word('الإشعارات شغّالة على هذا الجهاز') };
  if (info.event === 'low_stock') {
    return {
      title: `${word(TITLES.low_stock)}: ${info.name}`,
      body: tr('المتبقي {qty} {unit} — حد الطلب {min}', { qty: info.qty, unit: word(info.unit), min: info.min }, lang),
    };
  }
  const urgent = info.urgent && info.event !== 'closed' ? `${word('عاجل')}: ` : '';
  const place = info.place === 'room' ? `${word('غرفة')} ${info.room}` : info.room;
  return {
    title: info.event === 'guest' ? word(TITLES.guest) : `${urgent}${word(TITLES[info.event])} #${info.no}`,
    body: [info.hotel && word(info.hotel), place, word(CATEGORY_NAMES[info.category])].filter(Boolean).join(' — '),
  };
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

/* الآيفون يشترط عرض إشعار لكل رسالة توصل */
self.addEventListener('push', (e) => {
  let data = {};
  try { data = e.data.json(); } catch { /* رسالة بدون محتوى */ }
  e.waitUntil(savedLanguage().then((lang) => {
    const text = compose(data, lang);
    return self.registration.showNotification(text.title || 'صيانة العليان', {
      body: text.body || '',
      icon: 'icon-192.png',
      lang,
      dir: lang === 'en' || lang === 'hi' ? 'ltr' : 'rtl',
      tag: data.tag,
      data: { hash: data.url || '' },
    });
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
