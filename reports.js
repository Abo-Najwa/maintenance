'use strict';
/* التقرير الشهري للمالك، وترتيب الفنيين (فني الشهر) */

const Reports = (() => {
  const monthOf = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
  const thisMonth = () => monthOf(Date.now());
  /* تقويم ميلادي وأرقام إنجليزية في كل اللغات */
  const monthName = (month) => new Intl.DateTimeFormat(`${LANG}-u-ca-gregory-nu-latn`, { month: 'long', year: 'numeric' })
    .format(new Date(`${month}-15T12:00:00`));
  let month = thisMonth();
  let hotel = '';

  const average = (list) => (list.length ? list.reduce((sum, t) => sum + t.closedAt - t.createdAt, 0) / list.length : 0);
  const closedIn = (tickets, m) => tickets.filter((t) => t.status === 'closed' && monthOf(t.closedAt) === m);

  /* المنجز ناقص 2 عن كل بلاغ انعاد فتحه، وعند التساوي الأسرع */
  function ranking(tickets, m) {
    return DB.data.users.filter((u) => u.role === 'technician').map((u) => {
      const theirs = tickets.filter((t) => t.assignedTo === u.id);
      const done = closedIn(theirs, m);
      const reopened = theirs.reduce((n, t) => n + t.history.filter((h) => h.raw.startsWith('أعيد فتح البلاغ') && monthOf(h.at) === m).length, 0);
      return { u, done: done.length, reopened, time: average(done), score: done.length - 2 * reopened };
    }).filter((r) => r.done || r.reopened).sort((a, b) => b.score - a.score || a.time - b.time);
  }

  function rankingCard(m, tickets = DB.data.tickets) {
    const list = ranking(tickets, m);
    const medal = (i) => (list[i].score > 0 ? ['🥇', '🥈', '🥉'][i] || '' : '');
    return `
      <section class="card" id="ranking">
        <h2>${tr('فني الشهر')} — ${esc(monthName(m))}</h2>
        ${table(['', tr('الفني'), tr('أنجز'), tr('انعاد فتحه'), tr('متوسط الإنجاز')], list.map((r, i) => ({
          cells: [medal(i) || String(i + 1), esc(r.u.name), r.done, r.reopened, r.done ? Dashboard.duration(r.time) : '—'],
        })), tr('ما فيه إنجازات هذا الشهر'))}
        <p class="hint">${tr('الترتيب: عدد المنجز، ويُخصم 2 عن كل بلاغ انعاد فتحه، وعند التساوي الأسرع.')}</p>
      </section>`;
  }

  /* ---------- التقرير ---------- */
  function body() {
    const tickets = DB.data.tickets.filter((t) => !hotel || t.hotel === hotel);
    const done = closedIn(tickets, month).sort((a, b) => b.closedAt - a.closedAt);
    const created = tickets.filter((t) => monthOf(t.createdAt) === month);
    const open = tickets.filter((t) => t.status !== 'closed');

    const categories = Object.entries(CATEGORIES)
      .map(([key, label]) => ({ label, n: done.filter((t) => t.category === key).length }))
      .filter((c) => c.n).sort((a, b) => b.n - a.n);

    const ofHotel = new Set(tickets.map((t) => t.id));
    const used = new Map();
    DB.data.vouchers.filter((v) => v.type === 'out' && v.date.startsWith(month) && (!hotel || ofHotel.has(v.ticketId)))
      .forEach((v) => v.lines.forEach((l) => used.set(l.itemId, round3((used.get(l.itemId) || 0) + l.qty))));

    /* أعمال فيها صور قبل وبعد أولاً */
    const showcase = done.filter((t) => t.closePhotos.length)
      .sort((a, b) => (b.photos.length > 0) - (a.photos.length > 0)).slice(0, 12);
    const figure = (path, label) => `<figure><img data-photo="${esc(path)}" alt="${label}"><figcaption>${label}</figcaption></figure>`;
    const number = (value, label) => `<div class="stat blue"><div><b>${value}</b><span>${label}</span></div></div>`;

    return `
      <section class="card report-cover">
        <h1>${tr('تقرير الصيانة الشهري')}</h1>
        <p>${esc(hotel ? tr(hotel) : tr('كل الفنادق'))} · ${esc(monthName(month))}</p>
      </section>
      <div class="stats">
        ${number(created.length, tr('بلاغات وردت'))}
        ${number(done.length, tr('بلاغات أنجزناها'))}
        ${number(open.length, tr('مفتوحة الآن'))}
        ${number(done.length ? Dashboard.duration(average(done)) : '—', tr('متوسط وقت الإنجاز'))}
      </div>
      ${hotel ? '' : `<section class="card"><h2>${tr('حسب الفندق')}</h2>${table([tr('الفندق'), tr('وردت'), tr('أنجزنا'), tr('مفتوحة الآن')], HOTELS.map((name) => ({
        cells: [esc(tr(name)), created.filter((t) => t.hotel === name).length, done.filter((t) => t.hotel === name).length, open.filter((t) => t.hotel === name).length],
      })))}</section>`}
      <section class="card"><h2>${tr('المنجز حسب التخصص')}</h2>${categories.length ? categories.map((c) => `
        <div class="hrow"><span class="name">${c.label}</span><span class="track"><span class="hbar" style="--w:${c.n / categories[0].n}"></span><b>${c.n}</b></span></div>`).join('')
        : `<div class="empty">${tr('لا توجد أعمال منجزة في هذه الفترة')}</div>`}</section>
      ${rankingCard(month, tickets)}
      <section class="card"><h2>${tr('المواد المصروفة')}</h2>${table([tr('المادة'), tr('الكمية')], [...used].sort((a, b) => b[1] - a[1]).map(([id, qty]) => ({
        cells: [esc(DB.item(id)?.name || tr('مادة محذوفة')), `${qty} ${esc(DB.item(id)?.unit || '')}`],
      })), tr('ما تم صرف مواد في هذه الفترة'))}</section>
      ${showcase.length ? `<section class="card"><h2>${tr('من أعمال الشهر')}</h2>${showcase.map((t) => {
        const pair = comparePair(t);
        return `
          <article class="work">
            <h3>#${t.no} · ${esc(t.hotel ? tr(t.hotel) : '—')} · ${esc(t.place === 'room' ? `${tr('غرفة')} ${t.room}` : t.room)} · ${CATEGORIES[t.category]}</h3>
            <p class="pre">${esc(t.resolution)}</p>
            <div class="pair">${t.photos.length ? figure(pair.before, tr('قبل')) : ''}${figure(pair.after, tr('بعد'))}</div>
          </article>`;
      }).join('')}</section>` : ''}`;
  }

  function page(user) {
    if (!['admin', 'manager'].includes(user.role)) return null;
    return {
      html: `
        ${pageHeader('printer', tr('التقرير الشهري'), tr('لوحة المدير / التقرير الشهري'), `<button class="btn primary no-print" id="print">${icon('printer')} ${tr('طباعة أو حفظ PDF')}</button>`)}
        <div class="filters no-print">
          <input type="month" id="month" value="${month}" aria-label="${tr('الشهر')}">
          <select id="report-hotel" aria-label="${tr('الفندق')}"><option value="">${tr('كل الفنادق')}</option>${hotelOptions(hotel)}</select>
        </div>
        <div id="report"></div>`,
      mount(root) {
        const el = $('#report', root);
        let photos = Promise.resolve();
        const draw = () => { el.innerHTML = body(); photos = loadPhotos(el); };
        $('#month', root).addEventListener('change', (e) => { month = e.target.value || thisMonth(); draw(); });
        $('#report-hotel', root).addEventListener('change', (e) => { hotel = e.target.value; draw(); });
        $('#print', root).addEventListener('click', async (e) => {
          const button = e.currentTarget;
          button.disabled = true;
          /* ننتظر الصور حتى ما تطلع فاضية في الطباعة */
          await photos;
          await Promise.all($$('img', el).map((img) => img.decode().catch(() => {})));
          button.disabled = false;
          window.print();
        });
        draw();
      },
    };
  }

  return { page, rankingCard, thisMonth };
})();
