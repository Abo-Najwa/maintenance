'use strict';
/* تطبيق مستودع الصيانة: المواد، التوريد، الصرف، الجرد، حركة المخزون */

const Warehouse = (() => {
  const MOVE_TYPES = { opening: tr('رصيد افتتاحي'), in: tr('توريد'), out: tr('صرف'), adjust: tr('تسوية جرد') };
  const isLow = (i) => i.qty <= i.min;
  const qtyBadge = (i) => `<span class="badge ${isLow(i) ? 's-new' : 's-closed'}">${i.qty} ${esc(i.unit)}</span>`;
  const signed = (n) => `<span class="ltr ${n > 0 ? 'plus' : n < 0 ? 'minus' : ''}">${n > 0 ? '+' : ''}${n}</span>`;

  const movesTable = (moves, showItem = true) => table(
    [tr('التاريخ'), ...(showItem ? [tr('المادة')] : []), tr('النوع'), tr('الكمية'), tr('الرصيد بعدها'), tr('المرجع'), tr('بواسطة')],
    [...moves].reverse().map((m) => ({
      cells: [fmtDate(m.at), ...(showItem ? [esc(DB.item(m.itemId)?.name || tr('مادة محذوفة'))] : []),
        MOVE_TYPES[m.type], signed(m.qty), m.balance, esc(m.ref), esc(DB.userName(m.by))],
    })),
    tr('لا توجد حركات'),
  );

  /* ---------- الرئيسية ---------- */
  function home() {
    const { items, vouchers, movements } = DB.data;
    const low = items.filter(isLow);
    return {
      html: `
        ${pageHeader('warehouse', tr('مستودع الصيانة'), tr('المستودع / الرئيسية'))}
        <div class="stats">
          ${stat('#/store/items', tr('عدد المواد'), items.length, 'blue', 'box')}
          ${stat('#/store/items/low', tr('وصلت حد الطلب'), low.length, 'red', 'alert')}
          ${stat('#/store/in', tr('سندات التوريد'), vouchers.filter((v) => v.type === 'in').length, 'green', 'stockIn')}
          ${stat('#/store/out', tr('سندات الصرف'), vouchers.filter((v) => v.type === 'out').length, 'amber', 'stockOut')}
        </div>
        <div class="tiles">
          ${tile('#/store/items', 'box', tr('المواد'))}
          ${tile('#/store/new-in', 'stockIn', tr('توريد مواد'))}
          ${tile('#/store/new-out', 'stockOut', tr('صرف مواد'))}
          ${tile('#/store/count', 'clipboard', tr('الجرد'))}
          ${tile('#/store/moves', 'history', tr('حركة المخزون'))}
        </div>
        ${low.length ? `<section class="card"><h2>${tr('مواد تحتاج طلب')}</h2>${table([tr('الرمز'), tr('المادة'), tr('الرصيد'), tr('حد الطلب')], low.map((i) => ({
          href: `#/store/item/${i.id}`, cells: [esc(i.code), esc(i.name), qtyBadge(i), i.min],
        })))}</section>` : ''}
        <section class="card"><h2>${tr('آخر الحركات')}</h2>${movesTable(movements.slice(-8))}</section>`,
    };
  }

  /* ---------- تصدير Excel ---------- */
  function exportStock() {
    const { items, movements } = DB.data;
    if (!items.length) return toast(tr('لا توجد مواد'), 'error');
    Xlsx.download(`stock-${todayInput()}.xlsx`, [{
      name: tr('المواد'),
      head: [tr('الرمز'), tr('المادة'), tr('التصنيف'), tr('الرصيد'), tr('الوحدة'), tr('حد الطلب'), tr('يحتاج طلب')],
      rows: items.map((i) => [i.code, i.name, CATEGORIES[i.category], i.qty, i.unit, i.min, isLow(i) ? tr('نعم') : tr('لا')]),
    }, {
      name: tr('حركة المخزون'),
      head: [tr('التاريخ'), tr('الرمز'), tr('المادة'), tr('النوع'), tr('الكمية'), tr('الرصيد بعدها'), tr('المرجع'), tr('بواسطة')],
      rows: [...movements].reverse().map((m) => [new Date(m.at), DB.item(m.itemId)?.code || '', DB.item(m.itemId)?.name || tr('مادة محذوفة'),
        MOVE_TYPES[m.type], m.qty, m.balance, m.ref, DB.userName(m.by)]),
    }]);
  }

  /* ---------- المواد ---------- */
  function itemModal(item) {
    openModal(item ? tr('تعديل مادة') : tr('إضافة مادة'), `
      <label class="field"><span>${tr('اسم المادة')}</span><input name="name" required maxlength="80" value="${esc(item?.name)}"></label>
      <div class="row">
        <label class="field"><span>${tr('التصنيف')}</span><select name="category">${options(CATEGORIES, item?.category)}</select></label>
        <label class="field"><span>${tr('الوحدة')}</span><select name="unit">${UNITS.map((u) => `<option value="${u}"${u === item?.rawUnit ? ' selected' : ''}>${tr(u)}</option>`).join('')}</select></label>
      </div>
      <div class="row">
        ${item ? '' : `<label class="field"><span>${tr('الرصيد الافتتاحي')}</span><input name="qty" type="number" min="0" step="any" value="0" required></label>`}
        <label class="field"><span>${tr('حد إعادة الطلب')}</span><input name="min" type="number" min="0" step="any" value="${item?.min ?? 0}" required></label>
      </div>`, {
      onSubmit: async (v) => {
        const name = v.name.trim();
        if (!name) throw new Error(tr('اكتب اسم المادة'));
        if (DB.data.items.some((i) => i.name === name && i.id !== item?.id)) throw new Error(tr('يوجد مادة بنفس الاسم'));
        await save(() => (item
          ? updateRow('items', item.id, { name, category: v.category, unit: v.unit, min_qty: round3(v.min) })
          : rpc('create_item', { p_name: name, p_category: v.category, p_unit: v.unit, p_qty: round3(v.qty), p_min: round3(v.min) })));
        toast(tr('تم الحفظ'));
      },
    });
  }

  function items(user, filter) {
    const lowOnly = filter === 'low';
    return {
      html: `
        ${pageHeader('box', tr('المواد'), tr('المستودع / المواد'), `${['admin', 'manager', 'storekeeper'].includes(user.role) ? `<button class="btn" id="excel">${icon('stockIn')} ${tr('تصدير Excel')}</button>` : ''}<button class="btn primary" id="add">${icon('plus')} ${tr('إضافة مادة')}</button>`)}
        <section class="card">
          <div class="filters">
            <input type="search" id="q" placeholder="${tr('ابحث باسم المادة أو الرمز...')}">
            <select id="cat"><option value="">${tr('كل التصنيفات')}</option>${options(CATEGORIES)}</select>
            <label class="check"><input type="checkbox" id="low"${lowOnly ? ' checked' : ''}> ${tr('حد الطلب فقط')}</label>
          </div>
          <div id="results"></div>
        </section>`,
      mount(root) {
        const draw = () => {
          const q = $('#q', root).value.trim().toLowerCase();
          const cat = $('#cat', root).value;
          const low = $('#low', root).checked;
          const list = DB.data.items.filter((i) => (!cat || i.category === cat) && (!low || isLow(i))
            && (!q || `${i.name} ${i.code}`.toLowerCase().includes(q)));
          $('#results', root).innerHTML = table([tr('الرمز'), tr('المادة'), tr('التصنيف'), tr('الرصيد'), tr('حد الطلب')], list.map((i) => ({
            href: `#/store/item/${i.id}`, cells: [esc(i.code), esc(i.name), CATEGORIES[i.category], qtyBadge(i), i.min],
          })), tr('لا توجد مواد'));
        };
        $$('.filters input, .filters select', root).forEach((el) => el.addEventListener('input', draw));
        $('#add', root).addEventListener('click', () => itemModal());
        $('#excel', root)?.addEventListener('click', exportStock);
        draw();
      },
    };
  }

  function itemPage(user, id) {
    const item = DB.item(id);
    if (!item) return null;
    const moves = DB.data.movements.filter((m) => m.itemId === id);
    const used = DB.data.vouchers.some((v) => v.lines.some((l) => l.itemId === id));
    return {
      html: `
        ${pageHeader('box', item.name, `${tr('المستودع / المواد')} / <span class="ltr">${esc(item.code)}</span>`,
          `<button class="btn" id="edit">${tr('تعديل')}</button>${used ? '' : `<button class="btn danger" id="del">${tr('حذف')}</button>`}`)}
        <section class="card">
          <dl class="info">
            <div><dt>${tr('الرصيد الحالي')}</dt><dd>${qtyBadge(item)}</dd></div>
            <div><dt>${tr('حد إعادة الطلب')}</dt><dd>${item.min} ${esc(item.unit)}</dd></div>
            <div><dt>${tr('التصنيف')}</dt><dd>${CATEGORIES[item.category]}</dd></div>
          </dl>
        </section>
        <section class="card"><h2>${tr('كرت المادة')}</h2>${movesTable(moves, false)}</section>`,
      mount(root) {
        $('#edit', root).addEventListener('click', () => itemModal(item));
        $('#del', root)?.addEventListener('click', async () => {
          if (!confirm(tr('حذف المادة "{name}" نهائياً؟', { name: item.name }))) return;
          try {
            await save(() => deleteRow('items', id));
            location.hash = '#/store/items';
          } catch (err) { toast(err.message, 'error'); }
        });
      },
    };
  }

  /* ---------- سندات التوريد والصرف ---------- */
  const VOUCHER = {
    in: { title: tr('التوريد'), one: tr('سند توريد'), party: tr('المورّد'), icon: 'stockIn' },
    out: { title: tr('الصرف'), one: tr('سند صرف'), party: tr('المستلم'), icon: 'stockOut' },
  };
  const partyName = (v) => (v.type === 'out' ? DB.userName(v.party) : v.party);

  function voucherList(type) {
    const meta = VOUCHER[type];
    const list = DB.data.vouchers.filter((v) => v.type === type).reverse();
    return {
      html: `
        ${pageHeader(meta.icon, meta.title, `${tr('المستودع')} / ${meta.title}`, `<a class="btn primary" href="#/store/new-${type}">${icon('plus')} ${tr('{one} جديد', { one: meta.one })}</a>`)}
        <section class="card">${table([tr('رقم السند'), tr('التاريخ'), meta.party, tr('عدد الأصناف'), ...(type === 'out' ? [tr('البلاغ')] : []), tr('بواسطة')],
          list.map((v) => ({
            href: `#/store/voucher/${v.id}`,
            cells: [`<b class="ltr">${esc(v.no)}</b>`, `<span class="ltr">${esc(v.date)}</span>`, esc(partyName(v)), v.lines.length,
              ...(type === 'out' ? [v.ticketId ? `#${DB.ticket(v.ticketId)?.no ?? '—'}` : '—'] : []), esc(DB.userName(v.by))],
          })), tr('لا توجد سندات بعد'))}</section>`,
    };
  }

  function voucherForm(user, type, ticketId) {
    const meta = VOUCHER[type];
    const openTickets = DB.data.tickets.filter((t) => t.status !== 'closed');
    const ticket = openTickets.find((t) => t.id === ticketId);
    const techs = DB.data.users.filter((u) => u.active && ['technician', 'supervisor'].includes(u.role));
    const partyField = type === 'in'
      ? `<label class="field"><span>${tr('المورّد')}</span><input name="party" required maxlength="80" placeholder="${tr('اسم المورّد أو المحل')}"></label>`
      : `<label class="field"><span>${tr('المستلم (الفني)')}</span><select name="party" required><option value="">${tr('اختر...')}</option>${techs.map((u) => `<option value="${u.id}"${u.id === ticket?.assignedTo ? ' selected' : ''}>${esc(u.name)}</option>`).join('')}</select></label>
         <label class="field"><span>${tr('رقم البلاغ (اختياري)')}</span><select name="ticketId"><option value="">${tr('بدون بلاغ')}</option>${openTickets.map((t) => `<option value="${t.id}"${t.id === ticketId ? ' selected' : ''}>#${t.no} — ${t.hotel ? `${esc(tr(t.hotel))} — ` : ''}${esc(t.room)} — ${CATEGORIES[t.category]}</option>`).join('')}</select></label>`;
    const itemOptions = DB.data.items.map((i) => `<option value="${i.id}">${esc(i.name)} (${esc(i.code)})</option>`).join('');
    const line = () => `
      <div class="line">
        <label class="field grow"><span>${tr('المادة')}</span><select class="l-item" required><option value="">${tr('اختر المادة...')}</option>${itemOptions}</select></label>
        <label class="field"><span>${tr('المتوفر')}</span><output class="l-stock">—</output></label>
        <label class="field"><span>${tr('الكمية')}</span><input class="l-qty" type="number" min="0.001" step="any" required></label>
        <button type="button" class="icon-btn l-del" aria-label="${tr('حذف السطر')}">${icon('x')}</button>
      </div>`;

    return {
      html: `
        ${pageHeader(meta.icon, tr('{one} جديد', { one: meta.one }), `${tr('المستودع')} / ${meta.title}`)}
        <form class="card" id="voucher-form">
          <div class="form">
            <label class="field"><span>${tr('التاريخ')}</span><input type="date" name="date" value="${todayInput()}" required></label>
            ${partyField}
          </div>
          <h2>${tr('المواد')}</h2>
          <div id="lines">${line()}</div>
          <button type="button" class="btn" id="add-line">${icon('plus')} ${tr('إضافة مادة')}</button>
          <label class="field"><span>${tr('ملاحظات')}</span><textarea name="notes" rows="2" maxlength="500"></textarea></label>
          <div class="form-actions"><button class="btn primary" type="submit">${icon('check')} ${tr('حفظ السند')}</button><a class="btn" href="#/store/${type}">${tr('إلغاء')}</a></div>
        </form>`,
      mount(root) {
        const form = $('#voucher-form', root);
        const lines = $('#lines', root);
        $('#add-line', root).addEventListener('click', () => lines.insertAdjacentHTML('beforeend', line()));
        lines.addEventListener('click', (e) => {
          const del = e.target.closest('.l-del');
          if (del && $$('.line', lines).length > 1) del.closest('.line').remove();
        });
        lines.addEventListener('change', (e) => {
          if (!e.target.matches('.l-item')) return;
          const item = DB.item(e.target.value);
          $('.l-stock', e.target.closest('.line')).textContent = item ? `${item.qty} ${item.unit}` : '—';
        });
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const submit = $('[type=submit]', form);
          submit.disabled = true; /* يمنع حفظ السند مرتين لو الشبكة بطيئة */
          try {
            const v = Object.fromEntries(new FormData(form));
            const rows = $$('.line', lines).map((el) => ({ item_id: $('.l-item', el).value, qty: round3($('.l-qty', el).value) }));
            if (rows.some((r) => !r.item_id || !(r.qty > 0))) throw new Error(tr('اختر المادة واكتب كمية صحيحة في كل سطر'));
            if (!v.party.trim()) throw new Error(tr('حدد {party}', { party: meta.party }));
            const id = await save(() => rpc('create_voucher', {
              p_type: type, p_lines: rows, p_date: v.date,
              p_supplier: type === 'in' ? v.party.trim() : null,
              p_recipient: type === 'out' ? v.party : null,
              p_ticket: v.ticketId || null, p_notes: v.notes.trim(),
            }));
            celebrate(tr('تم حفظ السند وتحديث الرصيد'));
            location.hash = `#/store/voucher/${id}`;
          } catch (err) {
            toast(err.message, 'error');
            shake(form);
            submit.disabled = false;
          }
        });
      },
    };
  }

  function voucherPage(user, id) {
    const v = DB.data.vouchers.find((x) => x.id === id);
    if (!v) return null;
    const meta = VOUCHER[v.type];
    const t = v.ticketId && DB.ticket(v.ticketId);
    return {
      html: `
        ${pageHeader(meta.icon, `${meta.one} ${v.no}`, `${tr('المستودع')} / ${meta.title}`, `<button class="btn no-print" id="print">${icon('printer')} ${tr('طباعة')}</button>`)}
        <section class="card">
          <dl class="info">
            <div><dt>${tr('التاريخ')}</dt><dd><span class="ltr">${esc(v.date)}</span></dd></div>
            <div><dt>${meta.party}</dt><dd>${esc(partyName(v))}</dd></div>
            ${t ? `<div><dt>${tr('البلاغ')}</dt><dd>${Tickets.roles.includes(user.role) ? `<a href="#/tickets/view/${t.id}">#${t.no}</a>` : `#${t.no}`}</dd></div>` : ''}
            <div><dt>${tr('بواسطة')}</dt><dd>${esc(DB.userName(v.by))}</dd></div>
          </dl>
          ${table([tr('الرمز'), tr('المادة'), tr('الكمية'), tr('الوحدة')], v.lines.map((l) => {
            const item = DB.item(l.itemId);
            return { cells: [esc(item?.code), esc(item?.name), l.qty, esc(item?.unit)] };
          }))}
          ${v.notes ? `<h2>${tr('ملاحظات')}</h2><p class="pre">${esc(v.notes)}</p>` : ''}
          <div class="signatures"><span>${tr('توقيع أمين المستودع')}</span><span>${tr('توقيع {party}', { party: meta.party })}</span></div>
        </section>`,
      mount(root) { $('#print', root).addEventListener('click', () => window.print()); },
    };
  }

  /* ---------- الجرد ---------- */
  function countPage(user) {
    const draft = DB.data.counts.find((c) => c.status === 'draft');
    if (!draft) {
      const done = DB.data.counts.filter((c) => c.status === 'approved').reverse();
      return {
        html: `
          ${pageHeader('clipboard', tr('الجرد'), tr('المستودع / الجرد'), `<button class="btn primary" id="start">${icon('plus')} ${tr('بدء جرد جديد')}</button>`)}
          <section class="card"><h2>${tr('الجرود السابقة')}</h2>${table([tr('رقم الجرد'), tr('تاريخ الاعتماد'), tr('المواد المجرودة'), tr('المواد المختلفة'), tr('اعتمده')], done.map((c) => ({
            href: `#/store/count-view/${c.id}`,
            cells: [`<b class="ltr">${c.no}</b>`, fmtDate(c.approvedAt), c.lines.length, c.lines.filter((l) => l.diff).length, esc(DB.userName(c.by))],
          })), tr('لم يتم أي جرد بعد'))}</section>`,
        mount(root) {
          $('#start', root).addEventListener('click', async (e) => {
            e.currentTarget.disabled = true;
            try { await save(() => rpc('start_count')); }
            catch (err) { toast(err.message, 'error'); }
            render();
          });
        },
      };
    }

    const diffCell = (entry) => (entry ? signed(round3(entry.actual - entry.system)) : '—');
    return {
      html: `
        ${pageHeader('clipboard', `${tr('جرد')} ${draft.no}`, tr('المستودع / الجرد (مسودة)'),
          `<button class="btn green" id="approve">${icon('check')} ${tr('اعتماد الجرد')}</button>
           <button class="btn" id="print">${icon('printer')} ${tr('طباعة')}</button>
           <button class="btn danger" id="cancel">${tr('إلغاء الجرد')}</button>`)}
        <section class="card">
          <p class="hint">${tr('اكتب الكمية الفعلية لكل مادة (تُحفظ تلقائياً). المادة اللي تتركها فاضية لا يتغير رصيدها. الأرصدة تتعدل عند الاعتماد فقط.')}</p>
          <div class="filters"><input type="search" id="q" placeholder="${tr('ابحث باسم المادة أو الرمز...')}"></div>
          ${table([tr('الرمز'), tr('المادة'), tr('رصيد النظام'), tr('الكمية الفعلية'), tr('الفرق')], DB.data.items.map((i) => {
            const entry = draft.entries[i.id];
            return { cells: [
              esc(i.code), esc(i.name), `<span class="sys">${entry ? entry.system : i.qty}</span> ${esc(i.unit)}`,
              `<input class="actual" type="number" min="0" step="any" data-id="${i.id}" value="${entry ? entry.actual : ''}" aria-label="${tr('الكمية الفعلية:')} ${esc(i.name)}">`,
              `<span class="diff">${diffCell(entry)}</span>`,
            ] };
          }), tr('لا توجد مواد'))}
        </section>`,
      mount(root) {
        $('#q', root).addEventListener('input', (e) => {
          const q = e.target.value.trim().toLowerCase();
          $$('tbody tr', root).forEach((row) => { row.hidden = !row.textContent.toLowerCase().includes(q); });
        });
        /* الإدخالات تنحفظ بالترتيب، والاعتماد ينتظرها كلها */
        let saving = Promise.resolve();
        const saveLine = async (input) => {
          const { id } = input.dataset;
          const actual = input.value === '' || Number(input.value) < 0 ? null : round3(input.value);
          try {
            await rpc('set_count_line', { p_count: draft.id, p_item: id, p_actual: actual });
            let entry = null;
            if (actual !== null) {
              const [row] = unwrap(await sb.from('stock_count_lines').select('system_qty, actual_qty').eq('count_id', draft.id).eq('item_id', id));
              entry = { system: Number(row.system_qty), actual: Number(row.actual_qty) };
              draft.entries[id] = entry;
            } else {
              delete draft.entries[id];
              input.value = '';
            }
            const row = input.closest('tr');
            $('.sys', row).textContent = entry ? entry.system : DB.item(id).qty;
            $('.diff', row).innerHTML = diffCell(entry);
          } catch (err) {
            input.value = draft.entries[id]?.actual ?? '';
            toast(err.message, 'error');
          }
        };
        $$('.actual', root).forEach((input) => input.addEventListener('change', () => { saving = saving.then(() => saveLine(input)); }));
        $('#print', root).addEventListener('click', () => window.print());
        $('#cancel', root).addEventListener('click', async () => {
          if (!confirm(tr('إلغاء الجرد الحالي؟ ستضيع الكميات المدخلة.'))) return;
          try {
            await saving;
            await save(() => rpc('cancel_count', { p_count: draft.id }));
          } catch (err) { toast(err.message, 'error'); }
          render();
        });
        $('#approve', root).addEventListener('click', async (e) => {
          const button = e.currentTarget;
          await saving;
          const counted = Object.keys(draft.entries).length;
          if (!counted) return toast(tr('أدخل كمية مادة واحدة على الأقل'), 'error');
          if (!confirm(tr('اعتماد الجرد وتعديل أرصدة {n} مادة حسب الكمية الفعلية؟', { n: counted }))) return;
          button.disabled = true;
          try {
            await save(() => rpc('approve_count', { p_count: draft.id }));
            celebrate(tr('تم اعتماد الجرد وتحديث الأرصدة'));
          } catch (err) { toast(err.message, 'error'); }
          render();
        });
      },
    };
  }

  function countView(user, id) {
    const c = DB.data.counts.find((x) => x.id === id && x.status === 'approved');
    if (!c) return null;
    return {
      html: `
        ${pageHeader('clipboard', `${tr('جرد')} ${c.no}`, `${tr('المستودع / الجرد')} — ${tr('اعتمده {name}', { name: esc(DB.userName(c.by)) })} ${fmtDate(c.approvedAt)}`,
          `<button class="btn no-print" id="print">${icon('printer')} ${tr('طباعة')}</button>`)}
        <section class="card">${table([tr('المادة'), tr('رصيد النظام'), tr('الفعلي'), tr('الفرق')], c.lines.map((l) => ({
          cells: [esc(DB.item(l.itemId)?.name || tr('مادة محذوفة')), l.system, l.actual, signed(l.diff)],
        })))}</section>`,
      mount(root) { $('#print', root).addEventListener('click', () => window.print()); },
    };
  }

  /* ---------- حركة المخزون ---------- */
  function moves() {
    return {
      html: `
        ${pageHeader('history', tr('حركة المخزون'), tr('المستودع / الحركة'))}
        <section class="card">
          <div class="filters">
            <select id="item"><option value="">${tr('كل المواد')}</option>${DB.data.items.map((i) => `<option value="${i.id}">${esc(i.name)}</option>`).join('')}</select>
            <select id="type"><option value="">${tr('كل الأنواع')}</option>${options(MOVE_TYPES)}</select>
          </div>
          <div id="results"></div>
        </section>`,
      mount(root) {
        const draw = () => {
          const item = $('#item', root).value;
          const type = $('#type', root).value;
          $('#results', root).innerHTML = movesTable(DB.data.movements.filter((m) => (!item || m.itemId === item) && (!type || m.type === type)));
        };
        $$('select', root).forEach((s) => s.addEventListener('change', draw));
        draw();
      },
    };
  }

  return {
    key: 'store',
    title: tr('مستودع الصيانة'),
    icon: 'warehouse',
    color: '#489e9e',
    roles: ['admin', 'manager', 'supervisor', 'storekeeper'],
    menu() {
      return [
        { page: '', label: tr('الرئيسية'), icon: 'home' },
        { page: 'items', label: tr('المواد'), icon: 'box', badge: DB.data.items.filter(isLow).length },
        { page: 'in', label: tr('التوريد'), icon: 'stockIn', also: ['new-in'] },
        { page: 'out', label: tr('الصرف'), icon: 'stockOut', also: ['new-out'] },
        { page: 'count', label: tr('الجرد'), icon: 'clipboard', also: ['count-view'] },
        { page: 'moves', label: tr('حركة المخزون'), icon: 'history' },
      ];
    },
    pages: {
      '': home,
      items,
      item: itemPage,
      in: () => voucherList('in'),
      out: () => voucherList('out'),
      'new-in': (user) => voucherForm(user, 'in'),
      'new-out': (user, ticketId) => voucherForm(user, 'out', ticketId),
      voucher: voucherPage,
      count: countPage,
      'count-view': countView,
      moves,
    },
  };
})();
