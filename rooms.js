'use strict';
/* خريطة الغرف: كل فندق بأدواره، ولون الغرفة حسب البلاغات المفتوحة */

const Rooms = (() => {
  let chosen = '';
  const canEdit = (user) => ['admin', 'manager'].includes(user.role);
  const canSee = (user) => !['technician', 'storekeeper'].includes(user.role);
  const byNumber = (a, b) => a.localeCompare(b, 'en', { numeric: true });

  /* Supabase يرجع 1000 سطر كحد أقصى في الطلب */
  async function load(hotel) {
    const rows = [];
    let page;
    do {
      page = unwrap(await sb.from('hotel_rooms').select('room, floor').eq('hotel', hotel).order('floor').order('room').range(rows.length, rows.length + 999));
      rows.push(...page);
    } while (page.length === 1000);
    return rows;
  }

  /* ---------- كتابة المخطط كنص: كل سطر «الدور: الغرف» ---------- */
  const latin = (text) => text.replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x660);

  function parse(text) {
    const rooms = [];
    latin(text).split('\n').forEach((line, i) => {
      if (!line.trim()) return;
      const match = line.match(/^\s*(-?\d{1,2})\s*[:：]\s*(.+)$/);
      if (!match) throw new Error(tr('السطر {n} غير مفهوم. اكتبه مثل: 1: 101-120', { n: i + 1 }));
      const floor = Number(match[1]);
      match[2].split(/[,،]+/).map((part) => part.trim()).filter(Boolean).forEach((part) => {
        const range = part.match(/^(\d+)\s*-\s*(\d+)$/);
        if (range && Number(range[2]) >= Number(range[1]) && Number(range[2]) - Number(range[1]) < 500) {
          for (let n = Number(range[1]); n <= Number(range[2]); n++) rooms.push({ room: String(n), floor });
        } else if (part.length <= 10) rooms.push({ room: part, floor });
        else throw new Error(tr('السطر {n} غير مفهوم. اكتبه مثل: 1: 101-120', { n: i + 1 }));
      });
    });
    return rooms;
  }

  function format(rooms) {
    const floors = groupBy(rooms, 'floor');
    return [...floors.keys()].sort((a, b) => a - b).map((floor) => {
      const names = floors.get(floor).map((r) => r.room).sort(byNumber);
      const parts = [];
      for (let i = 0; i < names.length; i++) {
        let end = i;
        while (/^\d+$/.test(names[end]) && Number(names[end + 1]) === Number(names[end]) + 1) end++;
        parts.push(end - i > 1 ? `${names[i]}-${names[end]}` : names[i]);
        if (end - i > 1) i = end;
      }
      return `${floor}: ${parts.join(', ')}`;
    }).join('\n');
  }

  function editor(hotel, rooms) {
    openModal(`${tr('مخطط الغرف')} — ${tr(hotel)}`, `
      <p class="hint">${tr('عبّئ الثلاث خانات واضغط «توليد»، أو اكتب بنفسك: كل سطر دور، مثل 1: 101-120, 125')}</p>
      <div class="row three">
        <label class="field"><span>${tr('من دور')}</span><input id="gen-from" type="number" min="0" max="60" value="1"></label>
        <label class="field"><span>${tr('إلى دور')}</span><input id="gen-to" type="number" min="0" max="60" value="10"></label>
        <label class="field"><span>${tr('غرف كل دور')}</span><input id="gen-count" type="number" min="1" max="99" value="20"></label>
      </div>
      <button type="button" class="btn small" id="generate">${tr('توليد')}</button>
      <label class="field"><span>${tr('الأدوار والغرف')}</span><textarea name="layout" rows="10" dir="ltr">${esc(format(rooms))}</textarea></label>`, {
      onOpen: (form) => {
        $('#generate', form).addEventListener('click', () => {
          const value = (id) => Number($(id, form).value);
          const from = value('#gen-from');
          const to = value('#gen-to');
          const count = value('#gen-count');
          if (!(to >= from && to - from < 60 && count >= 1 && count <= 99)) return toast(tr('تأكد من أرقام الأدوار وعدد الغرف'), 'error');
          form.elements.layout.value = Array.from({ length: to - from + 1 }, (_, i) => {
            const floor = from + i;
            return `${floor}: ${floor * 100 + 1}-${floor * 100 + count}`;
          }).join('\n');
        });
      },
      onSubmit: async ({ layout }) => {
        const next = parse(layout);
        await rpc('save_rooms', { p_hotel: hotel, p_rooms: next });
        toast(tr('تم حفظ {n} غرفة', { n: next.length }));
      },
    });
  }

  /* ---------- غرفة واحدة ---------- */
  function openRoom(user, hotel, room, status) {
    const list = Tickets.visible(user)
      .filter((t) => t.hotel === hotel && t.place === 'room' && t.room === room)
      .sort((a, b) => (a.status === 'closed') - (b.status === 'closed') || b.createdAt - a.createdAt);
    const hidden = (status?.open || 0) - list.filter((t) => t.status !== 'closed').length;
    openModal(`${tr('غرفة')} ${room} — ${tr(hotel)}`, `
      ${hidden > 0 ? `<p class="hint">${tr('فيه {n} بلاغ مفتوح من قسم ثاني', { n: hidden })}</p>` : ''}
      ${list.length ? `<ul class="room-history">${list.map((t) => `
        <li><a href="#/tickets/view/${t.id}"><b>#${t.no}</b> ${CATEGORIES[t.category]} <span class="badge s-${t.status}">${STATUSES[t.status]}</span></a>
          <p>${esc(t.status === 'closed' ? t.resolution : t.description)}</p><small>${fmtDate(t.createdAt)}</small></li>`).join('')}</ul>`
        : `<p class="hint">${tr('ما فيه بلاغات على هذه الغرفة')}</p>`}`, {
      submitText: tr('بلاغ جديد لهذه الغرفة'),
      onSubmit: async () => {
        location.hash = `#/tickets/new/${HOTELS.indexOf(hotel)}~${encodeURIComponent(room)}`;
      },
    });
  }

  /* ---------- الصفحة ---------- */
  function page(user) {
    if (!canSee(user) || !DB.data.extras) return null;
    const mine = hotelOf(user);
    const hotel = mine || chosen || localStorage.getItem('hms.hotel') || HOTELS[0];
    return {
      html: `
        ${pageHeader('grid', tr('خريطة الغرف'), tr('بلاغات الصيانة / خريطة الغرف'), canEdit(user) ? `<button class="btn primary" id="edit-rooms">${tr('تعديل مخطط الغرف')}</button>` : '')}
        <section class="card">
          <div class="filters">
            <select id="map-hotel" aria-label="${tr('الفندق')}"${mine ? ' disabled' : ''}>${mine ? onlyHotel(mine) : hotelOptions(hotel)}</select>
            <div class="room-legend">
              <span><i class="urgent"></i>${tr('عاجل')}</span><span><i class="open"></i>${tr('عليها بلاغ')}</span><span><i></i>${tr('سليمة')}</span>
            </div>
          </div>
          <div id="map"><div class="empty">${tr('جاري التحميل...')}</div></div>
        </section>`,
      mount(root) {
        const map = $('#map', root);
        const select = $('#map-hotel', root);
        let rooms = [];
        let status = new Map();
        let turn = 0;
        const draw = async () => {
          const name = select.value;
          const current = ++turn;
          try {
            const [layout, open] = await Promise.all([load(name), rpc('room_status', { p_hotel: name })]);
            if (current !== turn) return;
            rooms = layout;
            status = new Map(open.map((r) => [r.room, r]));
          } catch (err) {
            map.innerHTML = `<div class="empty">${esc(err.message)}</div>`;
            return;
          }
          if (!rooms.length) {
            map.innerHTML = `<div class="empty">${canEdit(user) ? tr('ما دخلت غرف هذا الفندق بعد. اضغط «تعديل مخطط الغرف»') : tr('ما دخلت غرف هذا الفندق بعد')}</div>`;
            return;
          }
          const floors = groupBy(rooms, 'floor');
          const known = new Set(rooms.map((r) => r.room));
          const outside = [...status.keys()].filter((room) => !known.has(room));
          const busy = rooms.filter((r) => status.has(r.room)).length;
          map.innerHTML = `
            <p class="hint">${tr('{total} غرفة، منها {busy} عليها بلاغ', { total: rooms.length, busy })}</p>
            ${[...floors.keys()].sort((a, b) => b - a).map((floor) => `
              <div class="floor">
                <h3>${tr('دور {n}', { n: floor })}</h3>
                <div class="rooms">${floors.get(floor).map((r) => r.room).sort(byNumber).map((room) => {
                  const s = status.get(room);
                  return `<button type="button" class="room${s ? (s.urgent ? ' urgent' : ' open') : ''}" data-room="${esc(room)}">${esc(room)}${s ? `<small>${s.open}</small>` : ''}</button>`;
                }).join('')}</div>
              </div>`).join('')}
            ${outside.length ? `<p class="hint">${tr('غرف عليها بلاغات وما هي في المخطط:')} ${esc(outside.sort(byNumber).join(', '))}</p>` : ''}`;
        };
        select.addEventListener('change', () => { chosen = select.value; draw(); });
        map.addEventListener('click', (e) => {
          const button = e.target.closest('[data-room]');
          if (button) openRoom(user, select.value, button.dataset.room, status.get(button.dataset.room));
        });
        $('#edit-rooms', root)?.addEventListener('click', async () => {
          try { editor(select.value, await load(select.value)); }
          catch (err) { toast(err.message, 'error'); }
        });
        draw();
      },
    };
  }

  return { page, canSee, load, parse, format };
})();
