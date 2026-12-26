'use strict';
/* تطبيق بلاغات الصيانة
   دورة البلاغ: جديد ← موجّه للفني ← قيد التنفيذ ← مغلق (الإقفال يتطلب صورة) */

const Tickets = (() => {
  const canCreate = (u) => isManager(u) || ['reception', 'housekeeping'].includes(u.role);
  const canWork = (u, t) => isManager(u) || (u.role === 'technician' && t.assignedTo === u.id);

  function visible(u) {
    const all = DB.data.tickets;
    if (isManager(u)) return all;
    if (u.role === 'technician') return all.filter((t) => t.assignedTo === u.id);
    return all.filter((t) => t.dept === u.role);
  }

  const rank = { urgent: 0, high: 1, normal: 2 };
  const sorted = (list) => [...list].sort((a, b) =>
    (a.status === 'closed') - (b.status === 'closed')
    || (a.status === 'closed' ? 0 : rank[a.priority] - rank[b.priority])
    || b.createdAt - a.createdAt);

  const place = (t) => (t.place === 'room' ? `${tr('غرفة')} ${t.room}` : t.room);
  const badge = (t) => `<span class="badge s-${t.status}">${STATUSES[t.status]}</span>`;
  const priority = (t) => `<span class="badge p-${t.priority}">${PRIORITIES[t.priority]}</span>`;
  const OCCUPANCY = { occupied: tr('فيها نزيل'), vacant: tr('فاضية') };
  const occupancy = (t) => (t.occupancy && t.status !== 'closed' ? `<span class="occupancy ${t.occupancy}">${OCCUPANCY[t.occupancy]}</span>` : '');
  /* حقول حالة الغرفة، في البلاغ الجديد وفي نافذة التعديل */
  const visitFields = (t) => `
    <div class="field full"><span>${tr('حالة الغرفة (اختياري)')}</span>
      <div class="segmented">
        ${Object.entries({ '': tr('غير محدد'), ...OCCUPANCY }).map(([k, v]) => `<label><input type="radio" name="occupancy" value="${k}"${k === (t?.occupancy || '') ? ' checked' : ''}><span>${v}</span></label>`).join('')}
      </div>
    </div>
    <label class="field full"><span>${tr('وقت الدخول المناسب (اختياري)')}</span><input name="visit_time" maxlength="60" value="${esc(t?.visitTime)}" placeholder="${tr('مثال: بعد الساعة 2 الظهر')}"></label>`;

  const ticketTable = (list, empty) => table(
    [tr('رقم البلاغ'), tr('الفندق'), tr('الموقع'), tr('التخصص'), tr('الأولوية'), tr('الحالة'), tr('الفني'), tr('التاريخ')],
    list.map((t) => ({
      href: `#/tickets/view/${t.id}`,
      cells: [`<b>#${t.no}</b>`, esc(t.hotel ? tr(t.hotel) : '—'), `${esc(place(t))}${occupancy(t)}`, CATEGORIES[t.category], priority(t), badge(t),
        esc(t.assignedTo ? DB.userName(t.assignedTo) : '—'), fmtDate(t.createdAt)],
    })),
    empty,
  );

  /* ---------- الصفحات ---------- */
  function home(user) {
    const list = visible(user);
    const count = (s) => list.filter((t) => t.status === s).length;
    const open = sorted(list.filter((t) => t.status !== 'closed'));
    return {
      html: `
        ${pageHeader('wrench', tr('بلاغات الصيانة'), `${tr('أهلاً')} ${esc(user.name)}`)}
        <div class="stats">
          ${stat('#/tickets/list/new', tr('بلاغات جديدة'), count('new'), 'red', 'bell')}
          ${stat('#/tickets/list/assigned', tr('موجّهة للفني'), count('assigned'), 'amber', 'send')}
          ${stat('#/tickets/list/progress', tr('قيد التنفيذ'), count('progress'), 'blue', 'clock')}
          ${stat('#/tickets/list/closed', tr('مغلقة'), count('closed'), 'green', 'check')}
        </div>
        ${!DB.data.extras && ['admin', 'manager'].includes(user.role)
          ? `<div class="banner"><span>${tr('خريطة الغرف وبلاغات النزلاء تحتاج تشغيل ملف {file} في Supabase', { file: '07_rooms_guests.sql' })}</span></div>` : ''}
        <div class="tiles">
          ${canCreate(user) ? tile('#/tickets/new', 'plus', tr('بلاغ جديد')) : ''}
          ${DB.data.extras && Rooms.canSee(user) ? tile('#/tickets/map', 'grid', tr('خريطة الغرف')) : ''}
          ${DB.data.extras && Guests.canHandle(user) ? tile('#/tickets/guests', 'bell', tr('بلاغات النزلاء')) : ''}
          ${tile('#/tickets/list', 'list', user.role === 'technician' ? tr('مهامي') : tr('كل البلاغات'))}
          ${isManager(user) ? tile('#/store/new-out', 'stockOut', tr('صرف مواد')) : ''}
          ${isManager(user) ? tile('#/tickets/techs', 'users', tr('الفنيين')) : ''}
        </div>
        <section class="card">
          <h2>${user.role === 'technician' ? tr('مهامي المفتوحة') : tr('البلاغات المفتوحة')}</h2>
          ${ticketTable(open.slice(0, 10), tr('لا توجد بلاغات مفتوحة 👌'))}
        </section>`,
    };
  }

  function listPage(user, filter) {
    const status = STATUSES[filter] ? filter : '';
    const list = visible(user);
    const chips = [['', tr('الكل')], ...Object.entries(STATUSES)].map(([key, label]) => {
      const n = key ? list.filter((t) => t.status === key).length : list.length;
      return `<a class="chip ${key === status ? 'active' : ''}" href="#/tickets/list${key ? `/${key}` : ''}">${label} <i>${n}</i></a>`;
    }).join('');
    return {
      html: `
        ${pageHeader('list', user.role === 'technician' ? tr('مهامي') : tr('البلاغات'), tr('بلاغات الصيانة / القائمة'),
          canCreate(user) ? `<a class="btn primary" href="#/tickets/new">${icon('plus')} ${tr('بلاغ جديد')}</a>` : '')}
        <section class="card">
          <div class="chips">${chips}</div>
          <div class="filters">
            <input type="search" id="q" placeholder="${tr('ابحث برقم البلاغ أو الغرفة أو الوصف...')}">
            <select id="hotel"${hotelOf(user) ? ' hidden' : ''}><option value="">${tr('كل الفنادق')}</option>${hotelOptions()}</select>
            <select id="cat"><option value="">${tr('كل التخصصات')}</option>${options(CATEGORIES)}</select>
          </div>
          <div id="results"></div>
        </section>`,
      mount(root) {
        const draw = () => {
          const q = $('#q', root).value.trim().toLowerCase();
          const cat = $('#cat', root).value;
          const hotel = $('#hotel', root).value;
          const rows = list.filter((t) => (!status || t.status === status)
            && (!cat || t.category === cat)
            && (!hotel || t.hotel === hotel)
            && (!q || `${t.no} ${t.hotel} ${tr(t.hotel)} ${place(t)} ${t.description}`.toLowerCase().includes(q)));
          $('#results', root).innerHTML = ticketTable(sorted(rows), tr('لا توجد بلاغات مطابقة'));
        };
        $('#q', root).addEventListener('input', draw);
        $('#cat', root).addEventListener('change', draw);
        $('#hotel', root).addEventListener('change', draw);
        draw();
      },
    };
  }

  function newPage(user, from) {
    if (!canCreate(user)) return null;
    /* من خريطة الغرف: رقم الفندق~رقم الغرفة */
    const [index, room = ''] = String(from || '').split('~');
    const chosen = HOTELS[index] || localStorage.getItem('hms.hotel');
    const prefill = room ? decodeURIComponent(room) : '';
    return {
      html: `
        ${pageHeader('plus', tr('بلاغ جديد'), tr('بلاغات الصيانة / بلاغ جديد'))}
        <form class="card form" id="ticket-form">
          <label class="field full"><span>${tr('اسم الفندق')}</span><select name="hotel" required>${hotelOf(user) ? onlyHotel(hotelOf(user))
            : `<option value="">${tr('اختر الفندق...')}</option>${hotelOptions(chosen)}`}</select></label>
          <div class="field">
            <span>${tr('مكان المشكلة')}</span>
            <div class="segmented">
              <label><input type="radio" name="place" value="room" checked><span>${tr('غرفة')}</span></label>
              <label><input type="radio" name="place" value="area"><span>${tr('مرفق عام')}</span></label>
            </div>
          </div>
          <label class="field"><span id="room-label">${tr('رقم الغرفة')}</span><input name="room" required maxlength="40" placeholder="${tr('مثال:')} 205" value="${esc(prefill)}"></label>
          ${DB.data.extras ? `<div class="full" id="visit">${visitFields()}</div>` : ''}
          <label class="field"><span>${tr('التخصص المطلوب')}</span><select name="category" required><option value="">${tr('اختر...')}</option>${options(CATEGORIES)}</select></label>
          <div class="field">
            <span>${tr('الأولوية')}</span>
            <div class="segmented">
              ${Object.entries(PRIORITIES).map(([k, v]) => `<label><input type="radio" name="priority" value="${k}"${k === 'normal' ? ' checked' : ''}><span>${v}</span></label>`).join('')}
            </div>
          </div>
          <label class="field full"><span>${tr('وصف المشكلة')}</span><textarea name="description" rows="3" required maxlength="1000"></textarea></label>
          <div class="field full"><span>${tr('صور المشكلة (اختياري)')}</span><div id="photos"></div></div>
          <div class="field full"><span>${tr('موقع البلاغ')}</span>
            <div class="location"><span id="location-state" role="status"></span><button type="button" class="btn small" id="locate">${tr('تحديد من جديد')}</button></div>
            <p class="hint">${tr('مع البلاغ يتسجل موقعك الحالي وعنوان جهازك (IP) ونوعه.')}</p>
          </div>
          <div class="form-actions full"><button class="btn primary" type="submit">${icon('send')} ${tr('إرسال للمشرف')}</button><a class="btn" href="#/tickets">${tr('إلغاء')}</a></div>
        </form>`,
      mount(root) {
        const form = $('#ticket-form', root);
        const picker = photoPicker($('#photos', root));
        /* نحدد الموقع أول ما يفتح النموذج، ونعيد تحديده مع كل صورة */
        let located = null;
        let latest = Promise.resolve();
        const locate = () => {
          const state = $('#location-state', root);
          state.className = '';
          state.textContent = tr('جاري تحديد الموقع...');
          const request = getLocation().then((result) => {
            if (result.status === 'ok' || located?.status !== 'ok') located = result;
            if (request !== latest) return;
            state.className = located.status === 'ok' ? 'ok' : 'warn';
            state.textContent = located.status === 'ok' ? tr('تم تحديد الموقع (دقة تقريبية ±{n} م)', { n: located.accuracy })
              : located.status === 'denied' ? tr('ما سمحت بالموقع. فعّله من إعدادات المتصفح ثم اضغط «تحديد من جديد»')
                : tr('تعذر تحديد الموقع');
          });
          latest = request;
        };
        $('#locate', root).addEventListener('click', locate);
        $('#photos', root).addEventListener('change', locate);
        locate();
        form.addEventListener('change', (e) => {
          if (e.target.name !== 'place') return;
          const isRoom = e.target.value === 'room';
          const visit = $('#visit', root);
          if (visit) visit.hidden = !isRoom;
          $('#room-label', root).textContent = isRoom ? tr('رقم الغرفة') : tr('اسم المرفق');
          form.elements.room.placeholder = isRoom ? tr('مثال: 205') : tr('مثال: اللوبي، المطعم، المسبح');
        });
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const submit = $('[type=submit]', form);
          submit.disabled = true;
          try {
            const v = Object.fromEntries(new FormData(form));
            if (!v.room.trim() || !v.description.trim()) throw new Error(tr('عبّئ المكان ووصف المشكلة'));
            /* ما نعلّق الإرسال لو تأخر الموقع */
            await Promise.race([latest, new Promise((r) => setTimeout(r, 12000))]);
            const at = located || { status: 'unavailable' };
            const photos = await Photos.upload(await picker.get());
            const id = await save(async () => {
              const created = await rpc('create_ticket', {
                p_hotel: v.hotel, p_lat: at.lat ?? null, p_lng: at.lng ?? null, p_accuracy: at.accuracy ?? null,
                p_location_status: at.status, p_device_id: deviceId(),
                p_place: v.place, p_room: v.room.trim(), p_category: v.category, p_priority: v.priority,
                p_description: v.description.trim(), p_photos: photos,
              });
              const time = (v.visit_time || '').trim();
              if (v.place === 'room' && (v.occupancy || time)) {
                /* البلاغ انرسل، فلو تعذر حفظ حالة الغرفة ما نوقفه */
                await rpc('set_ticket_visit', { p_ticket: created, p_occupancy: v.occupancy || null, p_visit_time: time })
                  .catch((err) => toast(err.message, 'error'));
              }
              return created;
            });
            localStorage.setItem('hms.hotel', v.hotel);
            celebrate(tr('تم إرسال البلاغ لمشرف الصيانة'));
            location.hash = `#/tickets/view/${id}`;
          } catch (err) {
            toast(err.message, 'error');
            shake(form);
            submit.disabled = false;
          }
        });
      },
    };
  }

  function viewPage(user, id) {
    const t = visible(user).find((x) => x.id === id);
    if (!t) return null;
    const open = t.status !== 'closed';
    const actions = [];
    if (isManager(user) && open) actions.push(`<button class="btn primary" data-act="assign">${icon('send')} ${t.assignedTo ? tr('تغيير الفني') : tr('توجيه لفني')}</button>`);
    if (canWork(user, t) && t.status === 'assigned') actions.push(`<button class="btn blue" data-act="start">${icon('play')} ${tr('بدء التنفيذ')}</button>`);
    if (canWork(user, t) && ['assigned', 'progress'].includes(t.status)) actions.push(`<button class="btn green" data-act="close">${icon('check')} ${tr('إقفال البلاغ')}</button>`);
    if (isManager(user) && !open) actions.push(`<button class="btn" data-act="reopen">${icon('history')} ${tr('إعادة فتح')}</button>`);
    if (isManager(user) && open) actions.push(`<a class="btn" href="#/store/new-out/${t.id}">${icon('stockOut')} ${tr('صرف مواد')}</a>`);
    const roomVisit = DB.data.extras && t.place === 'room';
    if (roomVisit && open && canCreate(user)) actions.push(`<button class="btn" data-act="visit">${icon('clock')} ${tr('حالة الغرفة')}</button>`);
    actions.push(`<button class="btn" data-act="note">${tr('إضافة ملاحظة')}</button>`);
    actions.push(`<button class="btn" data-act="print">${icon('printer')} ${tr('طباعة')}</button>`);
    if (['admin', 'manager'].includes(user.role)) actions.push(`<button class="btn danger" data-act="delete">${icon('x')} ${tr('حذف البلاغ')}</button>`);

    const materials = DB.data.vouchers.filter((v) => v.ticketId === t.id)
      .flatMap((v) => v.lines.map((l) => ({ v, l, item: DB.item(l.itemId) })));
    const info = [
      [tr('الفندق'), esc(t.hotel ? tr(t.hotel) : '—')],
      [tr('الموقع'), esc(place(t))],
      [tr('التخصص'), CATEGORIES[t.category]],
      [tr('المُبلّغ'), `${esc(DB.userName(t.createdBy))}`],
      [tr('القسم'), t.dept === 'maintenance' ? tr('الصيانة') : ROLES[t.dept]],
      [tr('وقت البلاغ'), fmtDate(t.createdAt)],
      [tr('الفني'), esc(t.assignedTo ? DB.userName(t.assignedTo) : tr('لم يُوجّه بعد'))],
      [tr('وقت التوجيه'), fmtDate(t.assignedAt)],
      [tr('وقت الإقفال'), fmtDate(t.closedAt)],
      ...(roomVisit && open ? [
        [tr('حالة الغرفة'), occupancy(t) || tr('غير محدد')],
        [tr('وقت الدخول المناسب'), esc(t.visitTime || '—')],
      ] : []),
    ];
    const learn = DB.data.extras && open && (isManager(user) || user.role === 'technician');

    return {
      html: `
        ${pageHeader('wrench', `${tr('بلاغ')} #${t.no}`, `${tr('بلاغات الصيانة')} / ${esc([t.hotel && tr(t.hotel), place(t)].filter(Boolean).join(' — '))}`, `${priority(t)} ${badge(t)}`)}
        <div class="toolbar no-print">${actions.join('')}</div>
        <section class="card">
          <dl class="info">${info.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
          <h2>${tr('وصف المشكلة')}</h2>
          <p class="pre">${esc(t.description)}</p>
          ${t.photos.length ? `<h2>${tr('صور البلاغ')}</h2>${photoGrid(t.photos)}` : ''}
        </section>
        ${compareCard(t)}
        ${learn ? '<section class="card no-print" id="similar" hidden></section>' : ''}
        ${isManager(user) ? originCard(t.origin) : ''}
        ${t.closePhotos.length ? `
          <section class="card ${open ? '' : 'done'}">
            <h2>${open ? tr('صور الإقفال السابق') : tr('ما تم عمله وصور الإقفال')}</h2>
            <p class="pre">${esc(t.resolution)}</p>
            ${photoGrid(t.closePhotos)}
          </section>` : ''}
        ${materials.length ? `
          <section class="card">
            <h2>${tr('المواد المصروفة للبلاغ')}</h2>
            ${table([tr('المادة'), tr('الكمية'), tr('رقم السند'), tr('التاريخ')], materials.map(({ v, l, item }) => ({
              cells: [esc(item?.name || tr('مادة محذوفة')), `${l.qty} ${esc(item?.unit || '')}`, esc(v.no), fmtDate(v.createdAt)],
            })))}
          </section>` : ''}
        <section class="card">
          <h2>${tr('سجل البلاغ')}</h2>
          <ul class="timeline">${[...t.history].reverse().map((h) => `
            <li><p>${esc(h.text)}</p><small>${esc(DB.userName(h.by))} · ${fmtDate(h.at)}</small></li>`).join('')}
          </ul>
        </section>`,
      mount(root) {
        loadPhotos(root);
        bindCompare(root);
        if (learn) similarCard($('#similar', root), t);
        const handlers = {
          print: () => window.print(),
          delete: async () => {
            const keep = materials.length ? `\n${tr('سندات الصرف تبقى والمواد ما ترجع للمخزون.')}` : '';
            if (!confirm(tr('حذف البلاغ #{no} نهائياً مع صوره وسجله؟ ما تقدر تسترجعه.', { no: t.no }) + keep)) return;
            try {
              const paths = await save(() => rpc('delete_ticket', { p_ticket: t.id }));
              /* لو تعذر مسح الملفات يبقى البلاغ محذوف */
              if (paths?.length) await sb.storage.from('ticket-photos').remove(paths).catch(() => {});
              toast(`${tr('انحذف البلاغ')} #${t.no}`);
              location.hash = '#/tickets/list';
            } catch (err) {
              toast(err.message, 'error');
              render();
            }
          },
          assign: () => assignModal(t),
          start: async () => {
            $('[data-act=start]', root).disabled = true;
            try {
              await save(() => rpc('start_ticket', { p_ticket: t.id }));
              toast(tr('البلاغ الآن قيد التنفيذ'));
            } catch (err) { toast(err.message, 'error'); }
            render();
          },
          close: () => closeTicketModal(t),
          visit: () => openModal(`${tr('حالة الغرفة')} — ${place(t)}`, visitFields(t), {
            onSubmit: async (v) => {
              await save(() => rpc('set_ticket_visit', { p_ticket: t.id, p_occupancy: v.occupancy || null, p_visit_time: v.visit_time.trim() }));
              toast(tr('تم الحفظ'));
            },
          }),
          reopen: () => textModal(tr('إعادة فتح البلاغ'), tr('سبب إعادة الفتح'), tr('إعادة فتح'), async (text) => {
            await save(() => rpc('reopen_ticket', { p_ticket: t.id, p_reason: text }));
            toast(tr('أعيد فتح البلاغ'));
          }),
          note: () => textModal(tr('إضافة ملاحظة'), tr('الملاحظة (مثال: بانتظار قطعة غيار)'), tr('إضافة'),
            (text) => save(() => rpc('add_ticket_note', { p_ticket: t.id, p_note: text }))),
        };
        $$('[data-act]', root).forEach((b) => b.addEventListener('click', () => handlers[b.dataset.act]()));
      },
    };
  }

  /* أعطال مشابهة انقفلت قبل: يشوف الفني وش انعمل فيها */
  async function similarCard(card, t) {
    let list;
    try { list = await rpc('similar_fixes', { p_ticket: t.id }); }
    catch { return; } /* إضافة مساعدة، ما نزعج المستخدم لو تعذرت */
    if (!list.length || !card.isConnected) return;
    card.innerHTML = `<h2>${icon('history')} ${tr('كيف صلّحناها قبل')}</h2>${list.map((c) => `
      <article class="fix">
        <small>#${c.no} · ${esc(c.hotel ? tr(c.hotel) : '—')} · ${esc(place(c))} · ${fmtDate(Date.parse(c.closed_at))}${c.same_place ? ` <span class="badge p-high">${tr('نفس المكان')}</span>` : ''}</small>
        <p>${tr('المشكلة:')} ${esc(ticketText(c.description))}</p>
        <p class="pre"><b>${tr('الحل:')}</b> ${esc(c.resolution)}</p>
        ${c.photo ? photoGrid([c.photo]) : ''}
      </article>`).join('')}`;
    card.hidden = false;
    loadPhotos(card);
  }

  /* موقع وجهاز رافع البلاغ (للمدير والمشرف) */
  function originCard(o) {
    if (!o) return `<section class="card" id="origin"><h2>${tr('موقع وجهاز رافع البلاغ')}</h2><p class="hint">${tr('ما فيه بيانات موقع لهذا البلاغ')}</p></section>`;
    const location = o.status === 'ok'
      ? `<a class="btn small" href="https://www.google.com/maps?q=${Number(o.lat)},${Number(o.lng)}" target="_blank" rel="noopener">${tr('فتح في خرائط قوقل')}</a>`
      : o.status === 'denied' ? tr('الموظف ما سمح بالموقع') : tr('تعذر تحديد الموقع');
    const rows = [
      [tr('الموقع'), location],
      ...(o.status === 'ok' ? [
        [tr('الإحداثيات'), `<span class="ltr">${Number(o.lat).toFixed(6)}, ${Number(o.lng).toFixed(6)}</span>`],
        [tr('دقة الموقع'), `±${Math.round(o.accuracy)} ${tr('متر تقريباً')}`],
      ] : []),
      [tr('عنوان الجهاز (IP)'), `<span class="ltr">${esc(o.ip || '—')}</span>`],
      [tr('نوع الجهاز'), esc(deviceName(o.agent))],
      [tr('رمز الجهاز'), `<span class="ltr">${esc(o.deviceId || '—')}</span>`],
    ];
    return `<section class="card" id="origin"><h2>${tr('موقع وجهاز رافع البلاغ')}</h2>
      <dl class="info">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl></section>`;
  }

  /* ---------- النوافذ ---------- */
  function textModal(title, label, submitText, apply) {
    openModal(title, `<label class="field"><span>${label}</span><textarea name="text" rows="3" required maxlength="500"></textarea></label>`, {
      submitText,
      onSubmit: ({ text }) => {
        if (!text.trim()) throw new Error(tr('اكتب النص أولاً'));
        return apply(text.trim());
      },
    });
  }

  function assignModal(t) {
    const load = (id) => DB.data.tickets.filter((x) => x.assignedTo === id && x.status !== 'closed').length;
    /* فنيين فندق البلاغ أولاً */
    const techs = DB.data.users.filter((u) => u.role === 'technician' && u.active)
      .sort((a, b) => (b.hotel === t.hotel) - (a.hotel === t.hotel));
    const option = (u) => `<option value="${u.id}"${u.id === t.assignedTo ? ' selected' : ''}>${esc(u.name)} — ${CATEGORIES[u.specialty] || ''}${u.shift ? ` — ${SHIFTS[u.shift]}` : ''}${u.hotel ? ` — ${esc(tr(u.hotel))}` : ''} (${load(u.id)} ${tr('مفتوحة)')}</option>`;
    const match = techs.filter((u) => u.specialty === t.category);
    const others = techs.filter((u) => u.specialty !== t.category);
    openModal(`${tr('توجيه بلاغ')} #${t.no}`, `
      ${techs.length ? '' : `<p class="hint">${tr('ما عندك فنيين على رأس العمل. أضفهم أولاً من صفحة الفنيين.')} <a href="#/tickets/techs">${tr('الفنيين')}</a></p>`}
      <label class="field"><span>${tr('الفني')}</span>
        <select name="tech" required>
          <option value="">${tr('اختر الفني...')}</option>
          ${match.length ? `<optgroup label="${esc(tr('متخصص في {cat}', { cat: CATEGORIES[t.category] }))}">${match.map(option).join('')}</optgroup>` : ''}
          ${others.length ? `<optgroup label="${tr('فنيين آخرين')}">${others.map(option).join('')}</optgroup>` : ''}
        </select>
      </label>
      <label class="field"><span>${tr('تعليمات للفني (اختياري)')}</span><textarea name="note" rows="2" maxlength="500"></textarea></label>`, {
      submitText: tr('توجيه'),
      onSubmit: async ({ tech, note }) => {
        await save(() => rpc('assign_ticket', { p_ticket: t.id, p_tech: tech, p_note: note.trim() }));
        celebrate(tr('تم توجيه البلاغ للفني'));
      },
    });
  }

  function closeTicketModal(t) {
    openModal(`${tr('إقفال بلاغ')} #${t.no}`, `
      <label class="field"><span>${tr('ما الذي تم عمله؟')}</span><textarea name="resolution" rows="3" required maxlength="1000"></textarea></label>
      <div class="field"><span>${tr('صور بعد الإصلاح')} <em class="req">${tr('(إلزامية)')}</em></span><div id="close-photos"></div></div>`, {
      submitText: tr('إقفال البلاغ'),
      onOpen: (form) => closePicker($('#close-photos', form), t),
      onSubmit: async ({ resolution }, picker) => {
        const images = await picker.get();
        if (!images.length) throw new Error(tr('لا يمكن إقفال البلاغ بدون صورة'));
        if (!resolution.trim()) throw new Error(tr('اكتب ما تم عمله'));
        const paths = await Photos.upload(images);
        await save(() => rpc('close_ticket', { p_ticket: t.id, p_resolution: resolution.trim(), p_photos: paths }));
        celebrate(tr('تم إقفال البلاغ'));
      },
    });
  }

  return {
    key: 'tickets',
    title: tr('بلاغات الصيانة'),
    icon: 'wrench',
    color: '#c65d24',
    roles: ['admin', 'manager', 'supervisor', 'technician', 'reception', 'housekeeping'],
    visible,
    menu(user) {
      const list = visible(user);
      /* المشرف ينبّه بالبلاغات الجديدة، والفني بالمهام اللي ما بدأها */
      const waiting = user.role === 'technician' ? 'assigned' : 'new';
      const alerts = isManager(user) || user.role === 'technician' ? list.filter((t) => t.status === waiting).length : 0;
      return [
        { page: '', label: tr('الرئيسية'), icon: 'home' },
        ...(canCreate(user) ? [{ page: 'new', label: tr('بلاغ جديد'), icon: 'plus' }] : []),
        { page: 'list', label: user.role === 'technician' ? tr('مهامي') : tr('البلاغات'), icon: 'list', badge: alerts },
        ...(DB.data.extras && Rooms.canSee(user) ? [{ page: 'map', label: tr('خريطة الغرف'), icon: 'grid' }] : []),
        ...(DB.data.extras && Guests.canHandle(user) ? [{ page: 'guests', label: tr('بلاغات النزلاء'), icon: 'bell', badge: Guests.pending(user).length, also: ['qr'] }] : []),
        ...(isManager(user) ? [{ page: 'techs', label: tr('الفنيين'), icon: 'users' }] : []),
      ];
    },
    pages: {
      '': home, list: listPage, new: newPage, view: viewPage, techs: (user) => Technicians.page(user),
      map: (user) => Rooms.page(user), guests: (user) => Guests.page(user), qr: (user) => Guests.qrPage(user),
    },
  };
})();
