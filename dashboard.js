'use strict';
/* لوحة مدير الصيانة: وش انعمل خلال الفترة المختارة */

const Dashboard = (() => {
  const PERIODS = { today: tr('اليوم'), week: tr('آخر 7 أيام'), days30: tr('آخر 30 يوم'), month: tr('هذا الشهر'), custom: tr('فترة محددة') };
  let period = 'week';
  let custom = { from: '', to: '' };
  let preview = false;
  let hotel = '';
  let locked = ''; /* فندق المشرف المحدد له */

  /* ---------- التواريخ ---------- */
  const isoDay = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return isoDay(d); };
  const shortDay = (iso) => `${Number(iso.slice(8))}/${Number(iso.slice(5, 7))}`;

  function range() {
    const today = daysAgo(0);
    if (period === 'today') return { from: today, to: today };
    if (period === 'week') return { from: daysAgo(6), to: today };
    if (period === 'days30') return { from: daysAgo(29), to: today };
    if (period === 'month') return { from: `${today.slice(0, 8)}01`, to: today };
    const from = custom.from || daysAgo(6);
    const to = custom.to || today;
    return from <= to ? { from, to } : { from: to, to: from };
  }

  /* أيام الفترة، ثم تجميعها باليوم أو الأسبوع أو الشهر حسب طولها */
  function buckets({ from, to }) {
    const days = [];
    const d = new Date(`${to}T12:00:00`);
    for (let day = isoDay(d); day >= from && days.length < 3660; day = isoDay(d)) {
      days.unshift(day);
      d.setDate(d.getDate() - 1);
    }
    const size = days.length <= 31 ? 'day' : days.length <= 120 ? 'week' : 'month';
    const map = new Map();
    days.forEach((day, i) => {
      const key = size === 'day' ? day : size === 'week' ? Math.floor(i / 7) : day.slice(0, 7);
      if (!map.has(key)) {
        const label = size === 'month' ? `${Number(day.slice(5, 7))}/${day.slice(0, 4)}` : shortDay(day);
        const title = size === 'week' ? tr('أسبوع من {date}', { date: label }) : size === 'month' ? `${tr('شهر')} ${label}` : label;
        map.set(key, { label, title, days: new Set() });
      }
      map.get(key).days.add(day);
    });
    return [...map.values()];
  }

  function duration(ms) {
    const minutes = Math.round(ms / 60000);
    if (minutes < 60) return tr('{n} دقيقة', { n: minutes });
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return tr('{h} س {m} د', { h: hours, m: minutes % 60 });
    return tr('{d} يوم {h} س', { d: Math.floor(hours / 24), h: hours % 24 });
  }

  /* ---------- بيانات تجريبية للمعاينة فقط (لا تُحفظ) ---------- */
  function sampleData() {
    const kinds = [
      ['electric', tr('فني الكهرباء'), tr('لمبة LED 9 واط'), tr('تم تغيير اللمبة وفحص المفتاح')],
      ['plumbing', tr('فني السباكة'), tr('خلاط مغسلة'), tr('تم تغيير الخلاط وإيقاف التسريب')],
      ['ac', tr('فني التكييف'), tr('فلتر مكيف'), tr('تم تنظيف المكيف وتغيير الفلتر')],
      ['carpentry', tr('فني النجارة'), tr('مفصلة باب'), tr('تم تغيير المفصلة وضبط الباب')],
    ];
    const users = kinds.map(([specialty, name], i) => ({ id: `s${i}`, name, specialty, role: 'technician', active: true }));
    const items = kinds.map(([, , name], i) => ({ id: `si${i}`, name, unit: tr('حبة') }));
    const rooms = ['205', '112', '310', '408', '117', '502', '214', '205', '320'];
    const tickets = [];
    const vouchers = [];
    for (let i = 0; i < 46; i++) {
      const k = [2, 2, 1, 0, 2, 1, 3, 0][i % 8];
      const createdAt = Date.now() - ((i * 11) % 14) * 86400000 - (3 + (i % 9)) * 3600000;
      const closed = i % 9 !== 4;
      const t = {
        id: `st${i}`, no: 2000 + i, hotel: HOTELS[(i * 3) % HOTELS.length], place: 'room', room: rooms[(i * 5) % rooms.length], category: kinds[k][0], createdAt,
        status: closed ? 'closed' : 'assigned', assignedTo: `s${k}`,
        closedAt: closed ? createdAt + (20 + (i * 13) % 130) * 60000 : 0,
        resolution: closed ? kinds[k][3] : '', closePhotos: [],
      };
      tickets.push(t);
      if (closed && i % 3 === 0) vouchers.push({ ticketId: t.id, type: 'out', date: isoDay(t.closedAt), lines: [{ itemId: `si${k}`, qty: 1 + (i % 2) }] });
    }
    return { users, items, tickets, vouchers };
  }

  /* ---------- الرسوم ---------- */
  function niceStep(x) {
    const pow = 10 ** Math.floor(Math.log10(Math.max(x, 1)));
    return [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= x);
  }

  function trendChart(columns) {
    const max = Math.max(1, ...columns.flatMap((c) => [c.done, c.created]));
    const step = niceStep(max / 4);
    const top = Math.ceil(max / step) * step;
    const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);
    const every = Math.ceil(columns.length / 10);
    const bar = (value, cls) => `<span class="bar ${cls}" style="height:${(value / top) * 100}%"></span>`;
    return `
      <div class="legend"><span><i class="key done"></i>${tr('منجزة')}</span><span><i class="key new"></i>${tr('واردة')}</span></div>
      <div class="chart">
        <div class="y-axis">${ticks.map((v) => `<span style="bottom:${(v / top) * 100}%">${v}</span>`).join('')}</div>
        <div class="plot">
          ${ticks.map((v) => `<hr style="bottom:${(v / top) * 100}%">`).join('')}
          <div class="cols">${columns.map((c, i) => `
            <div class="col" tabindex="0" data-tip="${esc(tr('{title} — منجزة: {done} · واردة: {created}', c))}" aria-label="${esc(tr('{title} — منجزة: {done} · واردة: {created}', c))}">
              ${bar(c.done, 'done')}${bar(c.created, 'new')}
              ${i % every === 0 ? `<small>${c.label}</small>` : ''}
            </div>`).join('')}
          </div>
        </div>
        <div class="tip" role="status" hidden></div>
      </div>
      <details class="as-table"><summary>${tr('عرض الأرقام كجدول')}</summary>
        ${table([tr('الفترة'), tr('منجزة'), tr('واردة')], columns.map((c) => ({ cells: [esc(c.title), c.done, c.created] })))}
      </details>`;
  }

  function categoryBars(done) {
    const counts = Object.entries(CATEGORIES)
      .map(([key, label]) => ({ label, n: done.filter((t) => t.category === key).length }))
      .filter((c) => c.n)
      .sort((a, b) => b.n - a.n);
    if (!counts.length) return `<div class="empty">${tr('لا توجد أعمال منجزة في هذه الفترة')}</div>`;
    return counts.map((c) => `
      <div class="hrow">
        <span class="name">${c.label}</span>
        <span class="track"><span class="hbar" style="--w:${c.n / counts[0].n}"></span><b>${c.n}</b></span>
      </div>`).join('');
  }

  /* ---------- تصدير Excel ---------- */
  /* بلاغات الفترة (وردت أو انقفلت فيها) ومعها المفتوحة الحين */
  function exportReport() {
    const r = range();
    const inRange = (ts) => Boolean(ts) && isoDay(ts) >= r.from && isoDay(ts) <= r.to;
    const tickets = DB.data.tickets.filter((t) => !hotel || t.hotel === hotel);
    const list = tickets.filter((t) => t.status !== 'closed' || inRange(t.createdAt) || inRange(t.closedAt)).sort((a, b) => a.no - b.no);
    const used = new Map();
    const ofHotel = new Set(tickets.map((t) => t.id));
    DB.data.vouchers.filter((v) => v.type === 'out' && v.date >= r.from && v.date <= r.to && (!hotel || ofHotel.has(v.ticketId)))
      .forEach((v) => v.lines.forEach((l) => used.set(l.itemId, round3((used.get(l.itemId) || 0) + l.qty))));
    if (!list.length && !used.size) return toast(tr('ما فيه بيانات في هذه الفترة'), 'error');

    const who = (id) => (id ? DB.userName(id) : '');
    const sheets = [{
      name: tr('البلاغات'),
      head: [tr('رقم البلاغ'), tr('الفندق'), tr('الموقع'), tr('التخصص'), tr('الأولوية'), tr('الحالة'), tr('وصف المشكلة'), tr('المُبلّغ'), tr('الفني'),
        tr('وقت البلاغ'), tr('وقت الإقفال'), tr('المدة بالساعات'), tr('وش انعمل')],
      rows: list.map((t) => {
        const closed = t.status === 'closed';
        return [t.no, t.hotel ? tr(t.hotel) : '', t.place === 'room' ? `${tr('غرفة')} ${t.room}` : t.room, CATEGORIES[t.category], PRIORITIES[t.priority],
          STATUSES[t.status], t.description, who(t.createdBy), who(t.assignedTo), new Date(t.createdAt),
          closed ? new Date(t.closedAt) : '', closed ? Math.round((t.closedAt - t.createdAt) / 360000) / 10 : '', closed ? t.resolution : ''];
      }),
    }];
    if (!hotel) {
      sheets.push({
        name: tr('حسب الفندق'),
        head: [tr('الفندق'), tr('وردت'), tr('أنجزنا'), tr('مفتوحة الآن')],
        rows: HOTELS.map((name) => [tr(name),
          tickets.filter((t) => t.hotel === name && inRange(t.createdAt)).length,
          tickets.filter((t) => t.hotel === name && t.status === 'closed' && inRange(t.closedAt)).length,
          tickets.filter((t) => t.hotel === name && t.status !== 'closed').length]),
      });
    }
    sheets.push({
      name: tr('المواد المصروفة'),
      head: [tr('المادة'), tr('الكمية'), tr('الوحدة')],
      rows: [...used].sort((a, b) => b[1] - a[1]).map(([id, qty]) => [DB.item(id)?.name || tr('مادة محذوفة'), qty, DB.item(id)?.unit || '']),
    });
    Xlsx.download(`reports-${r.from}-to-${r.to}.xlsx`, sheets);
  }

  /* ---------- محتوى اللوحة ---------- */
  function body() {
    const hasReal = DB.data.tickets.some((t) => t.status === 'closed');
    const sample = preview && !hasReal;
    const src = sample ? sampleData() : DB.data;
    const r = range();
    const inRange = (ts) => Boolean(ts) && isoDay(ts) >= r.from && isoDay(ts) <= r.to;
    const tickets = src.tickets.filter((t) => !hotel || t.hotel === hotel);
    const done = tickets.filter((t) => t.status === 'closed' && inRange(t.closedAt)).sort((a, b) => b.closedAt - a.closedAt);
    const created = tickets.filter((t) => inRange(t.createdAt));
    const open = tickets.filter((t) => t.status !== 'closed');
    const late = open.filter((t) => Date.now() - t.createdAt > 86400000);
    const average = (list) => (list.length ? duration(list.reduce((sum, t) => sum + t.closedAt - t.createdAt, 0) / list.length) : '—');
    const userName = (id) => src.users.find((u) => u.id === id)?.name || '—';
    const place = (t) => esc(t.place === 'room' ? `${tr('غرفة')} ${t.room}` : t.room);
    const link = (href) => (sample ? '#/dashboard' : href);
    const low = sample ? [] : DB.data.items.filter((i) => i.qty <= i.min);

    const cols = buckets(r).map((b) => ({
      ...b,
      done: done.filter((t) => b.days.has(isoDay(t.closedAt))).length,
      created: created.filter((t) => b.days.has(isoDay(t.createdAt))).length,
    }));

    const techs = src.users
      .filter((u) => u.role === 'technician')
      .map((u) => ({ u, done: done.filter((t) => t.assignedTo === u.id), open: open.filter((t) => t.assignedTo === u.id).length }))
      .filter((x) => x.u.active || x.done.length || x.open)
      .sort((a, b) => b.done.length - a.done.length);
    const topDone = Math.max(1, ...techs.map((x) => x.done.length));

    const places = new Map();
    created.forEach((t) => {
      const key = `${t.hotel}|${t.place}|${t.room}`;
      if (!places.has(key)) places.set(key, { t, n: 0, cats: new Set() });
      const p = places.get(key);
      p.n++;
      p.cats.add(CATEGORIES[t.category]);
    });
    const repeated = [...places.values()].filter((p) => p.n > 1).sort((a, b) => b.n - a.n).slice(0, 5);

    const byHotel = HOTELS.map((name) => ({
      name,
      created: created.filter((t) => t.hotel === name).length,
      done: done.filter((t) => t.hotel === name).length,
      open: open.filter((t) => t.hotel === name).length,
    }));

    /* عند اختيار فندق نحسب المواد المصروفة على بلاغاته فقط */
    const ofHotel = new Set(tickets.map((t) => t.id));
    const used = new Map();
    src.vouchers.filter((v) => v.type === 'out' && v.date >= r.from && v.date <= r.to && (!hotel || ofHotel.has(v.ticketId)))
      .forEach((v) => v.lines.forEach((l) => used.set(l.itemId, round3((used.get(l.itemId) || 0) + l.qty))));

    const notice = sample
      ? `<div class="banner"><span>${tr('هذي أرقام تجريبية للمعاينة فقط، وما تنحفظ في النظام.')}</span> <button type="button" class="btn small" data-preview="off">${tr('رجوع للبيانات الحقيقية')}</button></div>`
      : !hasReal
        ? `<div class="banner no-print"><span>${tr('ما فيه بلاغات مقفلة إلى الآن.')}</span> <button type="button" class="btn small" data-preview="on">${tr('شوف شكل اللوحة ببيانات تجريبية')}</button></div>`
        : '';

    return `
      ${notice}
      <p class="period">${tr('الفترة: {from} إلى {to}', { from: `<span class="ltr">${esc(r.from)}</span>`, to: `<span class="ltr">${esc(r.to)}</span>` })} · ${esc(hotel ? tr(hotel) : tr('كل الفنادق'))}</p>
      <div class="stats">
        ${stat(link('#/tickets/list/closed'), tr('بلاغات أنجزناها'), done.length, 'green', 'check')}
        ${stat(link('#/tickets/list'), tr('بلاغات وردت'), created.length, 'blue', 'bell')}
        ${stat(link('#/tickets/list'), `${tr('مفتوحة الآن')}${late.length ? ` (${late.length} ${tr('أكثر من يوم)')}` : ''}`, open.length, late.length ? 'red' : 'amber', 'alert')}
        ${stat(link('#/tickets/list/closed'), tr('متوسط وقت الإنجاز'), average(done), 'blue', 'clock')}
      </div>

      ${low.length ? `<section class="card" id="low-stock"><h2>${tr('مواد تحتاج طلب')} (${low.length})</h2>${table([tr('الرمز'), tr('المادة'), tr('الرصيد'), tr('حد الطلب')], low.map((i) => ({
        href: `#/store/item/${i.id}`, cells: [esc(i.code), esc(i.name), `<span class="badge s-new">${i.qty} ${esc(i.unit)}</span>`, i.min],
      })))}</section>` : ''}

      ${r.from !== r.to ? `<section class="card"><h2>${tr('البلاغات المنجزة والواردة')}</h2>${trendChart(cols)}</section>` : ''}

      ${hotel ? '' : `<section class="card" id="by-hotel"><h2>${tr('حسب الفندق')}</h2>${table([tr('الفندق'), tr('وردت'), tr('أنجزنا'), tr('مفتوحة الآن')], byHotel.map((h) => ({
        cells: [esc(tr(h.name)), h.created, h.done, h.open],
      })))}</section>`}

      <div class="grid2">
        <section class="card"><h2>${tr('المنجز حسب التخصص')}</h2>${categoryBars(done)}</section>
        <section class="card"><h2>${tr('مواقع تكررت أعطالها')}</h2>${table([tr('الفندق'), tr('الموقع'), tr('عدد البلاغات'), tr('التخصص')], repeated.map((p) => ({
          cells: [esc(p.t.hotel ? tr(p.t.hotel) : '—'), place(p.t), p.n, [...p.cats].join(tr('، '))],
        })), tr('ما فيه موقع تكرر في هذه الفترة'))}</section>
      </div>

      <section class="card"><h2>${tr('أداء الفنيين')}</h2>${table([tr('الفني'), tr('التخصص'), tr('أنجز'), tr('عنده مفتوح الآن'), tr('متوسط الإنجاز')], techs.map((x) => ({
        cells: [esc(x.u.name), CATEGORIES[x.u.specialty] || '—',
          `<span class="meter"><span class="track"><span class="hbar" style="--w:${x.done.length / topDone}"></span><b>${x.done.length}</b></span></span>`,
          x.open, average(x.done)],
      })), tr('لا يوجد فنيين'))}</section>

      <section class="card"><h2>${tr('سجل الأعمال المنجزة')} (${done.length})</h2>${table(
        [tr('رقم البلاغ'), tr('الفندق'), tr('الموقع'), tr('التخصص'), tr('الفني'), tr('وش انعمل'), tr('المدة'), tr('وقت الإقفال'), tr('صور الإقفال')],
        done.map((t) => ({
          href: sample ? '' : `#/tickets/view/${t.id}`,
          cells: [`<b>#${t.no}</b>`, esc(t.hotel ? tr(t.hotel) : '—'), place(t), CATEGORIES[t.category], esc(userName(t.assignedTo)),
            `<span class="wide">${esc(t.resolution)}</span>`, duration(t.closedAt - t.createdAt), fmtDate(t.closedAt),
            t.closePhotos.length ? `<div class="mini">${photoGrid(t.closePhotos.slice(0, 3))}</div>` : '—'],
        })),
        tr('لا توجد أعمال منجزة في هذه الفترة'),
      )}</section>

      <section class="card"><h2>${hotel ? tr('المواد المصروفة على بلاغات الفندق') : tr('المواد المصروفة')}</h2>${table([tr('المادة'), tr('الكمية')], [...used].sort((a, b) => b[1] - a[1]).map(([id, qty]) => {
        const item = src.items.find((i) => i.id === id);
        return { cells: [esc(item?.name || tr('مادة محذوفة')), `${qty} ${esc(item?.unit || '')}`] };
      }), tr('ما تم صرف مواد في هذه الفترة'))}</section>`;
  }

  /* تلميح يظهر فوق العمود عند المرور أو التركيز بلوحة المفاتيح */
  function bindChart(root) {
    const chart = $('.chart', root);
    if (!chart) return;
    const tip = $('.tip', chart);
    const show = (col) => {
      tip.textContent = col.dataset.tip;
      tip.hidden = false;
      const box = chart.getBoundingClientRect();
      const c = col.getBoundingClientRect();
      const half = tip.offsetWidth / 2;
      tip.style.left = `${Math.min(box.width - half, Math.max(half, c.left - box.left + c.width / 2))}px`;
    };
    $$('.col', chart).forEach((col) => {
      ['pointerenter', 'focus'].forEach((type) => col.addEventListener(type, () => show(col)));
      ['pointerleave', 'blur'].forEach((type) => col.addEventListener(type, () => { tip.hidden = true; }));
    });
  }

  function home(user) {
    const mine = hotelOf(user);
    if (mine) hotel = mine;
    else if (locked) hotel = '';
    locked = mine;
    const excel = ['admin', 'manager'].includes(user.role)
      ? `<a class="btn no-print" href="#/dashboard/report">${icon('printer')} ${tr('التقرير الشهري')}</a><button class="btn no-print" id="excel">${icon('stockIn')} ${tr('تصدير Excel')}</button>` : '';
    return {
      html: `
        ${pageHeader('chart', tr('لوحة مدير الصيانة'), tr('وش اشتغلنا'), `<a class="btn no-print" href="#/tickets/techs">${icon('users')} ${tr('الفنيين')}</a>${excel}<button class="btn no-print" id="print">${icon('printer')} ${tr('طباعة التقرير')}</button>`)}
        <div class="filters periods no-print">
          ${Object.entries(PERIODS).map(([key, label]) => `<button type="button" class="chip${key === period ? ' active' : ''}" data-period="${key}" aria-pressed="${key === period}">${label}</button>`).join('')}
          <span class="custom"${period === 'custom' ? '' : ' hidden'}>
            <label>${tr('من')} <input type="date" name="from" value="${esc(custom.from)}"></label>
            <label>${tr('إلى')} <input type="date" name="to" value="${esc(custom.to)}"></label>
          </span>
          <select id="dash-hotel" aria-label="${tr('الفندق')}"${mine ? ' disabled' : ''}>${mine ? onlyHotel(mine) : `<option value="">${tr('كل الفنادق')}</option>${hotelOptions(hotel)}`}</select>
        </div>
        <div id="dash-body"></div>`,
      mount(root) {
        const el = $('#dash-body', root);
        const draw = () => {
          el.innerHTML = body();
          loadPhotos(el);
          bindChart(el);
        };
        const redraw = () => { draw(); animateIn(el); countUp(el); };

        $('#dash-hotel', root).addEventListener('change', (e) => {
          hotel = e.target.value;
          redraw();
        });
        $$('[data-period]', root).forEach((chip) => chip.addEventListener('click', () => {
          if (chip.dataset.period === 'custom' && period !== 'custom') {
            custom = range();
            $$('.custom input', root).forEach((input) => { input.value = custom[input.name]; });
          }
          period = chip.dataset.period;
          $$('[data-period]', root).forEach((c) => {
            c.classList.toggle('active', c === chip);
            c.setAttribute('aria-pressed', c === chip);
          });
          $('.custom', root).hidden = period !== 'custom';
          redraw();
        }));
        $$('.custom input', root).forEach((input) => input.addEventListener('change', () => {
          custom = { ...custom, [input.name]: input.value };
          redraw();
        }));
        el.addEventListener('click', (e) => {
          const button = e.target.closest('[data-preview]');
          if (!button) return;
          preview = button.dataset.preview === 'on';
          redraw();
        });
        $('#excel', root)?.addEventListener('click', exportReport);
        $('#print', root).addEventListener('click', () => window.print());
        draw();
      },
    };
  }

  return {
    key: 'dashboard',
    title: tr('لوحة المدير'),
    icon: 'chart',
    color: '#675bc8',
    roles: ['admin', 'manager', 'supervisor'],
    duration,
    menu: (user) => [
      { page: '', label: tr('لوحة المتابعة'), icon: 'chart' },
      ...(['admin', 'manager'].includes(user.role) ? [{ page: 'report', label: tr('التقرير الشهري'), icon: 'printer' }] : []),
    ],
    pages: { '': home, report: (user) => Reports.page(user) },
  };
})();
