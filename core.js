'use strict';
/* الأساسيات: الثوابت، الأيقونات، وأدوات الواجهة */

const ROLES = {
  admin: tr('مدير النظام'),
  manager: tr('مدير الصيانة'),
  supervisor: tr('مشرف الصيانة'),
  technician: tr('فني صيانة'),
  reception: tr('الاستقبال'),
  housekeeping: tr('هاوسكيبنق'),
  storekeeper: tr('أمين المستودع'),
};
const CATEGORIES = {
  electric: tr('كهرباء'),
  plumbing: tr('سباكة'),
  ac: tr('تكييف وتبريد'),
  carpentry: tr('نجارة وأثاث'),
  paint: tr('دهان'),
  electronics: tr('تلفزيون وإلكترونيات'),
  general: tr('صيانة عامة'),
};
const PRIORITIES = { normal: tr('عادي'), high: tr('مهم'), urgent: tr('عاجل') };
const STATUSES = { new: tr('جديد'), assigned: tr('موجّه للفني'), progress: tr('قيد التنفيذ'), closed: tr('مغلق') };
/* أسماء الفنادق: أضف أو عدّل من هنا */
const HOTELS = [
  'العليان قراند',
  'العليان الذهبي',
  'العليان أجياد',
  'العليان الحرم',
  'العليان الخليل',
  'العليان الماسي',
  'العليان الفضي',
  'العليان رويال',
];
const UNITS = ['حبة', 'متر', 'لتر', 'كيلو', 'كرتون', 'طقم', 'لفة'];

/* ---------- أدوات عامة ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const round3 = (n) => Math.round(Number(n) * 1000) / 1000;
const pad = (n) => String(n).padStart(2, '0');

function fmtDate(ts, withTime = true) {
  if (!ts) return '—';
  const d = new Date(ts);
  const day = `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`;
  return withTime ? `<span class="ltr">${day} ${pad(d.getHours())}:${pad(d.getMinutes())}</span>` : `<span class="ltr">${day}</span>`;
}

function todayInput() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const options = (map, selected) => Object.entries(map)
  .map(([v, label]) => `<option value="${esc(v)}"${v === selected ? ' selected' : ''}>${esc(label)}</option>`)
  .join('');

const hotelOptions = (selected) => HOTELS
  .map((h) => `<option value="${esc(h)}"${h === selected ? ' selected' : ''}>${esc(tr(h))}</option>`)
  .join('');

/* أدوار تتقيّد بفندق واحد لو انحدد لها (نفس القيد مطبق في القاعدة) */
const HOTEL_BOUND = ['reception', 'housekeeping', 'supervisor'];
const hotelOf = (user) => (HOTEL_BOUND.includes(user.role) ? user.hotel : '');

/* قائمة فيها فندق المستخدم وحده */
const onlyHotel = (name) => `<option value="${esc(name)}" selected>${esc(tr(name))}</option>`;

/* على الآيفون نفتح قائمة المشاركة لأن التنزيل المباشر ما يشتغل داخل التطبيق المثبت */
function downloadFile(name, blob) {
  const file = new File([blob], name, { type: blob.type });
  if (/iPhone|iPad|iPod/.test(navigator.userAgent) && navigator.canShare?.({ files: [file] })) {
    navigator.share({ files: [file] }).catch(() => {});
    return;
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

/* ---------- موقع رافع البلاغ وجهازه ---------- */
function getLocation() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve({ status: 'unavailable' });
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ status: 'ok', lat: coords.latitude, lng: coords.longitude, accuracy: Math.round(coords.accuracy) }),
      (err) => resolve({ status: err.code === 1 ? 'denied' : 'unavailable' }),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
    );
  });
}

/* رمز ثابت لكل متصفح: عنوان الشبكة (IP) ممكن يكون واحد لكل أجهزة الفندق */
function deviceId() {
  let id = localStorage.getItem('hms.device');
  if (!id) {
    id = Math.random().toString(36).slice(2, 10).toUpperCase();
    localStorage.setItem('hms.device', id);
  }
  return id;
}

function deviceName(agent = '') {
  if (!agent) return '—';
  const system = [[/iPhone/, tr('آيفون')], [/iPad/, tr('آيباد')], [/Android/, tr('أندرويد')], [/Windows/, tr('ويندوز')], [/Mac OS/, tr('ماك')], [/Linux/, tr('لينكس')]]
    .find(([pattern]) => pattern.test(agent))?.[1] || tr('جهاز غير معروف');
  const browser = [[/Edg(A|iOS)?\//, 'Edge'], [/SamsungBrowser/, tr('متصفح سامسونج')], [/CriOS|Chrome\//, 'Chrome'], [/FxiOS|Firefox\//, 'Firefox'], [/Safari\//, 'Safari']]
    .find(([pattern]) => pattern.test(agent))?.[1];
  return browser ? `${system} — ${browser}` : system;
}

/* ---------- الأيقونات ---------- */
const ICONS = {
  wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
  warehouse: '<path d="M22 8.35V20a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8.35A2 2 0 0 1 3.26 6.5l8-3.2a2 2 0 0 1 1.48 0l8 3.2A2 2 0 0 1 22 8.35Z"/><path d="M6 18h12"/><path d="M6 14h12"/><path d="M6 22V10h12v12"/>',
  home: '<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  list: '<path d="M8 6h13"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M3 6h.01"/><path d="M3 12h.01"/><path d="M3 18h.01"/>',
  box: '<path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>',
  stockIn: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
  stockOut: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>',
  clipboard: '<rect width="8" height="4" x="8" y="2" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
  history: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
  grid: '<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>',
  menu: '<path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  printer: '<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 14h12v8H6z"/>',
  alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.46 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  chart: '<path d="M3 3v18h18"/><path d="M8 17v-5"/><path d="M13 17V7"/><path d="M18 17v-8"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  send: '<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>',
  play: '<path d="M6 3l14 9-14 9z"/>',
};
const icon = (name) => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;

const isManager = (user) => ['admin', 'manager', 'supervisor'].includes(user.role);

function compressImage(file, max = 1280) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.72));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(`${tr('تعذر قراءة الصورة:')} ${file.name}`)); };
    img.src = url;
  });
}

/* ---------- عناصر الواجهة ---------- */
function toast(message, type = 'ok') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  $('#toasts').append(el);
  setTimeout(() => el.classList.add('out'), 3250);
  setTimeout(() => el.remove(), 3500);
}

/* صور الإقفال المرفوعة من الملفات ينتهي اسمها بـ -g */
const photoGrid = (ids) => `<div class="thumbs">${ids.map((id) => `<button type="button" class="thumb"><img data-photo="${esc(id)}" alt="${tr('صورة البلاغ')}">${/-g\.jpg$/.test(id) ? `<span class="flag">${tr('مو من كاميرا النظام')}</span>` : ''}</button>`).join('')}</div>`;

/* حقل رفع صور مع معاينة. يرجع دالة get تعطي الصور المضغوطة */
function photoPicker(container) {
  let list = [];
  let pending = Promise.resolve();
  container.innerHTML = `
    <label class="dropzone">${icon('camera')}<span>${tr('التقط أو اختر صور')}</span>
      <input type="file" accept="image/*" multiple class="sr-only">
    </label>
    <div class="thumbs"></div>`;
  const input = $('input', container);
  const thumbs = $('.thumbs', container);
  const dropzone = $('.dropzone', container);
  let working = 0;
  const draw = () => {
    thumbs.innerHTML = list.map(({ src }, i) => `
      <div class="shot">
        <div class="thumb"><img src="${src}" alt="${tr('معاينة')}"><button type="button" class="remove" data-i="${i}" aria-label="${tr('حذف الصورة')}">×</button></div>
        <button type="button" class="btn small mark" data-i="${i}">✎ ${tr('أشّر على العطل')}</button>
      </div>`).join('');
  };
  input.addEventListener('change', () => {
    const files = [...input.files];
    input.value = '';
    working++;
    dropzone.classList.add('busy');
    pending = pending.then(async () => {
      for (const file of files) {
        try {
          const src = await compressImage(file);
          list.push({ src, original: src, shapes: [] });
        }
        catch (err) { toast(err.message, 'error'); }
      }
      draw();
      dropzone.classList.toggle('busy', --working > 0);
    });
  });
  thumbs.addEventListener('click', async (e) => {
    const mark = e.target.closest('.mark');
    if (mark) {
      const entry = list[Number(mark.dataset.i)];
      const result = await annotate(entry.original, entry.shapes);
      if (!result) return;
      Object.assign(entry, { src: result.data, shapes: result.shapes });
      return draw();
    }
    const btn = e.target.closest('.remove');
    if (!btn) return;
    list = list.filter((_, i) => i !== Number(btn.dataset.i));
    draw();
  });
  return { async get() { await pending; return list.map((entry) => entry.src); } };
}

function closeModal() {
  closeTool();
  const overlay = $('#modal-root .overlay:not(.closing)');
  if (!overlay) return;
  overlay.classList.add('closing');
  overlay.inert = true;
  setTimeout(() => overlay.remove(), 180);
}

function openModal(title, body, { submitText = tr('حفظ'), onSubmit, onOpen } = {}) {
  const root = $('#modal-root');
  root.innerHTML = `
    <div class="overlay">
      <form class="modal" role="dialog" aria-modal="true">
        <header><h3>${esc(title)}</h3><button type="button" class="icon-btn" data-close aria-label="${tr('إغلاق')}">${icon('x')}</button></header>
        <div class="modal-body">${body}</div>
        <footer>
          <button class="btn primary" type="submit">${esc(submitText)}</button>
          <button class="btn" type="button" data-close>${tr('إلغاء')}</button>
        </footer>
      </form>
    </div>`;
  const form = $('form', root);
  const api = onOpen ? onOpen(form) : undefined;
  $$('[data-close]', root).forEach((b) => b.addEventListener('click', closeModal));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submit = $('[type=submit]', form);
    submit.disabled = true;
    try {
      await onSubmit(Object.fromEntries(new FormData(form)), api);
      closeModal();
      render();
    } catch (err) {
      toast(err.message, 'error');
      shake(form);
      submit.disabled = false;
    }
  });
}

/* ---------- قوالب مشتركة ---------- */
const pageHeader = (iconName, title, crumb, actions = '') => `
  <div class="page-header">
    <div class="page-title">${icon(iconName)}<div><h1>${esc(title)}</h1><small>${crumb}</small></div></div>
    <div class="actions">${actions}</div>
  </div>`;

const tile = (href, iconName, label) => `<a class="tile" href="${href}">${icon(iconName)}<span>${esc(label)}</span></a>`;

const stat = (href, label, value, tone, iconName) => `
  <a class="stat ${tone}" href="${href}"><div><b>${value}</b><span>${esc(label)}</span></div>${icon(iconName)}</a>`;

/* كل خلية تحمل عنوان عمودها حتى يتحول الجدول إلى بطاقات في الجوال */
function table(headers, rows, empty = tr('لا توجد بيانات')) {
  if (!rows.length) return `<div class="empty">${esc(empty)}</div>`;
  return `<div class="table-wrap"><table>
    <thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((r) => `<tr${r.href ? ` class="link" data-href="${r.href}" tabindex="0"` : ''}>${r.cells.map((c, i) => `<td data-label="${esc(headers[i].replace(/<[^>]+>/g, ''))}">${c}</td>`).join('')}</tr>`).join('')}</tbody>
  </table></div>`;
}
