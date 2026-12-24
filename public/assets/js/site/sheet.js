import { el, lockScroll } from '../shared/dom.js';
import { icon } from '../shared/icons.js';
import { animate, EASE } from '../shared/motion.js';
import { drag, rubber } from '../shared/gestures.js';

const isMobile = () => window.matchMedia('(max-width: 720px)').matches;

/**
 * Side drawer (desktop) / bottom sheet (mobile).
 * The sheet can be dragged down by its grab bar or header to dismiss on touch screens.
 */
export function openSheet({ title, body = '', footer = '', label, onClose } = {}) {
  const prevFocus = document.activeElement;
  const scrim = el('<div class="scrim"></div>');
  const sheet = el(`<section class="sheet" role="dialog" aria-modal="true" aria-label="${label || title || ''}">
    <div class="sheet__grab" aria-hidden="true"></div>
    <header class="sheet__hd"><h2 class="display">${title || ''}</h2>
      <button class="icon-btn icon-btn--bare" data-close aria-label="Chiudi">${icon('close')}</button></header>
    <div class="sheet__bd"></div>
    ${footer ? '<footer class="sheet__ft"></footer>' : ''}
  </section>`);
  const bd = sheet.querySelector('.sheet__bd');
  const ft = sheet.querySelector('.sheet__ft');
  if (typeof body === 'string') bd.innerHTML = body; else bd.appendChild(body);
  if (ft) { if (typeof footer === 'string') ft.innerHTML = footer; else ft.appendChild(footer); }

  document.body.append(scrim, sheet);
  lockScroll(true);

  const mobile = isMobile();
  const offscreen = mobile ? 'translateY(100%)' : 'translateX(100%)';
  animate(scrim, [{ opacity: 0 }, { opacity: 1 }], { duration: 320 });
  animate(sheet, [{ transform: offscreen }, { transform: 'none' }], { duration: 560, easing: EASE.out, fill: 'none' });
  requestAnimationFrame(() => (sheet.querySelector('[autofocus]') || sheet.querySelector('[data-close]')).focus({ preventScroll: true }));

  let closed = false;
  async function close() {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey);
    const cur = getComputedStyle(sheet).transform;
    await Promise.all([
      animate(scrim, [{ opacity: 1 }, { opacity: 0 }], { duration: 260 }),
      animate(sheet, [{ transform: cur === 'none' ? 'none' : cur }, { transform: offscreen }], { duration: 380, easing: EASE.inOut }),
    ]);
    scrim.remove();
    sheet.remove();
    lockScroll(false);
    if (prevFocus && prevFocus.focus) prevFocus.focus({ preventScroll: true });
    onClose && onClose();
  }

  const onKey = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    if (e.key === 'Tab') {
      const f = [...sheet.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter((n) => !n.disabled && n.offsetParent);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
  };
  document.addEventListener('keydown', onKey);
  scrim.addEventListener('click', close);
  sheet.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) close(); });

  if (mobile) {
    const handle = (target) => drag(target, {
      axis: 'y',
      onMove: (s) => {
        const y = s.dy > 0 ? s.dy : rubber(s.dy, 0.3, 200);
        sheet.style.transform = `translateY(${y}px)`;
        scrim.style.opacity = String(1 - Math.max(0, s.dy) / (sheet.offsetHeight * 1.2));
      },
      onEnd: (s) => {
        if (s.dy > sheet.offsetHeight * 0.28 || s.vy > 0.6) close();
        else {
          animate(sheet, [{ transform: sheet.style.transform }, { transform: 'none' }], { duration: 420, easing: EASE.spring, fill: 'none' });
          sheet.style.transform = '';
          scrim.style.opacity = '';
        }
      },
    });
    handle(sheet.querySelector('.sheet__grab'));
    handle(sheet.querySelector('.sheet__hd'));
  }

  return { el: sheet, bd, ft, close };
}
