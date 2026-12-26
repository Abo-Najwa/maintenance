'use strict';
/* تسجيل الدخول، شاشة التطبيقات، الإعدادات، والتنقل بين الصفحات */

const APPS = [Dashboard, Warehouse, Tickets];
const appsFor = (user) => APPS.filter((a) => a.roles.includes(user.role));

/* خلفية الخطوط والنقاط الخفيفة */
const NETWORK_BG = `
  <svg class="network" viewBox="0 0 1200 700" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <g stroke="currentColor" fill="none"><path d="M40 190 150 90 M40 190 230 290 M1120 20 1180 70 1070 95 1020 10 M110 610 150 625 90 700 M520 240 560 330 650 360"/></g>
    <g fill="currentColor"><circle cx="40" cy="190" r="4"/><circle cx="150" cy="90" r="4"/><circle cx="1070" cy="95" r="3"/><circle cx="1180" cy="70" r="3"/><circle cx="110" cy="610" r="5"/><circle cx="150" cy="625" r="3"/><circle cx="330" cy="610" r="4"/><circle cx="270" cy="470" r="3"/></g>
  </svg>`;

/* ---------- تسجيل الدخول ---------- */
function renderLogin() {
  $('#root').innerHTML = `
    <main class="login">
      ${NETWORK_BG}
      <form class="login-card" id="login">
        ${langSelect()}
        <div class="logo">${icon('wrench')}</div>
        <h1>${tr('نظام صيانة الفندق')}</h1>
        <p>${tr('سجّل دخولك للمتابعة')}</p>
        <label class="field"><span>${tr('اسم المستخدم أو الإيميل')}</span><input name="username" required autocomplete="username" autocapitalize="off" dir="ltr"></label>
        <label class="field"><span>${tr('كلمة المرور')}</span><input name="password" type="password" required autocomplete="current-password" dir="ltr"></label>
        <label class="check"><input type="checkbox" name="keep"${Push.installed() || keeping() ? ' checked' : ''}> ${tr('تذكرني على هذا الجهاز')}</label>
        <button class="btn primary block" type="submit">${tr('دخول')}</button>
      </form>
    </main>`;
  const form = $('#login');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submit = $('[type=submit]', form);
    submit.disabled = true;
    submit.textContent = tr('جاري الدخول...');
    try {
      setKeeping(form.elements.keep.checked);
      const user = await signIn(form.elements.username.value, form.elements.password.value);
      startLive();
      /* لو جاء من إشعار نوديه لنفس البلاغ */
      const start = /^#\/(tickets\/view\/|tickets\/guests|store\/item\/)/.test(location.hash) ? location.hash : user.role === 'manager' ? '#/dashboard' : '#/apps';
      if (location.hash === start) render();
      else location.hash = start;
    } catch (err) {
      toast(err.message, 'error');
      shake(form);
      submit.disabled = false;
      submit.textContent = tr('دخول');
    }
  });
}

async function logout() {
  closeModal();
  await Push.disable().catch(() => {}); /* ما توصله إشعارات بعد الخروج */
  await signOut();
  if (location.hash) location.hash = '';
  else render();
}

const roleLine = (user) => `${ROLES[user.role]}${hotelOf(user) ? ` · ${esc(tr(hotelOf(user)))}` : ''}`;
const guestNotice = (user) => {
  const n = Guests.pending(user).length;
  return n ? `<a class="notice" href="#/tickets/guests">${icon('bell')} ${tr('طلبات من النزلاء')} <i>${n}</i></a>` : '';
};

/* ---------- شاشة التطبيقات ---------- */
function renderLauncher(user) {
  $('#root').innerHTML = `
    <main class="launcher">
      ${NETWORK_BG}
      <header>
        <div class="who"><span class="avatar">${esc(user.name[0])}</span><div><b>${esc(user.name)}</b><small>${roleLine(user)}</small></div></div>
        <div class="actions">
          ${guestNotice(user)}
          ${langSelect()}
          ${user.role === 'admin' ? `<a class="btn" href="#/settings">${icon('settings')} ${tr('الإعدادات')}</a>` : ''}
          <button class="btn" id="logout">${icon('logout')} ${tr('خروج')}</button>
        </div>
      </header>
      <section>
        <h1>${tr('التطبيقات المتاحة لك')}</h1>
        <div class="apps">
          ${appsFor(user).map((a) => `
            <a class="app-card" href="#/${a.key}">
              <span class="app-icon" style="background:${a.color}">${icon(a.icon)}</span>
              <span>${a.title}</span>
            </a>`).join('')}
        </div>
      </section>
    </main>`;
  $('#logout').addEventListener('click', logout);
  Push.mount($('.launcher section'), user);
}

/* ---------- الإعدادات (للمدير) ---------- */
function userModal(target) {
  openModal(target ? tr('تعديل مستخدم') : tr('إضافة مستخدم'), `
    <label class="field"><span>${tr('الاسم')}</span><input name="name" required maxlength="60" value="${esc(target?.name)}"></label>
    <div class="row">
      <label class="field"><span>${tr('اسم المستخدم')}</span><input name="username" required pattern="[A-Za-z0-9._\\-]{3,30}" title="${tr('حروف إنجليزية وأرقام، 3 على الأقل')}" dir="ltr" autocomplete="off" value="${esc(target?.username)}"${target ? ' readonly' : ''}></label>
      <label class="field"><span>${target ? tr('كلمة مرور جديدة (اختياري)') : tr('كلمة المرور')}</span><input name="password"${target ? '' : ' required'} minlength="6" maxlength="40" dir="ltr" autocomplete="off"></label>
    </div>
    <div class="row">
      <label class="field"><span>${tr('الدور')}</span><select name="role">${options(ROLES, target?.role || 'technician')}</select></label>
      <label class="field"><span>${tr('تخصص الفني')}</span><select name="specialty">${options(CATEGORIES, target?.specialty)}</select></label>
    </div>
    ${DB.data.hotelAccounts ? `<label class="field"><span>${tr('الفندق')}</span><select name="hotel">
      <option value="">${tr('اختر الفندق...')}</option><option value="*"${target && !target.hotel ? ' selected' : ''}>${tr('كل الفنادق')}</option>${hotelOptions(target?.hotel)}</select></label>` : ''}
    ${target ? `<label class="check"><input type="checkbox" name="active"${target.active ? ' checked' : ''}> ${tr('الحساب مفعّل')}</label>` : ''}`, {
    onOpen: (form) => {
      const sync = () => {
        const role = form.elements.role.value;
        form.elements.specialty.disabled = role !== 'technician';
        const hotel = form.elements.hotel;
        if (!hotel) return;
        hotel.disabled = !HOTEL_BOUND.includes(role) && role !== 'technician';
        /* الاستقبال والهاوسكيبنق لازم تختار لهم بنفسك، حتى ما ينفتح لهم الكل بالغلط */
        hotel.required = ['reception', 'housekeeping'].includes(role);
      };
      form.elements.role.addEventListener('change', sync);
      sync();
    },
    onSubmit: async (v) => {
      const name = v.name.trim();
      if (!name) throw new Error(tr('عبّئ الاسم'));
      const fields = { full_name: name, role: v.role, specialty: v.role === 'technician' ? v.specialty : null };
      const place = DB.data.hotelAccounts ? { hotel: v.hotel && v.hotel !== '*' ? v.hotel : null } : {};
      if (target) {
        await save(async () => {
          await updateRow('profiles', target.id, { ...fields, ...place, active: v.active === 'on' });
          if (v.password) await manageUser({ action: 'password', id: target.id, password: v.password });
        });
        toast(tr('تم الحفظ'));
      } else {
        const saved = await save(() => createAccount({ username: v.username.trim().toLowerCase(), password: v.password, ...fields }, place.hotel));
        if (saved) toast(tr('تمت إضافة المستخدم'));
      }
    },
  });
}

function exportData() {
  downloadFile(`data-${todayInput()}.json`, new Blob([JSON.stringify(DB.data, null, 1)], { type: 'application/json' }));
}

const Settings = {
  key: 'settings',
  title: tr('الإعدادات'),
  roles: ['admin'],
  menu: () => [{ page: '', label: tr('المستخدمين والنظام'), icon: 'users' }],
  pages: {
    '': () => ({
      html: `
        ${pageHeader('settings', tr('الإعدادات'), tr('الرئيسية / الإعدادات'), `<button class="btn primary" id="add-user">${icon('plus')} ${tr('إضافة مستخدم')}</button>`)}
        <section class="card">
          <h2>${tr('المستخدمين')}</h2>
          ${table([tr('الاسم'), tr('اسم المستخدم'), tr('الدور'), tr('التخصص'), tr('الفندق'), tr('الحالة'), ''], DB.data.users.map((u) => ({
            cells: [esc(u.name), `<span class="ltr">${esc(u.username)}</span>`, ROLES[u.role], CATEGORIES[u.specialty] || '—',
              esc(u.hotel ? tr(u.hotel) : tr('كل الفنادق')),
              `<span class="badge ${u.active ? 's-closed' : 's-new'}">${u.active ? tr('مفعّل') : tr('موقوف')}</span>`,
              `<button class="btn small" data-edit="${u.id}">${tr('تعديل')}</button>`],
          })))}
        </section>
        <section class="card">
          <h2>${tr('البيانات')}</h2>
          <p class="hint">${tr('البيانات محفوظة في Supabase. تقدر تنزل نسخة منها (بدون الصور).')}</p>
          <button class="btn" id="export">${icon('stockIn')} ${tr('تنزيل نسخة من البيانات')}</button>
        </section>`,
      mount(root) {
        $('#add-user', root).addEventListener('click', () => userModal());
        $$('[data-edit]', root).forEach((b) => b.addEventListener('click', () => userModal(DB.user(b.dataset.edit))));
        $('#export', root).addEventListener('click', exportData);
      },
    }),
  },
};

/* ---------- هيكل الصفحة الداخلية ---------- */
function renderApp(user, app, pageKey, param) {
  const page = app.pages[pageKey]?.(user, param);
  if (!page) { location.replace(`#/${app.key}`); return false; }
  const menu = app.menu(user);
  const current = menu.find((m) => m.page === pageKey || m.also?.includes(pageKey))
    || menu.find((m) => (pageKey === 'view' && m.page === 'list') || (pageKey === 'item' && m.page === 'items'));
  const newCount = isManager(user) ? DB.data.tickets.filter((t) => t.status === 'new').length : 0;

  $('#root').innerHTML = `
    <div class="shell">
      <aside class="sidebar">
        <a class="brand" href="#/apps">${icon('wrench')}<div><b>${tr('صيانة الفندق')}</b><small>${app.title}</small></div></a>
        <nav>
          ${menu.map((m) => `
            <a href="#/${app.key}${m.page ? `/${m.page}` : ''}" class="${m === current ? 'active' : ''}">
              ${icon(m.icon)}<span>${m.label}</span>${m.badge ? `<i>${m.badge}</i>` : ''}
            </a>`).join('')}
          <hr>
          ${appsFor(user).filter((a) => a.key !== app.key).map((a) => `<a href="#/${a.key}">${icon(a.icon)}<span>${a.title}</span></a>`).join('')}
          <a href="#/apps">${icon('grid')}<span>${tr('التطبيقات')}</span></a>
        </nav>
      </aside>
      <div class="backdrop"></div>
      <div class="main">
        <header class="topbar">
          <button class="icon-btn menu-btn" id="menu" aria-label="${tr('القائمة')}">${icon('menu')}</button>
          <div class="spacer"></div>
          ${newCount ? `<a class="notice" href="#/tickets/list/new">${icon('bell')} ${tr('بلاغات بانتظار التوجيه')} <i>${newCount}</i></a>` : ''}
          ${guestNotice(user)}
          ${langSelect()}
          <div class="who"><span class="avatar">${esc(user.name[0])}</span><div><b>${esc(user.name)}</b><small>${roleLine(user)}</small></div></div>
          <button class="icon-btn" id="logout" aria-label="${tr('تسجيل الخروج')}" title="${tr('تسجيل الخروج')}">${icon('logout')}</button>
        </header>
        <div class="content" id="content">${page.html}</div>
      </div>
    </div>`;

  $('#logout').addEventListener('click', logout);
  const shell = $('.shell');
  $('#menu').addEventListener('click', () => shell.classList.toggle('open'));
  $('.backdrop').addEventListener('click', () => shell.classList.remove('open'));
  $$('.sidebar a').forEach((a) => a.addEventListener('click', () => shell.classList.remove('open')));
  page.mount?.($('#content'));
  if (!pageKey && app !== Settings) Push.mount($('#content'), user);
  return true;
}

let lastView = '';
let lastApp = '';

function render() {
  const user = currentUser();
  const view = user ? `${user.id}|${location.hash}` : 'login';
  const fresh = view !== lastView;
  lastView = view;

  const [key = 'apps', page = '', param] = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (!user || key === 'apps') {
    lastApp = '';
    if (user) renderLauncher(user);
    else renderLogin();
    if (fresh) animateIn($(user ? '.launcher' : '.login'));
    return;
  }
  const app = [...APPS, Settings].find((a) => a.key === key);
  if (!app || !app.roles.includes(user.role)) return location.replace('#/apps');
  if (!renderApp(user, app, page, param) || !fresh) return;
  animateIn($('#content'));
  countUp($('#content'));
  if (lastApp !== app.key) animateIn($('.shell'), 'enter-shell');
  lastApp = app.key;
}

/* ---------- أحداث عامة ---------- */
window.addEventListener('hashchange', () => { closeModal(); window.scrollTo(0, 0); render(); refresh(); });

/* صفوف الجداول القابلة للضغط */
function openRow(e) {
  if (e.target.closest('a, button, input, select, label')) return;
  const row = e.target.closest('tr[data-href]');
  if (row) location.hash = row.dataset.href;
}
document.addEventListener('click', openRow);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') openRow(e);
  if (e.key === 'Escape') { $('#lightbox').hidden = true; if (!closeTool()) closeModal(); }
});

/* تكبير الصور */
document.addEventListener('click', (e) => {
  const img = e.target.closest('.thumb') && !e.target.closest('.remove') && $('img', e.target.closest('.thumb'));
  if (img && img.src) {
    $('#lightbox img').src = img.src;
    $('#lightbox').hidden = false;
  }
});
$('#lightbox').addEventListener('click', () => { $('#lightbox').hidden = true; });

/* تحديث من السيرفر. ما نعيد الرسم والمستخدم يكتب حتى لا يضيع كلامه */
let lastSync = 0;
async function sync() {
  if (!DB.me) return;
  lastSync = Date.now();
  const before = new Set(DB.data.tickets.map((t) => t.id));
  const beforeGuests = new Set(DB.data.guests.map((g) => g.id));
  let changed;
  try { changed = await DB.load(); } catch { return; }
  if (!changed || !DB.me) return;
  const user = currentUser();
  if (!user) return logout(); /* الحساب توقف */
  if (isManager(user) && DB.data.tickets.some((t) => !before.has(t.id) && t.createdBy !== user.id)) toast(tr('وصل بلاغ صيانة جديد 🔔'));
  if (Guests.pending(user).some((g) => !beforeGuests.has(g.id))) toast(tr('وصل طلب من نزيل 🔔'));
  const busy = $('#modal-root .overlay:not(.closing)') || $('#ticket-form, #voucher-form') || document.activeElement?.matches('input, textarea, select');
  if (!busy) render();
}
/* عند التنقل أو الرجوع للتبويب نحدث لو مر وقت كافي */
const refresh = () => { if (Date.now() - lastSync > 10000) sync(); };
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });

async function boot() {
  $('#root').innerHTML = `<main class="loading" role="status">${tr('جاري التحميل...')}</main>`;
  Push.init();
  const { data: { session } } = await sb.auth.getSession();
  if (session) {
    DB.me = session.user.id;
    try {
      await DB.load();
      if (currentUser()) startLive();
      else await signOut();
    } catch (err) {
      toast(err.message, 'error');
      await signOut();
    }
  }
  render();
}

boot();
