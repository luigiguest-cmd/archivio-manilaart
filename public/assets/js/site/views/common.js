import { store } from '../store.js';
import { toast } from '../../shared/toast.js';

/** Mouse drag-to-scroll, arrow buttons and a progress hairline for horizontal rails. */
export function bindRail(rail, scope = rail.parentElement) {
  const prev = scope.querySelector('[data-rail-prev]');
  const next = scope.querySelector('[data-rail-next]');
  const bar = scope.querySelector('[data-rail-progress]');
  const step = () => rail.clientWidth * 0.8;
  const update = () => {
    const max = rail.scrollWidth - rail.clientWidth;
    const p = max > 0 ? rail.scrollLeft / max : 0;
    if (bar) {
      const w = max > 0 ? rail.clientWidth / rail.scrollWidth : 1;
      bar.style.width = `${w * 100}%`;
      bar.style.transform = `translateX(${(p * (1 - w) / w) * 100}%)`;
    }
    if (prev) prev.disabled = rail.scrollLeft <= 2;
    if (next) next.disabled = rail.scrollLeft >= max - 2;
  };
  prev && prev.addEventListener('click', () => rail.scrollBy({ left: -step(), behavior: 'smooth' }));
  next && next.addEventListener('click', () => rail.scrollBy({ left: step(), behavior: 'smooth' }));
  rail.addEventListener('scroll', update, { passive: true });
  requestAnimationFrame(update);

  // mouse drag (touch scrolls natively)
  let d = null;
  const down = (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    d = { x: e.clientX, left: rail.scrollLeft, moved: false, id: e.pointerId, v: 0, lx: e.clientX, lt: performance.now() };
  };
  const move = (e) => {
    if (!d) return;
    const dx = e.clientX - d.x;
    if (!d.moved && Math.abs(dx) > 6) {
      d.moved = true;
      rail.classList.add('is-grabbing');
      rail.setPointerCapture(d.id);
    }
    if (d.moved) {
      const now = performance.now();
      d.v = (e.clientX - d.lx) / Math.max(1, now - d.lt);
      d.lx = e.clientX; d.lt = now;
      rail.scrollLeft = d.left - dx;
    }
  };
  const up = () => {
    if (!d) return;
    const moved = d.moved;
    const v = d.v;
    d = null;
    rail.classList.remove('is-grabbing');
    if (moved) {
      rail.scrollBy({ left: -v * 260, behavior: 'smooth' });
      const kill = (ev) => { ev.preventDefault(); ev.stopPropagation(); };
      window.addEventListener('click', kill, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', kill, { capture: true }), 50);
    }
  };
  rail.addEventListener('pointerdown', down);
  rail.addEventListener('pointermove', move);
  rail.addEventListener('pointerup', up);
  rail.addEventListener('pointercancel', up);
  window.addEventListener('resize', update);
  return () => window.removeEventListener('resize', update);
}

/** Heart buttons on cards. onChange(id, on, button) is optional. */
export function bindFavButtons(root, onChange) {
  const click = (e) => {
    const b = e.target.closest('[data-fav]');
    if (!b || !root.contains(b)) return;
    e.preventDefault();
    e.stopPropagation();
    const id = Number(b.dataset.fav);
    const on = store.toggleFav(id);
    syncFav(id);
    const i = b.querySelector('.i');
    i.classList.remove('heart-pop');
    void i.offsetWidth;
    i.classList.add('heart-pop');
    toast(on ? 'Aggiunto ai preferiti' : 'Rimosso dai preferiti', on ? {} : { action: { label: 'Annulla', run: () => { store.toggleFav(id); syncFav(id); } } });
    onChange && onChange(id, on, b);
  };
  root.addEventListener('click', click);
  return () => root.removeEventListener('click', click);
}

/** Updates every heart for a product on the page. */
export function syncFav(id) {
  const on = store.isFav(id);
  document.querySelectorAll(`[data-fav="${id}"]`).forEach((b) => {
    b.setAttribute('aria-pressed', String(on));
    b.setAttribute('aria-label', on ? 'Rimuovi dai preferiti' : 'Aggiungi ai preferiti');
  });
}

