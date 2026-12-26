'use strict';
/* صفحة الفنيين: تسجيل بياناتهم حتى يظهرون عند توجيه البلاغات */

const SHIFTS = { morning: tr('صباحي'), evening: tr('مسائي'), night: tr('ليلي') };

const Technicians = (() => {
  const ticketsOf = (id, closed) => DB.data.tickets.filter((t) => t.assignedTo === id && (t.status === 'closed') === closed).length;

  /* من له سجل في النظام ما ينحذف حتى لا يضيع اسمه من البلاغات والسندات */
  const hasRecords = (data, id) => data.tickets.some((t) => t.assignedTo === id || t.createdBy === id || t.history.some((h) => h.by === id))
    || data.vouchers.some((v) => v.party === id || v.by === id)
    || data.movements.some((m) => m.by === id);

  function suggestUsername() {
    const taken = new Set(DB.data.users.map((u) => u.username.toLowerCase()));
    let n = 1;
    while (taken.has(`tech${n}`)) n++;
    return `tech${n}`;
  }

  function techForm(tech) {
    const username = tech?.username ?? suggestUsername();
    const password = tech ? '' : String(Math.floor(100000 + Math.random() * 900000));
    openModal(tech ? tr('تعديل بيانات فني') : tr('إضافة فني'), `
      <label class="field"><span>${tr('اسم الفني')} <em class="req">*</em></span><input name="name" required maxlength="60" value="${esc(tech?.name)}"></label>
      <div class="row">
        <label class="field"><span>${tr('التخصص')} <em class="req">*</em></span><select name="specialty" required><option value="">${tr('اختر...')}</option>${options(CATEGORIES, tech?.specialty)}</select></label>
        <label class="field"><span>${tr('الوردية')}</span><select name="shift"><option value="">${tr('غير محددة')}</option>${options(SHIFTS, tech?.shift)}</select></label>
      </div>
      <div class="row">
        <label class="field"><span>${tr('رقم الجوال')}</span><input name="phone" type="tel" dir="ltr" maxlength="20" value="${esc(tech?.phone)}" placeholder="05xxxxxxxx"></label>
        <label class="field"><span>${tr('الرقم الوظيفي')}</span><input name="empNo" dir="ltr" maxlength="20" value="${esc(tech?.empNo)}"></label>
      </div>
      <label class="field"><span>${tr('ملاحظات')}</span><textarea name="notes" rows="2" maxlength="300">${esc(tech?.notes)}</textarea></label>
      ${DB.data.hotelAccounts ? `<label class="field"><span>${tr('الفندق')}</span><select name="hotel"><option value="">${tr('كل الفنادق')}</option>${hotelOptions(tech?.hotel)}</select></label>` : ''}
      <p class="hint">${tr('بيانات دخول الفني للنظام، عشان يشوف مهامه ويقفلها بالصور:')}</p>
      <div class="row">
        <label class="field"><span>${tr('اسم المستخدم')}</span><input name="username" required pattern="[A-Za-z0-9._\\-]{3,30}" title="${tr('حروف إنجليزية وأرقام، 3 على الأقل')}" dir="ltr" autocomplete="off" value="${esc(username)}"${tech ? ' readonly' : ''}></label>
        <label class="field"><span>${tech ? tr('كلمة مرور جديدة (اختياري)') : tr('كلمة المرور')}</span><input name="password"${tech ? '' : ' required'} minlength="6" maxlength="40" dir="ltr" autocomplete="off" value="${password}"></label>
      </div>`, {
      submitText: tech ? tr('حفظ') : tr('إضافة الفني'),
      onSubmit: async (v) => {
        const name = v.name.trim();
        const login = v.username.trim().toLowerCase();
        if (!name || !login) throw new Error(tr('عبّئ اسم الفني واسم المستخدم'));
        if (DB.data.users.some((u) => u.role === 'technician' && u.name === name && u.id !== tech?.id)) throw new Error(tr('يوجد فني بنفس الاسم'));
        const fields = {
          full_name: name, specialty: v.specialty, shift: v.shift || null,
          phone: v.phone.trim(), emp_no: v.empNo.trim(), notes: v.notes.trim(),
        };
        const place = DB.data.hotelAccounts ? { hotel: v.hotel || null } : {};
        if (tech) {
          await save(async () => {
            await updateRow('profiles', tech.id, { ...fields, ...place });
            if (v.password) await manageUser({ action: 'password', id: tech.id, password: v.password });
          });
          toast(tr('تم حفظ بيانات الفني'));
        } else {
          await save(() => createAccount({ username: login, password: v.password, role: 'technician', ...fields }, place.hotel));
          alert(tr('تمت إضافة الفني.\n\nاسم المستخدم: {login}\nكلمة المرور: {password}\n\nانسخها الحين، ما تظهر مرة ثانية.', { login, password: v.password }));
          celebrate(tr('تمت إضافة الفني'));
        }
      },
    });
  }

  async function toggle(tech) {
    const open = ticketsOf(tech.id, false);
    if (tech.active && open) return toast(tr('عنده {n} بلاغ مفتوح، وجّهها لفني ثاني أولاً', { n: open }), 'error');
    try { await save(() => updateRow('profiles', tech.id, { active: !tech.active })); }
    catch (err) { toast(err.message, 'error'); }
    render();
  }

  async function remove(tech) {
    if (hasRecords(DB.data, tech.id)) return toast(tr('له بلاغات أو سندات مسجلة باسمه، تقدر توقفه بدل الحذف'), 'error');
    if (!confirm(tr('حذف الفني "{name}" نهائياً؟', { name: tech.name }))) return;
    try { await save(() => manageUser({ action: 'delete', id: tech.id })); }
    catch (err) { toast(err.message, 'error'); }
    render();
  }

  function card(u) {
    const detail = (label, value) => `<div><dt>${label}</dt><dd>${value}</dd></div>`;
    return `
      <article class="tech-card${u.active ? '' : ' off'}" data-id="${esc(u.id)}">
        <header>
          <span class="avatar">${esc(u.name[0])}</span>
          <div><b>${esc(u.name)}</b><small>${CATEGORIES[u.specialty] || tr('بدون تخصص')}</small></div>
          <span class="badge ${u.active ? 's-closed' : 's-new'}">${u.active ? tr('على رأس العمل') : tr('موقوف')}</span>
        </header>
        <dl>
          ${detail(tr('الجوال'), u.phone ? `<a class="ltr" href="tel:${esc(u.phone.replace(/[^\d+]/g, ''))}">${esc(u.phone)}</a>` : '—')}
          ${detail(tr('الرقم الوظيفي'), u.empNo ? `<span class="ltr">${esc(u.empNo)}</span>` : '—')}
          ${detail(tr('الوردية'), SHIFTS[u.shift] || '—')}
          ${DB.data.hotelAccounts ? detail(tr('الفندق'), esc(u.hotel ? tr(u.hotel) : tr('كل الفنادق'))) : ''}
          ${detail(tr('اسم المستخدم'), `<span class="ltr">${esc(u.username)}</span>`)}
        </dl>
        ${u.notes ? `<p class="hint pre">${esc(u.notes)}</p>` : ''}
        <div class="tech-counts"><span><b>${ticketsOf(u.id, false)}</b> ${tr('مفتوحة')}</span><span><b>${ticketsOf(u.id, true)}</b> ${tr('منجزة')}</span></div>
        <footer>
          <button type="button" class="btn small" data-do="edit">${tr('تعديل')}</button>
          <button type="button" class="btn small" data-do="toggle">${u.active ? tr('إيقاف') : tr('تفعيل')}</button>
          <button type="button" class="btn small danger" data-do="remove">${tr('حذف')}</button>
        </footer>
      </article>`;
  }

  function page(user) {
    if (!isManager(user)) return null;
    return {
      html: `
        ${pageHeader('users', tr('الفنيين'), tr('بلاغات الصيانة / الفنيين'), `<button class="btn primary" id="add-tech">${icon('plus')} ${tr('إضافة فني')}</button>`)}
        ${Reports.rankingCard(Reports.thisMonth())}
        <section class="card">
          <div class="filters">
            <input type="search" id="q" placeholder="${tr('ابحث بالاسم أو الجوال أو الرقم الوظيفي...')}">
            <select id="cat"><option value="">${tr('كل التخصصات')}</option>${options(CATEGORIES)}</select>
          </div>
          <div id="results"></div>
        </section>`,
      mount(root) {
        const results = $('#results', root);
        const draw = () => {
          const q = $('#q', root).value.trim().toLowerCase();
          const cat = $('#cat', root).value;
          const list = DB.data.users
            .filter((u) => u.role === 'technician' && (!cat || u.specialty === cat)
              && (!q || `${u.name} ${u.phone || ''} ${u.empNo || ''}`.toLowerCase().includes(q)))
            .sort((a, b) => b.active - a.active);
          results.innerHTML = list.length
            ? `<div class="tech-grid">${list.map(card).join('')}</div>`
            : `<div class="empty">${tr('لا يوجد فنيين. اضغط «إضافة فني» للبدء')}</div>`;
        };
        $('#q', root).addEventListener('input', draw);
        $('#cat', root).addEventListener('change', draw);
        $('#add-tech', root).addEventListener('click', () => techForm());
        results.addEventListener('click', (e) => {
          const button = e.target.closest('[data-do]');
          if (!button) return;
          const tech = DB.user(button.closest('[data-id]').dataset.id);
          ({ edit: techForm, toggle, remove })[button.dataset.do](tech);
        });
        draw();
      },
    };
  }

  return { page };
})();
