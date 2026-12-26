'use strict';
/* بلاغات النزلاء: الاستقبال يعتمدها، والمدير يطبع باركود الغرف */

const Guests = (() => {
  let chosen = '';
  const canHandle = (user) => ['admin', 'manager', 'supervisor', 'reception'].includes(user.role);
  const canPrint = (user) => ['admin', 'manager'].includes(user.role);
  const pending = (user) => (canHandle(user) ? DB.data.guests : []);

  function page(user) {
    if (!canHandle(user) || !DB.data.extras) return null;
    const list = pending(user);
    return {
      html: `
        ${pageHeader('bell', tr('بلاغات النزلاء'), tr('بلاغات الصيانة / النزلاء'), canPrint(user) ? `<a class="btn" href="#/tickets/qr">${icon('printer')} ${tr('باركود الغرف')}</a>` : '')}
        ${list.length ? list.map((g) => `
          <section class="card guest-request" data-id="${esc(g.id)}">
            <h2>${esc(tr(g.hotel))} — ${tr('غرفة')} ${esc(g.room)}</h2>
            <p><span class="badge s-new">${CATEGORIES[g.category]}</span> <small>${fmtDate(g.at)}</small></p>
            ${g.note ? `<p class="pre">${esc(g.note)}</p>` : ''}
            <div class="toolbar">
              <select aria-label="${tr('الأولوية')}">${options(PRIORITIES, 'normal')}</select>
              <button type="button" class="btn primary" data-do="approve">${icon('send')} ${tr('اعتمد وأرسل للصيانة')}</button>
              <button type="button" class="btn" data-do="reject">${tr('تجاهل')}</button>
            </div>
          </section>`).join('')
          : `<section class="card"><div class="empty">${tr('ما فيه طلبات من النزلاء')}</div></section>`}`,
      mount(root) {
        root.addEventListener('click', async (e) => {
          const button = e.target.closest('[data-do]');
          if (!button) return;
          const card = button.closest('[data-id]');
          const approve = button.dataset.do === 'approve';
          if (!approve && !confirm(tr('تجاهل هذا الطلب؟'))) return;
          $$('button', card).forEach((b) => { b.disabled = true; });
          try {
            await save(() => rpc('handle_guest', { p_id: card.dataset.id, p_approve: approve, p_priority: $('select', card).value }));
            toast(approve ? tr('انرسل للصيانة') : tr('تم تجاهل الطلب'));
          } catch (err) { toast(err.message, 'error'); }
          render();
        });
      },
    };
  }

  /* ---------- باركود الغرف ---------- */
  const guestUrl = (code) => `${new URL('guest.html', location.origin + location.pathname)}?c=${code}`;
  function qr(text) {
    const code = qrcode(0, 'M');
    code.addData(text);
    code.make();
    return code.createSvgTag({ cellSize: 4, margin: 16, scalable: true });
  }
  const SCAN = 'امسح للإبلاغ عن عطل';

  function qrPage(user) {
    if (!canPrint(user) || !DB.data.extras) return null;
    const hotel = chosen || localStorage.getItem('hms.hotel') || HOTELS[0];
    return {
      html: `
        ${pageHeader('printer', tr('باركود الغرف'), tr('بلاغات الصيانة / النزلاء'), `<button class="btn primary no-print" id="print" disabled>${icon('printer')} ${tr('طباعة')}</button>`)}
        <section class="card no-print">
          <div class="filters">
            <select id="qr-hotel" aria-label="${tr('الفندق')}">${hotelOptions(hotel)}</select>
            <button type="button" class="btn" id="make">${tr('تجهيز الباركود')}</button>
            <button type="button" class="btn danger" id="revoke" hidden>${tr('إيقاف بلاغات النزلاء لهذا الفندق')}</button>
          </div>
          <p class="hint">${tr('النزيل يمسح الباركود بكاميرا جواله ويبلّغ بدون تسجيل دخول. الطلب ما يوصل الصيانة إلا بعد اعتماد الاستقبال.')}</p>
        </section>
        <div id="cards"><div class="empty">${tr('جاري التحميل...')}</div></div>`,
      mount(root) {
        const select = $('#qr-hotel', root);
        const cards = $('#cards', root);
        let turn = 0;
        const draw = async () => {
          const name = select.value;
          const current = ++turn;
          let codes;
          let rooms;
          try {
            [codes, rooms] = await Promise.all([
              sb.from('guest_codes').select('code, room').eq('hotel', name).limit(1000).then(unwrap),
              Rooms.load(name),
            ]);
          } catch (err) {
            cards.innerHTML = `<div class="empty">${esc(err.message)}</div>`;
            return;
          }
          if (current !== turn) return;
          const codeOf = new Map(codes.map((c) => [c.room, c.code]));
          const ready = rooms.filter((r) => codeOf.has(r.room));
          $('#print', root).disabled = !ready.length;
          $('#revoke', root).hidden = !codes.length;
          $('#make', root).hidden = !rooms.length || ready.length === rooms.length;
          cards.innerHTML = ready.length
            ? `<div class="qr-grid">${ready.map((r) => `
                <figure class="qr-card" data-url="${esc(guestUrl(codeOf.get(r.room)))}">
                  <figcaption><b>${esc(name)}</b><b dir="ltr">${esc(tr(name, null, 'en'))}</b><strong>${esc(r.room)}</strong></figcaption>
                  ${qr(guestUrl(codeOf.get(r.room)))}
                  <p>${Object.keys(LANGS).map((lang) => `<span dir="${rtl(lang) ? 'rtl' : 'ltr'}">${tr(SCAN, null, lang)}</span>`).join('')}</p>
                </figure>`).join('')}</div>`
            : `<div class="empty">${rooms.length ? tr('اضغط «تجهيز الباركود»') : tr('دخّل غرف الفندق أولاً من خريطة الغرف')}</div>`;
        };
        select.addEventListener('change', () => { chosen = select.value; draw(); });
        $('#make', root).addEventListener('click', async () => {
          try { await rpc('make_guest_codes', { p_hotel: select.value }); }
          catch (err) { toast(err.message, 'error'); }
          draw();
        });
        $('#revoke', root).addEventListener('click', async () => {
          if (!confirm(tr('الباركود المطبوع لهذا الفندق ما عاد يشتغل. متأكد؟'))) return;
          try { await rpc('revoke_guest_codes', { p_hotel: select.value }); }
          catch (err) { toast(err.message, 'error'); }
          draw();
        });
        $('#print', root).addEventListener('click', () => window.print());
        draw();
      },
    };
  }

  return { page, qrPage, canHandle, pending };
})();
