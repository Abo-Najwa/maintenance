'use strict';
/* إشعارات الجوال: تسجيل الجهاز، وبطاقة التفعيل في الصفحات الرئيسية */

const Push = (() => {
  /* مين يوصله إشعار: المشرفين والفنيين ورافعي البلاغات وأمين المستودع */
  const ROLES_NOTIFIED = ['admin', 'manager', 'supervisor', 'technician', 'reception', 'housekeeping', 'storekeeper'];
  let registration = null;
  let current = { state: '' };
  let key = '';

  const apple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installed = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const supported = () => Boolean(registration) && 'PushManager' in window && 'Notification' in window;
  const subscription = () => (registration?.pushManager ? registration.pushManager.getSubscription() : Promise.resolve(null));
  const isMine = async (sub) => unwrap(await sb.from('push_subscriptions').select('endpoint').eq('endpoint', sub.endpoint)).length > 0;
  const keyBytes = (text) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

  async function init() {
    if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) return;
    try {
      await navigator.serviceWorker.register('sw.js');
      registration = await navigator.serviceWorker.ready;
    } catch { registration = null; }
    /* الضغط على الإشعار والموقع مفتوح */
    navigator.serviceWorker.addEventListener('message', (e) => {
      if (e.data?.hash) location.hash = e.data.hash;
      sync();
    });
    refresh();
  }

  async function detect() {
    if (apple() && !installed()) return { state: 'install' };
    if (!supported()) return { state: 'unsupported' };
    if (Notification.permission === 'denied') return { state: 'denied' };
    try {
      const sub = await subscription();
      if (sub && await isMine(sub)) return { state: 'on' };
      /* نجيب المفتاح مسبقاً: الآيفون يشترط الاشتراك فور الضغط على الزر */
      if (!key) key = (await invoke('notify', { action: 'key' })).key;
      return { state: 'off', sub };
    } catch (err) {
      return { state: 'error', message: err.message };
    }
  }

  function markup() {
    const box = (text, buttons = '', tone = '') => `<div class="push-box ${tone}">${icon('bell')}<p>${text}</p>${buttons}</div>`;
    const button = (action, label, cls = '') => `<button type="button" class="btn small ${cls}" data-push="${action}">${label}</button>`;
    switch (current.state) {
      case 'install': return box(tr('عشان توصلك الإشعارات على الآيفون: افتح الموقع في Safari، واضغط زر المشاركة، ثم «إضافة إلى الشاشة الرئيسية»، وافتحه من الأيقونة.'));
      case 'off': return box(tr('فعّل الإشعارات على هذا الجهاز عشان يوصلك الجديد وأنت برّا النظام.'), button('enable', tr('فعّل الإشعارات'), 'primary'));
      case 'on': return box(tr('الإشعارات مفعّلة على هذا الجهاز.'), button('test', tr('إشعار تجريبي')) + button('disable', tr('إيقاف')), 'on');
      case 'denied': return box(tr('الإشعارات مرفوضة. فعّلها من إعدادات الجوال، ثم الإشعارات، ثم اختر النظام.'));
      case 'error': return box(`${tr('الإشعارات غير جاهزة:')} ${esc(current.message)}`);
      default: return '';
    }
  }

  const paint = () => $$('.push-slot').forEach((slot) => { slot.innerHTML = markup(); });

  async function refresh() {
    if (!DB.me) return;
    current = await detect();
    paint();
  }

  /* يضاف أعلى الصفحات الرئيسية */
  function mount(container, user) {
    if (!container || !ROLES_NOTIFIED.includes(user.role)) return;
    container.insertAdjacentHTML('afterbegin', `<div class="push-slot no-print">${markup()}</div>`);
    refresh();
  }

  async function enable() {
    const sub = current.sub || await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
    const { endpoint, keys } = sub.toJSON();
    await rpc('save_push_subscription', { p_endpoint: endpoint, p_p256dh: keys.p256dh, p_auth: keys.auth });
    toast(tr('تم تفعيل الإشعارات على هذا الجهاز'));
  }

  /* عند الإيقاف أو تسجيل الخروج. ما نلمس اشتراك مستخدم ثاني على نفس الجهاز */
  async function disable() {
    const sub = await subscription();
    if (!sub || !(await isMine(sub))) return;
    await rpc('remove_push_subscription', { p_endpoint: sub.endpoint });
    await sub.unsubscribe();
  }

  async function test() {
    const result = await invoke('notify', { action: 'test' });
    if (!result.sent) throw new Error(tr('تعذر الإرسال لهذا الجهاز{code}. أوقف الإشعارات وفعّلها من جديد', { code: result.failed.length ? ` (${result.failed.join(', ')})` : '' }));
    toast(tr('انرسل الإشعار، المفروض يوصلك الآن'));
  }

  document.addEventListener('click', async (e) => {
    const button = e.target.closest('[data-push]');
    if (!button) return;
    button.disabled = true;
    try {
      await ({ enable, disable, test })[button.dataset.push]();
    } catch (err) {
      toast(err.name === 'NotAllowedError' ? tr('ما سمحت بالإشعارات') : err.message, 'error');
    }
    button.disabled = false;
    refresh();
  });

  return { init, mount, disable, installed };
})();
