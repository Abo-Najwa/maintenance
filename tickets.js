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

  const place = (t) => (t.place === 'room' ? `غرفة ${t.room}` : t.room);
  const badge = (t) => `<span class="badge s-${t.status}">${STATUSES[t.status]}</span>`;
  const priority = (t) => `<span class="badge p-${t.priority}">${PRIORITIES[t.priority]}</span>`;

  const ticketTable = (list, empty) => table(
    ['رقم البلاغ', 'الفندق', 'الموقع', 'التخصص', 'الأولوية', 'الحالة', 'الفني', 'التاريخ'],
    list.map((t) => ({
      href: `#/tickets/view/${t.id}`,
      cells: [`<b>#${t.no}</b>`, esc(t.hotel || '—'), esc(place(t)), CATEGORIES[t.category], priority(t), badge(t),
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
        ${pageHeader('wrench', 'بلاغات الصيانة', `أهلاً ${esc(user.name)}`)}
        <div class="stats">
          ${stat('#/tickets/list/new', 'بلاغات جديدة', count('new'), 'red', 'bell')}
          ${stat('#/tickets/list/assigned', 'موجّهة للفني', count('assigned'), 'amber', 'send')}
          ${stat('#/tickets/list/progress', 'قيد التنفيذ', count('progress'), 'blue', 'clock')}
          ${stat('#/tickets/list/closed', 'مغلقة', count('closed'), 'green', 'check')}
        </div>
        <div class="tiles">
          ${canCreate(user) ? tile('#/tickets/new', 'plus', 'بلاغ جديد') : ''}
          ${tile('#/tickets/list', 'list', user.role === 'technician' ? 'مهامي' : 'كل البلاغات')}
          ${isManager(user) ? tile('#/store/new-out', 'stockOut', 'صرف مواد') : ''}
          ${isManager(user) ? tile('#/tickets/techs', 'users', 'الفنيين') : ''}
        </div>
        <section class="card">
          <h2>${user.role === 'technician' ? 'مهامي المفتوحة' : 'البلاغات المفتوحة'}</h2>
          ${ticketTable(open.slice(0, 10), 'لا توجد بلاغات مفتوحة 👌')}
        </section>`,
    };
  }

  function listPage(user, filter) {
    const status = STATUSES[filter] ? filter : '';
    const list = visible(user);
    const chips = [['', 'الكل'], ...Object.entries(STATUSES)].map(([key, label]) => {
      const n = key ? list.filter((t) => t.status === key).length : list.length;
      return `<a class="chip ${key === status ? 'active' : ''}" href="#/tickets/list${key ? `/${key}` : ''}">${label} <i>${n}</i></a>`;
    }).join('');
    return {
      html: `
        ${pageHeader('list', user.role === 'technician' ? 'مهامي' : 'البلاغات', 'بلاغات الصيانة / القائمة',
          canCreate(user) ? `<a class="btn primary" href="#/tickets/new">${icon('plus')} بلاغ جديد</a>` : '')}
        <section class="card">
          <div class="chips">${chips}</div>
          <div class="filters">
            <input type="search" id="q" placeholder="ابحث برقم البلاغ أو الغرفة أو الوصف...">
            <select id="hotel"><option value="">كل الفنادق</option>${hotelOptions()}</select>
            <select id="cat"><option value="">كل التخصصات</option>${options(CATEGORIES)}</select>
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
            && (!q || `${t.no} ${t.hotel} ${place(t)} ${t.description}`.toLowerCase().includes(q)));
          $('#results', root).innerHTML = ticketTable(sorted(rows), 'لا توجد بلاغات مطابقة');
        };
        $('#q', root).addEventListener('input', draw);
        $('#cat', root).addEventListener('change', draw);
        $('#hotel', root).addEventListener('change', draw);
        draw();
      },
    };
  }

  function newPage(user) {
    if (!canCreate(user)) return null;
    return {
      html: `
        ${pageHeader('plus', 'بلاغ جديد', 'بلاغات الصيانة / بلاغ جديد')}
        <form class="card form" id="ticket-form">
          <label class="field full"><span>اسم الفندق</span><select name="hotel" required><option value="">اختر الفندق...</option>${hotelOptions(localStorage.getItem('hms.hotel'))}</select></label>
          <div class="field">
            <span>مكان المشكلة</span>
            <div class="segmented">
              <label><input type="radio" name="place" value="room" checked><span>غرفة</span></label>
              <label><input type="radio" name="place" value="area"><span>مرفق عام</span></label>
            </div>
          </div>
          <label class="field"><span id="room-label">رقم الغرفة</span><input name="room" required maxlength="40" placeholder="مثال: 205"></label>
          <label class="field"><span>التخصص المطلوب</span><select name="category" required><option value="">اختر...</option>${options(CATEGORIES)}</select></label>
          <div class="field">
            <span>الأولوية</span>
            <div class="segmented">
              ${Object.entries(PRIORITIES).map(([k, v]) => `<label><input type="radio" name="priority" value="${k}"${k === 'normal' ? ' checked' : ''}><span>${v}</span></label>`).join('')}
            </div>
          </div>
          <label class="field full"><span>وصف المشكلة</span><textarea name="description" rows="3" required maxlength="1000"></textarea></label>
          <div class="field full"><span>صور المشكلة (اختياري)</span><div id="photos"></div></div>
          <div class="field full"><span>موقع البلاغ</span>
            <div class="location"><span id="location-state" role="status"></span><button type="button" class="btn small" id="locate">تحديد من جديد</button></div>
            <p class="hint">مع البلاغ يتسجل موقعك الحالي وعنوان جهازك (IP) ونوعه.</p>
          </div>
          <div class="form-actions full"><button class="btn primary" type="submit">${icon('send')} إرسال للمشرف</button><a class="btn" href="#/tickets">إلغاء</a></div>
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
          state.textContent = 'جاري تحديد الموقع...';
          const request = getLocation().then((result) => {
            if (result.status === 'ok' || located?.status !== 'ok') located = result;
            if (request !== latest) return;
            state.className = located.status === 'ok' ? 'ok' : 'warn';
            state.textContent = located.status === 'ok' ? `تم تحديد الموقع (دقة تقريبية ±${located.accuracy} م)`
              : located.status === 'denied' ? 'ما سمحت بالموقع. فعّله من إعدادات المتصفح ثم اضغط «تحديد من جديد»'
                : 'تعذر تحديد الموقع';
          });
          latest = request;
        };
        $('#locate', root).addEventListener('click', locate);
        $('#photos', root).addEventListener('change', locate);
        locate();
        form.addEventListener('change', (e) => {
          if (e.target.name !== 'place') return;
          const isRoom = e.target.value === 'room';
          $('#room-label', root).textContent = isRoom ? 'رقم الغرفة' : 'اسم المرفق';
          form.elements.room.placeholder = isRoom ? 'مثال: 205' : 'مثال: اللوبي، المطعم، المسبح';
        });
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const submit = $('[type=submit]', form);
          submit.disabled = true;
          try {
            const v = Object.fromEntries(new FormData(form));
            if (!v.room.trim() || !v.description.trim()) throw new Error('عبّئ المكان ووصف المشكلة');
            /* ما نعلّق الإرسال لو تأخر الموقع */
            await Promise.race([latest, new Promise((r) => setTimeout(r, 12000))]);
            const at = located || { status: 'unavailable' };
            const photos = await Photos.upload(await picker.get());
            const id = await save(() => rpc('create_ticket', {
              p_hotel: v.hotel, p_lat: at.lat ?? null, p_lng: at.lng ?? null, p_accuracy: at.accuracy ?? null,
              p_location_status: at.status, p_device_id: deviceId(),
              p_place: v.place, p_room: v.room.trim(), p_category: v.category, p_priority: v.priority,
              p_description: v.description.trim(), p_photos: photos,
            }));
            localStorage.setItem('hms.hotel', v.hotel);
            celebrate('تم إرسال البلاغ لمشرف الصيانة');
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
    if (isManager(user) && open) actions.push(`<button class="btn primary" data-act="assign">${icon('send')} ${t.assignedTo ? 'تغيير الفني' : 'توجيه لفني'}</button>`);
    if (canWork(user, t) && t.status === 'assigned') actions.push(`<button class="btn blue" data-act="start">${icon('play')} بدء التنفيذ</button>`);
    if (canWork(user, t) && ['assigned', 'progress'].includes(t.status)) actions.push(`<button class="btn green" data-act="close">${icon('check')} إقفال البلاغ</button>`);
    if (isManager(user) && !open) actions.push(`<button class="btn" data-act="reopen">${icon('history')} إعادة فتح</button>`);
    if (isManager(user) && open) actions.push(`<a class="btn" href="#/store/new-out/${t.id}">${icon('stockOut')} صرف مواد</a>`);
    actions.push('<button class="btn" data-act="note">إضافة ملاحظة</button>');
    actions.push(`<button class="btn" data-act="print">${icon('printer')} طباعة</button>`);
    if (['admin', 'manager'].includes(user.role)) actions.push(`<button class="btn danger" data-act="delete">${icon('x')} حذف البلاغ</button>`);

    const materials = DB.data.vouchers.filter((v) => v.ticketId === t.id)
      .flatMap((v) => v.lines.map((l) => ({ v, l, item: DB.item(l.itemId) })));
    const info = [
      ['الفندق', esc(t.hotel || '—')],
      ['الموقع', esc(place(t))],
      ['التخصص', CATEGORIES[t.category]],
      ['المُبلّغ', `${esc(DB.userName(t.createdBy))}`],
      ['القسم', t.dept === 'maintenance' ? 'الصيانة' : ROLES[t.dept]],
      ['وقت البلاغ', fmtDate(t.createdAt)],
      ['الفني', esc(t.assignedTo ? DB.userName(t.assignedTo) : 'لم يُوجّه بعد')],
      ['وقت التوجيه', fmtDate(t.assignedAt)],
      ['وقت الإقفال', fmtDate(t.closedAt)],
    ];

    return {
      html: `
        ${pageHeader('wrench', `بلاغ #${t.no}`, `بلاغات الصيانة / ${esc([t.hotel, place(t)].filter(Boolean).join(' — '))}`, `${priority(t)} ${badge(t)}`)}
        <div class="toolbar no-print">${actions.join('')}</div>
        <section class="card">
          <dl class="info">${info.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
          <h2>وصف المشكلة</h2>
          <p class="pre">${esc(t.description)}</p>
          ${t.photos.length ? `<h2>صور البلاغ</h2>${photoGrid(t.photos)}` : ''}
        </section>
        ${isManager(user) ? originCard(t.origin) : ''}
        ${t.closePhotos.length ? `
          <section class="card ${open ? '' : 'done'}">
            <h2>${open ? 'صور الإقفال السابق' : 'ما تم عمله وصور الإقفال'}</h2>
            <p class="pre">${esc(t.resolution)}</p>
            ${photoGrid(t.closePhotos)}
          </section>` : ''}
        ${materials.length ? `
          <section class="card">
            <h2>المواد المصروفة للبلاغ</h2>
            ${table(['المادة', 'الكمية', 'رقم السند', 'التاريخ'], materials.map(({ v, l, item }) => ({
              cells: [esc(item?.name || 'مادة محذوفة'), `${l.qty} ${esc(item?.unit || '')}`, esc(v.no), fmtDate(v.createdAt)],
            })))}
          </section>` : ''}
        <section class="card">
          <h2>سجل البلاغ</h2>
          <ul class="timeline">${[...t.history].reverse().map((h) => `
            <li><p>${esc(h.text)}</p><small>${esc(DB.userName(h.by))} · ${fmtDate(h.at)}</small></li>`).join('')}
          </ul>
        </section>`,
      mount(root) {
        loadPhotos(root);
        const handlers = {
          print: () => window.print(),
          delete: async () => {
            const keep = materials.length ? ' سندات الصرف تبقى والمواد ما ترجع للمخزون.' : '';
            if (!confirm(`حذف البلاغ #${t.no} نهائياً مع صوره وسجله؟ ما تقدر تسترجعه.${keep}`)) return;
            try {
              const paths = await save(() => rpc('delete_ticket', { p_ticket: t.id }));
              /* لو تعذر مسح الملفات يبقى البلاغ محذوف */
              if (paths?.length) await sb.storage.from('ticket-photos').remove(paths).catch(() => {});
              toast(`انحذف البلاغ #${t.no}`);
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
              toast('البلاغ الآن قيد التنفيذ');
            } catch (err) { toast(err.message, 'error'); }
            render();
          },
          close: () => closeTicketModal(t),
          reopen: () => textModal('إعادة فتح البلاغ', 'سبب إعادة الفتح', 'إعادة فتح', async (text) => {
            await save(() => rpc('reopen_ticket', { p_ticket: t.id, p_reason: text }));
            toast('أعيد فتح البلاغ');
          }),
          note: () => textModal('إضافة ملاحظة', 'الملاحظة (مثال: بانتظار قطعة غيار)', 'إضافة',
            (text) => save(() => rpc('add_ticket_note', { p_ticket: t.id, p_note: text }))),
        };
        $$('[data-act]', root).forEach((b) => b.addEventListener('click', () => handlers[b.dataset.act]()));
      },
    };
  }

  /* موقع وجهاز رافع البلاغ (للمدير والمشرف) */
  function originCard(o) {
    if (!o) return '<section class="card" id="origin"><h2>موقع وجهاز رافع البلاغ</h2><p class="hint">ما فيه بيانات موقع لهذا البلاغ</p></section>';
    const location = o.status === 'ok'
      ? `<a class="btn small" href="https://www.google.com/maps?q=${Number(o.lat)},${Number(o.lng)}" target="_blank" rel="noopener">فتح في خرائط قوقل</a>`
      : o.status === 'denied' ? 'الموظف ما سمح بالموقع' : 'تعذر تحديد الموقع';
    const rows = [
      ['الموقع', location],
      ...(o.status === 'ok' ? [
        ['الإحداثيات', `<span class="ltr">${Number(o.lat).toFixed(6)}, ${Number(o.lng).toFixed(6)}</span>`],
        ['دقة الموقع', `±${Math.round(o.accuracy)} متر تقريباً`],
      ] : []),
      ['عنوان الجهاز (IP)', `<span class="ltr">${esc(o.ip || '—')}</span>`],
      ['نوع الجهاز', esc(deviceName(o.agent))],
      ['رمز الجهاز', `<span class="ltr">${esc(o.deviceId || '—')}</span>`],
    ];
    return `<section class="card" id="origin"><h2>موقع وجهاز رافع البلاغ</h2>
      <dl class="info">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl></section>`;
  }

  /* ---------- النوافذ ---------- */
  function textModal(title, label, submitText, apply) {
    openModal(title, `<label class="field"><span>${label}</span><textarea name="text" rows="3" required maxlength="500"></textarea></label>`, {
      submitText,
      onSubmit: ({ text }) => {
        if (!text.trim()) throw new Error('اكتب النص أولاً');
        return apply(text.trim());
      },
    });
  }

  function assignModal(t) {
    const load = (id) => DB.data.tickets.filter((x) => x.assignedTo === id && x.status !== 'closed').length;
    const techs = DB.data.users.filter((u) => u.role === 'technician' && u.active);
    const option = (u) => `<option value="${u.id}"${u.id === t.assignedTo ? ' selected' : ''}>${esc(u.name)} — ${CATEGORIES[u.specialty] || ''}${u.shift ? ` — ${SHIFTS[u.shift]}` : ''} (${load(u.id)} مفتوحة)</option>`;
    const match = techs.filter((u) => u.specialty === t.category);
    const others = techs.filter((u) => u.specialty !== t.category);
    openModal(`توجيه بلاغ #${t.no}`, `
      ${techs.length ? '' : '<p class="hint">ما عندك فنيين على رأس العمل. أضفهم أولاً من صفحة <a href="#/tickets/techs">الفنيين</a>.</p>'}
      <label class="field"><span>الفني</span>
        <select name="tech" required>
          <option value="">اختر الفني...</option>
          ${match.length ? `<optgroup label="متخصص في ${CATEGORIES[t.category]}">${match.map(option).join('')}</optgroup>` : ''}
          ${others.length ? `<optgroup label="فنيين آخرين">${others.map(option).join('')}</optgroup>` : ''}
        </select>
      </label>
      <label class="field"><span>تعليمات للفني (اختياري)</span><textarea name="note" rows="2" maxlength="500"></textarea></label>`, {
      submitText: 'توجيه',
      onSubmit: async ({ tech, note }) => {
        await save(() => rpc('assign_ticket', { p_ticket: t.id, p_tech: tech, p_note: note.trim() }));
        celebrate('تم توجيه البلاغ للفني');
      },
    });
  }

  function closeTicketModal(t) {
    openModal(`إقفال بلاغ #${t.no}`, `
      <label class="field"><span>ما الذي تم عمله؟</span><textarea name="resolution" rows="3" required maxlength="1000"></textarea></label>
      <div class="field"><span>صور بعد الإصلاح <em class="req">(إلزامية)</em></span><div id="close-photos"></div></div>`, {
      submitText: 'إقفال البلاغ',
      onOpen: (form) => photoPicker($('#close-photos', form)),
      onSubmit: async ({ resolution }, picker) => {
        const images = await picker.get();
        if (!images.length) throw new Error('لا يمكن إقفال البلاغ بدون صورة');
        if (!resolution.trim()) throw new Error('اكتب ما تم عمله');
        const paths = await Photos.upload(images);
        await save(() => rpc('close_ticket', { p_ticket: t.id, p_resolution: resolution.trim(), p_photos: paths }));
        celebrate('تم إقفال البلاغ');
      },
    });
  }

  return {
    key: 'tickets',
    title: 'بلاغات الصيانة',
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
        { page: '', label: 'الرئيسية', icon: 'home' },
        ...(canCreate(user) ? [{ page: 'new', label: 'بلاغ جديد', icon: 'plus' }] : []),
        { page: 'list', label: user.role === 'technician' ? 'مهامي' : 'البلاغات', icon: 'list', badge: alerts },
        ...(isManager(user) ? [{ page: 'techs', label: 'الفنيين', icon: 'users' }] : []),
      ];
    },
    pages: { '': home, list: listPage, new: newPage, view: viewPage, techs: (user) => Technicians.page(user) },
  };
})();
