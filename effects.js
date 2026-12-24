'use strict';
/* الحركات اللي تحتاج جافاسكربت */

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/* نضيف الصنف مؤقتاً حتى لا تتكرر الحركة على العناصر اللي تنضاف بعدين */
function animateIn(el, name = 'enter') {
  el.classList.add(name);
  setTimeout(() => el.classList.remove(name), 1200);
}

/* اهتزاز عند الخطأ */
function shake(el) {
  if (!el || reducedMotion()) return;
  el.animate([0, -10, 9, -7, 5, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 420, easing: 'ease-in-out' });
}

/* أرقام الإحصائيات تعد من الصفر */
function countUp(root) {
  if (reducedMotion()) return;
  $$('.stat b', root).forEach((el) => {
    const end = Number(el.textContent);
    if (!end) return;
    const start = performance.now();
    const step = (now) => {
      const p = Math.min(1, Math.max(0, (now - start) / 800));
      el.textContent = Math.round(end * (1 - (1 - p) ** 3));
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

/* علامة صح كبيرة للعمليات المهمة */
function celebrate(message) {
  $('.celebrate')?.remove();
  const el = document.createElement('div');
  el.className = 'celebrate';
  el.setAttribute('role', 'status');
  el.innerHTML = `<div><svg viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="23"/><path d="M15 27l7.5 7.5L38 19"/></svg><p>${esc(message)}</p></div>`;
  document.body.append(el);
  setTimeout(() => el.remove(), 1600);
}
