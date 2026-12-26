'use strict';
/* صفحة النزيل: يفتحها من باركود الغرفة ويبلّغ بدون تسجيل دخول */

(() => {
  const code = new URLSearchParams(location.search).get('c') || '';
  const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'hms-guest' },
  });
  const CHOICES = [['ac', '❄️', 'المكيف'], ['plumbing', '🚿', 'الماء والسباكة'], ['electric', '💡', 'الكهرباء والإنارة'],
    ['electronics', '📺', 'التلفزيون'], ['carpentry', '🚪', 'الباب أو الأثاث'], ['general', '🛠️', 'شي ثاني']];
  const root = document.getElementById('guest');
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  document.title = tr('بلاغ نزيل');

  const shell = (content) => `<div class="guest-card">${langSelect()}${content}</div>`;
  const message = (icon, text) => { root.innerHTML = shell(`<div class="guest-done"><span>${icon}</span><p>${esc(text)}</p></div>`); };

  function failed(error) {
    const text = error?.message || '';
    if (/fetch|network|load failed/i.test(text)) return tr('تعذر الاتصال بالسيرفر، تأكد من الإنترنت');
    /* رسائل القاعدة المعروفة لها ترجمة، وغيرها ما يهم النزيل */
    const translated = trServer(text);
    return translated !== text || LANG === 'ar' && /[\u0621-\u064A]/.test(text) ? translated : tr('تعذر الإرسال، كلّم الاستقبال');
  }

  function form(room) {
    root.innerHTML = shell(`
      <h1>${esc(tr(room.hotel))}</h1>
      <p class="guest-room">${tr('غرفة')} ${esc(room.room)}</p>
      <form id="report">
        <h2>${tr('وش المشكلة؟')}</h2>
        <div class="guest-choices">${CHOICES.map(([key, sign, label]) => `
          <label><input type="radio" name="category" value="${key}" required><span><i>${sign}</i>${tr(label)}</span></label>`).join('')}</div>
        <label class="field"><span>${tr('تفاصيل (اختياري)')}</span><textarea name="note" rows="3" maxlength="300"></textarea></label>
        <p class="guest-error" role="alert" hidden></p>
        <button class="btn primary block" type="submit">${tr('إرسال البلاغ')}</button>
      </form>`);
    const element = document.getElementById('report');
    element.addEventListener('submit', async (e) => {
      e.preventDefault();
      const button = element.querySelector('[type=submit]');
      const problem = element.querySelector('.guest-error');
      button.disabled = true;
      problem.hidden = true;
      const data = new FormData(element);
      const { error } = await sb.rpc('guest_report', { p_code: code, p_category: data.get('category'), p_note: data.get('note').trim() });
      if (!error) return message('✅', tr('وصلنا بلاغك، وفريقنا بيتواصل معك'));
      problem.textContent = failed(error);
      problem.hidden = false;
      button.disabled = false;
    });
  }

  async function start() {
    message('⏳', tr('جاري التحميل...'));
    if (!code) return message('⚠️', tr('هذا الكود غير صالح'));
    const { data, error } = await sb.rpc('guest_room', { p_code: code });
    if (error) return message('⚠️', failed(error));
    if (!data) return message('⚠️', tr('هذا الكود غير صالح'));
    form(data);
  }

  start();
})();
