'use strict';
/* الاتصال بـ Supabase: الدخول، تحميل البيانات، العمليات، والصور */

/* الافتراضي: جلسة مستقلة لكل تبويب، وإغلاقه يسجل الخروج.
   مع «تذكرني» تنحفظ الجلسة على الجهاز (للجوالات الشخصية) */
const TAB_KEY = 'hms.tab';
const KEEP_KEY = 'hms.keep';
const SAVED_SESSION = 'hms-auth';
if (!sessionStorage.getItem(TAB_KEY)) sessionStorage.setItem(TAB_KEY, uid());

const keeping = () => (sessionStorage.getItem(KEEP_KEY) ?? (localStorage.getItem(SAVED_SESSION) ? '1' : '0')) === '1';
const setKeeping = (keep) => sessionStorage.setItem(KEEP_KEY, keep ? '1' : '0');
const tabSession = `hms-auth-${sessionStorage.getItem(TAB_KEY)}`;
const savedName = (key) => key.replace(tabSession, SAVED_SESSION);
const authStorage = {
  getItem: (key) => (keeping() ? localStorage.getItem(savedName(key)) : sessionStorage.getItem(key)),
  setItem: (key, value) => (keeping() ? localStorage.setItem(savedName(key), value) : sessionStorage.setItem(key, value)),
  removeItem: (key) => (keeping() ? localStorage.removeItem(savedName(key)) : sessionStorage.removeItem(key)),
};

const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { storage: authStorage, storageKey: keeping() ? SAVED_SESSION : tabSession, detectSessionInUrl: false },
});

/* ---------- الأخطاء ---------- */
function apiError(error) {
  const message = error?.message || String(error);
  const notReady = tr('قاعدة البيانات غير جاهزة أو غير محدثة. شغّل ملفات SQL في Supabase (من 01 إلى 07 بالترتيب)');
  const known = {
    PGRST202: notReady,
    PGRST205: notReady,
    PGRST301: tr('انتهت الجلسة، سجّل دخولك من جديد'),
    23503: tr('ما ينحذف لأنه مرتبط بسجلات أخرى'),
    23505: tr('هذه القيمة مستخدمة من قبل'),
    23514: tr('قيمة غير مسموحة'),
    42501: tr('ما عندك صلاحية لهذه العملية'),
  };
  if (/failed to fetch|networkerror|load failed|fetch failed/i.test(message)) return new Error(tr('تعذر الاتصال بالسيرفر، تأكد من الإنترنت'));
  return new Error(known[error?.code] || trServer(message));
}
const unwrap = ({ data, error }) => { if (error) throw apiError(error); return data; };
const rpc = async (name, args) => unwrap(await sb.rpc(name, args));

/* لو الصلاحيات منعت التعديل ما يرجع خطأ، فنتأكد إن فيه سطر تعدل فعلاً */
async function updateRow(table, id, values) {
  if (!unwrap(await sb.from(table).update(values).eq('id', id).select('id')).length) throw new Error(tr('ما عندك صلاحية أو السجل لم يعد موجوداً'));
}
async function deleteRow(table, id) {
  if (!unwrap(await sb.from(table).delete().eq('id', id).select('id')).length) throw new Error(tr('ما عندك صلاحية أو السجل لم يعد موجوداً'));
}

/* دوال السيرفر: إنشاء الحسابات والإشعارات */
async function invoke(name, body) {
  const { data, error } = await sb.functions.invoke(name, { body });
  if (!error) return data;
  const reply = await error.context?.json?.().catch(() => null);
  if (reply?.error) throw new Error(trServer(reply.error));
  if (error.name === 'FunctionsFetchError' || error.context?.status === 404) throw new Error(tr('دالة {name} غير منشورة في Supabase (الخطوات داخل ملفها)', { name }));
  throw apiError(error);
}
const manageUser = (body) => invoke('manage-user', body);

/* ننشئ الحساب ثم نربطه بفندقه. يرجع false لو انضاف بدون الفندق */
async function createAccount(fields, hotel) {
  const { id } = await manageUser({ action: 'create', ...fields });
  if (!hotel) return true;
  try { await updateRow('profiles', id, { hotel }); return true; }
  catch {
    toast(tr('انضاف الحساب لكن ما انحفظ الفندق، عدّله من قائمة المستخدمين'), 'error');
    return false;
  }
}

/* ---------- تحميل البيانات ---------- */
/* Supabase يرجع 1000 سطر كحد أقصى في الطلب، فنكمل على دفعات */
async function fetchAll(table, ...order) {
  const rows = [];
  let total = 0;
  do {
    let query = sb.from(table).select('*', { count: 'exact' });
    order.forEach((column) => { query = query.order(column); });
    const { data, error, count } = await query.range(rows.length, rows.length + 999);
    if (error) throw Object.assign(apiError(error), { code: error.code });
    rows.push(...data);
    total = data.length ? count : rows.length;
  } while (rows.length < total);
  return rows;
}

const groupBy = (rows, key) => rows.reduce((map, row) => {
  if (!map.has(row[key])) map.set(row[key], []);
  map.get(row[key]).push(row);
  return map;
}, new Map());

/* وصف طلب النزيل ينحفظ بالعربي، فنترجم بدايته فقط ونترك كلام النزيل */
const ticketText = (text) => String(text || '').replace(/^بلاغ من النزيل(?= — |$)/, () => tr('بلاغ من النزيل'));

/* طلبات النزلاء اللي تنتظر. ترجع null لو سكربت 07 ما تشغّل */
async function fetchGuests() {
  const { data, error } = await sb.from('guest_requests').select('*').eq('status', 'pending').order('created_at');
  if (!error) return data;
  if (error.code === 'PGRST205') return null;
  throw apiError(error);
}

/* نحول أسماء أعمدة القاعدة إلى الشكل اللي تقرأه الشاشات */
async function fetchData() {
  const [profiles, tickets, photos, history, items, vouchers, lines, movements, counts, countLines, origins, guests] = await Promise.all([
    fetchAll('profiles', 'created_at', 'id'),
    fetchAll('tickets', 'no'),
    fetchAll('ticket_photos', 'id'),
    fetchAll('ticket_history', 'id'),
    fetchAll('items', 'created_at', 'id'),
    fetchAll('vouchers', 'created_at', 'id'),
    fetchAll('voucher_lines', 'voucher_id', 'item_id'),
    fetchAll('stock_movements', 'id'),
    fetchAll('stock_counts', 'created_at', 'id'),
    fetchAll('stock_count_lines', 'count_id', 'item_id'),
    /* يرجع فاضي لغير المدير. ولو سكربت 03 ما تشغّل نكمل بدونه */
    fetchAll('ticket_origin', 'ticket_id').catch((err) => { if (err.code === 'PGRST205') return []; throw err; }),
    fetchGuests(),
  ]);
  const time = (value) => (value ? Date.parse(value) : 0);
  const photosOf = groupBy(photos, 'ticket_id');
  const historyOf = groupBy(history, 'ticket_id');
  const linesOf = groupBy(lines, 'voucher_id');
  const countLinesOf = groupBy(countLines, 'count_id');
  const originOf = new Map(origins.map((o) => [o.ticket_id, {
    status: o.location_status, lat: o.lat, lng: o.lng, accuracy: o.accuracy, ip: o.ip || '', agent: o.user_agent || '', deviceId: o.device_id || '',
  }]));
  const paths = (id, kind) => (photosOf.get(id) || []).filter((p) => p.kind === kind).map((p) => p.path);

  return {
    /* قبل تشغيل سكربت 06 ما فيه عمود فندق للحسابات */
    hotelAccounts: profiles.length > 0 && 'hotel' in profiles[0],
    /* خريطة الغرف وبلاغات النزلاء تحتاج سكربت 07 */
    extras: guests !== null,
    guests: (guests || []).map((g) => ({ id: g.id, hotel: g.hotel, room: g.room, category: g.category, note: g.note || '', at: time(g.created_at) })),
    users: profiles.map((p) => ({
      id: p.id, username: p.username, name: p.full_name, role: p.role, active: p.active,
      specialty: p.specialty || '', shift: p.shift || '', phone: p.phone || '', empNo: p.emp_no || '', notes: p.notes || '',
      hotel: p.hotel || '',
    })),
    tickets: tickets.map((t) => ({
      id: t.id, no: t.no, hotel: t.hotel || '', origin: originOf.get(t.id) || null, place: t.place, room: t.room, category: t.category, priority: t.priority,
      description: ticketText(t.description), occupancy: t.occupancy || '', visitTime: t.visit_time || '', status: t.status, dept: t.dept, createdBy: t.created_by, createdAt: time(t.created_at),
      assignedTo: t.assigned_to || '', assignedAt: time(t.assigned_at), closedAt: time(t.closed_at), resolution: t.resolution || '',
      photos: paths(t.id, 'report'), closePhotos: paths(t.id, 'close'),
      history: (historyOf.get(t.id) || []).map((h) => ({ at: time(h.created_at), by: h.user_id, text: trServer(h.action), raw: h.action })),
    })),
    items: items.map((i) => ({
      id: i.id, code: i.code, name: i.name, category: i.category, unit: tr(i.unit), rawUnit: i.unit, qty: Number(i.qty), min: Number(i.min_qty),
    })),
    vouchers: vouchers.map((v) => ({
      id: v.id, no: v.no, type: v.type, date: v.voucher_date, party: v.type === 'out' ? v.recipient_id : v.supplier,
      ticketId: v.ticket_id || '', notes: v.notes || '', by: v.created_by, createdAt: time(v.created_at),
      lines: (linesOf.get(v.id) || []).map((l) => ({ itemId: l.item_id, qty: Number(l.qty) })),
    })),
    movements: movements.map((m) => ({
      id: m.id, at: time(m.created_at), itemId: m.item_id, type: m.type, qty: Number(m.qty), balance: Number(m.balance), ref: trServer(m.ref), by: m.user_id,
    })),
    counts: counts.map((c) => {
      const rows = (countLinesOf.get(c.id) || []).map((l) => ({
        itemId: l.item_id, system: Number(l.system_qty), actual: Number(l.actual_qty),
        diff: round3(l.actual_qty - l.system_qty),
      }));
      return {
        id: c.id, no: c.no, status: c.status, createdAt: time(c.created_at), approvedAt: time(c.approved_at), by: c.approved_by,
        lines: rows, entries: Object.fromEntries(rows.map((r) => [r.itemId, { system: r.system, actual: r.actual }])),
      };
    }),
  };
}

const emptyData = () => ({ users: [], tickets: [], items: [], vouchers: [], movements: [], counts: [], guests: [], extras: false });

/* نسخة من البيانات في الذاكرة تقرأ منها الشاشات */
const DB = {
  data: emptyData(),
  me: null,
  json: '',
  turn: 0,
  pending: Promise.resolve(false),
  /* يرجع true لو تغير شيء. لو بدأ تحميل أحدث نعتمد نتيجته هو */
  load() {
    const turn = ++this.turn;
    this.pending = fetchData().then((data) => {
      if (turn !== this.turn) return this.pending;
      const json = JSON.stringify(data);
      const changed = json !== this.json;
      this.data = data;
      this.json = json;
      return changed;
    });
    return this.pending;
  },
  reset() {
    this.turn++;
    Object.assign(this, { me: null, data: emptyData(), json: '', pending: Promise.resolve(false) });
  },
  user(id) { return this.data.users.find((u) => u.id === id); },
  item(id) { return this.data.items.find((i) => i.id === id); },
  ticket(id) { return this.data.tickets.find((t) => t.id === id); },
  userName(id) { return this.user(id)?.name || '—'; },
};

/* ينفذ العملية على السيرفر ثم يعيد تحميل البيانات */
async function save(action) {
  let result;
  try { result = await action(); }
  catch (err) { DB.load().catch(() => {}); throw err; }
  try { await DB.load(); }
  catch { toast(tr('تم الحفظ، لكن تعذر تحديث الشاشة. حدّث الصفحة'), 'error'); }
  return result;
}

/* ---------- الدخول ---------- */
function currentUser() {
  const user = DB.me && DB.user(DB.me);
  return user?.active ? user : null;
}

async function signIn(username, password) {
  const name = username.trim().toLowerCase();
  const email = name.includes('@') ? name : `${name}@${STAFF_DOMAIN}`;
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) {
    if (error.code === 'invalid_credentials') throw new Error(tr('بيانات الدخول غير صحيحة'));
    if (error.code === 'email_not_confirmed') throw new Error(tr('الحساب غير مؤكد. فعّل Auto Confirm عند إضافته'));
    throw apiError(error);
  }
  DB.reset();
  DB.me = data.user.id;
  try { await DB.load(); }
  catch (err) { await signOut(); throw err; }
  const user = currentUser();
  if (!user) {
    await signOut();
    throw new Error(tr('حسابك غير مفعّل، اطلب من المدير يفعّله'));
  }
  return user;
}

async function signOut() {
  stopLive();
  DB.reset();
  Photos.urls.clear();
  await sb.auth.signOut({ scope: 'local' }).catch(() => {});
}

/* ---------- التحديث المباشر ---------- */
let liveTimer;
function startLive() {
  stopLive();
  sb.channel('tickets').on('postgres_changes', { event: '*', schema: 'public', table: 'tickets' }, () => sync()).subscribe();
  /* قناة مستقلة: لو الجدول مو موجود ما تتعطل قناة البلاغات */
  if (DB.data.extras) sb.channel('guests').on('postgres_changes', { event: '*', schema: 'public', table: 'guest_requests' }, () => sync()).subscribe();
  liveTimer = setInterval(sync, 60000);
}
function stopLive() {
  clearInterval(liveTimer);
  sb.removeAllChannels();
}

/* ---------- الصور (Supabase Storage) ---------- */
function toBlob(dataUrl) {
  const bytes = atob(dataUrl.split(',')[1]);
  return new Blob([Uint8Array.from(bytes, (c) => c.charCodeAt(0))], { type: 'image/jpeg' });
}

const Photos = {
  urls: new Map(),
  async upload(list) {
    const paths = [];
    for (const entry of list) {
      /* tag يبين في اسم الملف مصدر الصورة (كاميرا النظام أو ملف) */
      const { data: dataUrl, tag } = typeof entry === 'string' ? { data: entry } : entry;
      const path = `${DB.me}/${uid()}${tag ? `-${tag}` : ''}.jpg`;
      unwrap(await sb.storage.from('ticket-photos').upload(path, toBlob(dataUrl), { contentType: 'image/jpeg' }));
      paths.push(path);
    }
    return paths;
  },
  /* المخزن خاص، فنطلب روابط مؤقتة لمدة ساعة */
  async urlsFor(paths) {
    const now = Date.now();
    const missing = paths.filter((p) => !(this.urls.get(p)?.expires > now));
    if (missing.length) {
      unwrap(await sb.storage.from('ticket-photos').createSignedUrls(missing, 3600)).forEach((s) => {
        if (s.signedUrl) this.urls.set(s.path, { url: s.signedUrl, expires: now + 50 * 60000 });
      });
    }
    return new Map(paths.map((p) => [p, this.urls.get(p)?.url]));
  },
};

async function loadPhotos(root) {
  const images = $$('img[data-photo]', root);
  if (!images.length) return;
  const urls = await Photos.urlsFor(images.map((img) => img.dataset.photo)).catch(() => new Map());
  images.forEach((img) => {
    const url = urls.get(img.dataset.photo);
    if (url) img.src = url;
    else img.alt = tr('تعذر تحميل الصورة');
  });
}
