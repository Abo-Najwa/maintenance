'use strict';
/* الكاميرا داخل النظام (قبل وبعد)، والتأشير على الصور، ومقارنة قبل وبعد */

/* ---------- أدوات ملء الشاشة: وحدة مفتوحة بالكثير ---------- */
let activeTool = null;

function closeTool() {
  if (!activeTool) return false;
  activeTool(null);
  return true;
}

/* setup تستلم العنصر ودالة الإنهاء، وترجع دالة تنظيف */
function openTool(html, setup) {
  closeTool();
  return new Promise((resolve) => {
    const el = document.createElement('div');
    el.className = 'tool';
    el.innerHTML = html;
    document.body.append(el);
    let cleanup;
    const done = (result) => {
      if (activeTool !== done) return;
      activeTool = null;
      cleanup?.();
      el.remove();
      resolve(result);
    };
    activeTool = done;
    cleanup = setup(el, done);
  });
}

const loadImage = (src) => new Promise((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => reject(new Error(tr('تعذر تحميل الصورة')));
  image.src = src;
});

/* ---------- الختم ---------- */
/* يبقى بالعربي لأنه ينحفظ داخل الصورة نفسها */
function stampLines(ticket, note) {
  const d = new Date();
  const place = ticket.place === 'room' ? `غرفة ${ticket.room}` : ticket.room;
  return [
    [`#${ticket.no}`, ticket.hotel, place].filter(Boolean).join(' · '),
    `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}${note ? ` · ${note}` : ''}`,
  ];
}

/* يقص الجزء المطلوب، يصغره إلى 1280، ويختم أسفله */
function toJpeg(source, { x = 0, y = 0, width, height }, lines) {
  const scale = Math.min(1, 1280 / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(source, x, y, width, height, 0, 0, canvas.width, canvas.height);
  if (lines) {
    const size = Math.max(12, Math.round(canvas.width / 32));
    const gap = Math.round(size * 0.6);
    const box = gap * 2 + lines.length * size * 1.4;
    ctx.fillStyle = 'rgb(0 0 0 / .55)';
    ctx.fillRect(0, canvas.height - box, canvas.width, box);
    ctx.fillStyle = '#fff';
    ctx.font = `700 ${size}px Tajawal, sans-serif`;
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    lines.forEach((line, i) => ctx.fillText(line, canvas.width - gap, canvas.height - box + gap + i * size * 1.4, canvas.width - gap * 2));
  }
  return canvas.toDataURL('image/jpeg', 0.75);
}

/* ---------- الكاميرا ---------- */
/* ghosts: صور المشكلة [{ url, index }]. يرجع { data, ghost } أو null لو ألغى أو { failed: true } */
function openCamera(ghosts, lines) {
  return openTool(`
    <div class="tool-stage">
      <div class="frame"><video playsinline autoplay muted></video><img class="ghost" alt="" hidden><img class="taken" alt="${tr('معاينة')}" hidden></div>
      <p class="tool-msg" role="status">${tr('جاري فتح الكاميرا...')}</p>
    </div>
    <div class="tool-bar">
      <div data-live>
        ${ghosts.length ? `
          <p class="tool-hint">${tr('طابق الصورة الشفافة مع المكان ثم صوّر')}</p>
          <div class="tool-row">
            <label class="opacity">${tr('الشفافية')} <input type="range" min="0" max="80" value="35"></label>
            ${ghosts.length > 1 ? `<button type="button" class="btn small" data-next></button>` : ''}
          </div>` : ''}
        <div class="tool-row shoot-row">
          <button type="button" class="btn" data-cancel>${tr('إلغاء')}</button>
          <button type="button" class="shutter" data-shoot aria-label="${tr('التقط الصورة')}" disabled></button>
          <span></span>
        </div>
      </div>
      <div class="tool-row" data-review hidden>
        <button type="button" class="btn" data-retake>${tr('أعد التصوير')}</button>
        <button type="button" class="btn primary" data-use>${tr('اعتمد الصورة')}</button>
      </div>
    </div>`, (el, done) => {
    const video = $('video', el);
    const ghost = $('.ghost', el);
    const taken = $('.taken', el);
    const frame = $('.frame', el);
    const stage = $('.tool-stage', el);
    const shoot = $('[data-shoot]', el);
    let stream = null;
    let closed = false;
    let current = 0;
    let result = null;

    /* نسبة الإطار = نسبة صورة المشكلة، فتطلع صورة «بعد» مطابقة لها تماماً */
    const ratio = () => (!ghost.hidden && ghost.naturalWidth ? ghost.naturalWidth / ghost.naturalHeight
      : video.videoWidth ? video.videoWidth / video.videoHeight : 3 / 4);
    const fit = () => {
      const box = stage.getBoundingClientRect();
      let width = box.width;
      let height = width / ratio();
      if (height > box.height) { height = box.height; width = height * ratio(); }
      frame.style.width = `${width}px`;
      frame.style.height = `${height}px`;
    };

    const showGhost = () => {
      if (!ghosts.length) return;
      ghost.src = ghosts[current].url;
      const next = $('[data-next]', el);
      if (next) next.textContent = tr('صورة المشكلة {n} من {total}', { n: current + 1, total: ghosts.length });
    };
    ghost.addEventListener('load', () => { ghost.hidden = false; fit(); });
    ghost.addEventListener('error', () => { ghost.hidden = true; fit(); });
    ghost.style.opacity = 0.35;
    showGhost();

    const stop = () => stream?.getTracks().forEach((track) => track.stop());
    const start = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('unsupported');
        const opened = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
        if (closed) return opened.getTracks().forEach((track) => track.stop());
        stop();
        stream = opened;
        video.srcObject = stream;
        await video.play();
        $('.tool-msg', el).hidden = true;
        shoot.disabled = false;
        fit();
      } catch {
        done({ failed: true });
      }
    };
    video.addEventListener('loadedmetadata', fit);
    video.addEventListener('resize', fit);
    window.addEventListener('resize', fit);
    /* الآيفون يوقف الكاميرا لو طلعت من التطبيق، فنشغلها من جديد */
    const resume = () => { if (!document.hidden && stream?.getTracks().some((track) => track.readyState === 'ended')) start(); };
    document.addEventListener('visibilitychange', resume);

    const review = (on) => {
      taken.hidden = !on;
      $('[data-review]', el).hidden = !on;
      $('[data-live]', el).hidden = on;
    };
    el.addEventListener('input', (e) => { if (e.target.type === 'range') ghost.style.opacity = e.target.value / 100; });
    el.addEventListener('click', (e) => {
      if (e.target.closest('[data-cancel]')) done(null);
      else if (e.target.closest('[data-next]')) { current = (current + 1) % ghosts.length; showGhost(); }
      else if (e.target.closest('[data-shoot]')) {
        const vw = video.videoWidth;
        const vh = video.videoHeight;
        if (!vw) return;
        const want = ratio();
        const crop = vw / vh > want ? { width: vh * want, height: vh } : { width: vw, height: vw / want };
        crop.x = (vw - crop.width) / 2;
        crop.y = (vh - crop.height) / 2;
        result = { data: toJpeg(video, crop, lines()), ghost: ghost.hidden ? null : ghosts[current].index };
        taken.src = result.data;
        review(true);
      } else if (e.target.closest('[data-retake]')) review(false);
      else if (e.target.closest('[data-use]')) done(result);
    });

    start();
    return () => {
      closed = true;
      stop();
      window.removeEventListener('resize', fit);
      document.removeEventListener('visibilitychange', resume);
    };
  });
}

/* ---------- صور الإقفال ---------- */
/* التصوير مباشر. ملفات الجهاز للمدير، أو كاميرا الجوال العادية لو كاميرا النظام ما فتحت، وتنعلّم */
function closePicker(container, ticket) {
  const manager = isManager(currentUser());
  const list = [];
  let pending = Promise.resolve();
  container.innerHTML = `
    <div class="shot-buttons">
      <button type="button" class="dropzone" data-camera>${icon('camera')}<span>${tr('صوّر بعد الإصلاح')}</span></button>
      <label class="dropzone" data-files${manager ? '' : ' hidden'}>${icon('stockIn')}<span>${manager ? tr('من الاستوديو أو الملفات') : tr('صوّر بكاميرا الجوال')}</span>
        <input type="file" accept="image/*"${manager ? ' multiple' : ' capture="environment"'} class="sr-only">
      </label>
    </div>
    <p class="hint" role="status" hidden></p>
    <div class="thumbs"></div>`;
  const thumbs = $('.thumbs', container);
  const input = $('input', container);
  const draw = () => {
    thumbs.innerHTML = list.map((entry, i) => `
      <div class="thumb"><img src="${entry.data}" alt="${tr('معاينة')}">${entry.tag === 'g' ? `<span class="flag">${tr('مو من كاميرا النظام')}</span>` : ''}<button type="button" class="remove" data-i="${i}" aria-label="${tr('حذف الصورة')}">×</button></div>`).join('');
  };

  /* نجهز روابط صور المشكلة من الحين حتى تفتح الكاميرا بسرعة */
  const ghosts = Photos.urlsFor(ticket.photos)
    .then((urls) => ticket.photos.map((path, index) => ({ url: urls.get(path), index })).filter((g) => g.url))
    .catch(() => []);

  $('[data-camera]', container).addEventListener('click', async (e) => {
    const button = e.currentTarget;
    button.disabled = true;
    const shot = await openCamera(await ghosts, () => stampLines(ticket));
    button.disabled = false;
    if (shot?.failed) {
      $('[data-files]', container).hidden = false;
      const hint = $('[role=status]', container);
      hint.textContent = tr('ما انفتحت كاميرا النظام. تأكد إنك سمحت بالكاميرا، أو استخدم الخيار الثاني');
      hint.hidden = false;
    } else if (shot) {
      list.push({ data: shot.data, tag: `c${shot.ghost ?? ''}` });
      draw();
    }
  });
  input.addEventListener('change', () => {
    const files = [...input.files];
    input.value = '';
    pending = pending.then(async () => {
      for (const file of files) {
        try {
          const image = await loadImage(await compressImage(file));
          list.push({ data: toJpeg(image, { width: image.width, height: image.height }, stampLines(ticket, 'مو من كاميرا النظام')), tag: 'g' });
        } catch (err) { toast(err.message, 'error'); }
      }
      draw();
    });
  });
  thumbs.addEventListener('click', (e) => {
    const remove = e.target.closest('.remove');
    if (!remove) return;
    list.splice(Number(remove.dataset.i), 1);
    draw();
  });
  return { async get() { await pending; return list; } };
}

/* ---------- التأشير على الصورة ---------- */
function drawShape(ctx, { kind, points }, width) {
  const [first] = points;
  const last = points[points.length - 1];
  const trace = () => {
    ctx.beginPath();
    if (kind === 'circle') {
      ctx.ellipse((first[0] + last[0]) / 2, (first[1] + last[1]) / 2, Math.abs(last[0] - first[0]) / 2, Math.abs(last[1] - first[1]) / 2, 0, 0, Math.PI * 2);
    } else if (kind === 'arrow') {
      const angle = Math.atan2(last[1] - first[1], last[0] - first[0]);
      const head = width * 4.5;
      ctx.moveTo(...first);
      ctx.lineTo(...last);
      for (const side of [-1, 1]) {
        ctx.moveTo(...last);
        ctx.lineTo(last[0] - head * Math.cos(angle + side * 0.5), last[1] - head * Math.sin(angle + side * 0.5));
      }
    } else {
      ctx.moveTo(...first);
      points.forEach((p) => ctx.lineTo(...p));
    }
    ctx.stroke();
  };
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  /* حد أبيض تحت الأحمر حتى يبان على أي خلفية */
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = width * 1.8;
  trace();
  ctx.strokeStyle = '#e02424';
  ctx.lineWidth = width;
  trace();
}

/* يرسم فوق الصورة الأصلية. shapes ترجع عشان تقدر تتراجع لو فتحتها مرة ثانية. يرجع { data, shapes } أو null */
function annotate(original, shapes = []) {
  const tools = [['circle', tr('دائرة'), '◯'], ['arrow', tr('سهم'), '↗'], ['pen', tr('قلم'), '✎']];
  return openTool(`
    <div class="tool-stage"><canvas></canvas></div>
    <div class="tool-bar">
      <p class="tool-hint">${tr('اسحب بإصبعك على مكان العطل')}</p>
      <div class="tool-row center">
        ${tools.map(([kind, label, sign], i) => `<button type="button" class="btn${i ? '' : ' active'}" data-kind="${kind}" aria-pressed="${!i}">${sign} ${label}</button>`).join('')}
        <button type="button" class="btn" data-undo>${tr('تراجع')}</button>
      </div>
      <div class="tool-row">
        <button type="button" class="btn" data-cancel>${tr('إلغاء')}</button>
        <button type="button" class="btn primary" data-save>${tr('حفظ')}</button>
      </div>
    </div>`, (el, done) => {
    const canvas = $('canvas', el);
    const ctx = canvas.getContext('2d');
    const list = [...shapes];
    let kind = 'circle';
    let drawing = null;
    let image = null;
    const width = () => Math.max(4, canvas.width / 110);
    const paint = () => {
      if (!image) return;
      ctx.drawImage(image, 0, 0);
      [...list, drawing].filter(Boolean).forEach((shape) => drawShape(ctx, shape, width()));
    };
    loadImage(original).then((loaded) => {
      image = loaded;
      canvas.width = image.width;
      canvas.height = image.height;
      paint();
    }).catch((err) => { toast(err.message, 'error'); done(null); });

    const point = (e) => {
      const box = canvas.getBoundingClientRect();
      return [(e.clientX - box.left) * (canvas.width / box.width), (e.clientY - box.top) * (canvas.height / box.height)];
    };
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      const at = point(e);
      drawing = { kind, points: [at, at] };
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!drawing) return;
      if (drawing.kind === 'pen') drawing.points.push(point(e));
      else drawing.points[1] = point(e);
      paint();
    });
    canvas.addEventListener('pointerup', () => {
      if (!drawing) return;
      /* لمسة بدون سحب ما تعتبر رسم */
      const [x, y] = drawing.points[0];
      if (drawing.points.some((p) => Math.hypot(p[0] - x, p[1] - y) > width() * 2)) list.push(drawing);
      drawing = null;
      paint();
    });
    canvas.addEventListener('pointercancel', () => { drawing = null; paint(); });
    el.addEventListener('click', (e) => {
      const pick = e.target.closest('[data-kind]');
      if (pick) {
        kind = pick.dataset.kind;
        $$('[data-kind]', el).forEach((b) => {
          b.classList.toggle('active', b === pick);
          b.setAttribute('aria-pressed', b === pick);
        });
      } else if (e.target.closest('[data-undo]')) { list.pop(); paint(); }
      else if (e.target.closest('[data-cancel]')) done(null);
      else if (e.target.closest('[data-save]') && image) done({ shapes: list, data: list.length ? canvas.toDataURL('image/jpeg', 0.8) : original });
    });
  });
}

/* ---------- مقارنة قبل وبعد ---------- */
/* اسم ملف صورة الكاميرا ينتهي برقم صورة المشكلة اللي تصوّرت عليها: -c0.jpg */
const pairedWith = (path) => path.match(/-c(\d+)\.jpg$/)?.[1];

function comparePair(t) {
  const matched = [...t.closePhotos].reverse().find((path) => t.photos[pairedWith(path)]);
  const after = matched || t.closePhotos[t.closePhotos.length - 1];
  return { after, before: t.photos[pairedWith(after)] || t.photos[0] };
}

function compareCard(t) {
  if (!t.photos.length || !t.closePhotos.length) return '';
  const pair = comparePair(t);
  const choices = (name, label, paths) => (paths.length > 1 ? `
    <div class="chips">${paths.map((path, i) => `<button type="button" class="chip${path === pair[name] ? ' active' : ''}" data-side="${name}" data-path="${esc(path)}">${label} ${i + 1}</button>`).join('')}</div>` : '');
  return `
    <section class="card no-print" id="compare">
      <h2>${tr('قبل وبعد')}</h2>
      <div class="compare">
        <img class="after" data-photo="${esc(pair.after)}" alt="${tr('بعد')}">
        <img class="before" data-photo="${esc(pair.before)}" alt="${tr('قبل')}">
        <i></i><span class="tag before">${tr('قبل')}</span><span class="tag after">${tr('بعد')}</span>
      </div>
      <input type="range" min="0" max="100" value="50" dir="ltr" aria-label="${tr('قبل وبعد')}">
      ${choices('before', tr('قبل'), t.photos)}
      ${choices('after', tr('بعد'), t.closePhotos)}
    </section>`;
}

function bindCompare(root) {
  const card = $('#compare', root);
  if (!card) return;
  const box = $('.compare', card);
  const before = $('img.before', card);
  const after = $('img.after', card);
  const range = $('input', card);
  /* صورة «قبل» تبان من جهة بداية القراءة: يمين في العربي، ويسار في الإنجليزي */
  const show = (value) => {
    before.style.clipPath = document.documentElement.dir === 'rtl' ? `inset(0 0 0 ${value}%)` : `inset(0 ${100 - value}% 0 0)`;
    $('i', box).style.left = `${value}%`;
    range.value = value;
  };
  after.addEventListener('load', () => {
    const ratio = after.naturalWidth / after.naturalHeight;
    box.style.aspectRatio = ratio;
    box.style.maxWidth = `${65 * ratio}vh`;
  });
  range.addEventListener('input', () => show(Number(range.value)));
  const drag = (e) => {
    const area = box.getBoundingClientRect();
    show(Math.round(Math.min(100, Math.max(0, ((e.clientX - area.left) / area.width) * 100))));
  };
  box.addEventListener('pointerdown', (e) => { box.setPointerCapture(e.pointerId); drag(e); });
  box.addEventListener('pointermove', (e) => { if (box.hasPointerCapture(e.pointerId)) drag(e); });
  card.addEventListener('click', async (e) => {
    const chip = e.target.closest('[data-side]');
    if (!chip) return;
    const { side, path } = chip.dataset;
    $$(`[data-side="${side}"]`, card).forEach((c) => c.classList.toggle('active', c === chip));
    const image = side === 'before' ? before : after;
    image.dataset.photo = path;
    const url = (await Photos.urlsFor([path]).catch(() => new Map())).get(path);
    if (url) image.src = url;
  });
  show(50);
}
