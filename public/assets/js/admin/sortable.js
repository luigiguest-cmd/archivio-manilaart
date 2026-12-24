// Pointer-based sortable for lists and grids: mouse, touch (via a handle with
// touch-action:none) and keyboard (arrows on the focused handle).
// Only direct children of `container` matching `items` take part, so nested
// lists (category tree) can each have their own sortable.

import { reduced } from '../shared/motion.js';

const EASE = 'cubic-bezier(0.16, 1, 0.3, 1)';

export function sortable(container, { items = '[data-id]', handle = '[data-handle]', onSort, enabled = () => true, mode = 'list' } = {}) {
  let st = null;

  const kids = () => Array.from(container.children).filter((n) => n.matches(items));
  const idsOf = (list) => list.map((n) => n.dataset.id);

  /** animate siblings from their old positions (FLIP) */
  function flipFrom(rects) {
    if (reduced()) return;
    for (const [node, r] of rects) {
      const n = node.getBoundingClientRect();
      const dx = r.left - n.left, dy = r.top - n.top;
      if (!dx && !dy) continue;
      node.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 260, easing: EASE });
    }
  }
  const snapshot = () => new Map(kids().filter((n) => n !== st?.item).map((n) => [n, n.getBoundingClientRect()]));

  function placeAt(x, y) {
    const { ph, item } = st;
    const others = kids().filter((n) => n !== item && n !== ph);
    let target = null, before = true;
    if (mode === 'grid') {
      let best = Infinity;
      for (const n of others) {
        const r = n.getBoundingClientRect();
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        const d = Math.hypot(x - cx, y - cy);
        if (d < best) { best = d; target = n; before = y < r.top ? true : y > r.bottom ? false : x < cx; }
      }
    } else {
      for (const n of others) {
        const r = n.getBoundingClientRect();
        if (y < r.top + r.height / 2) { target = n; before = true; break; }
      }
      if (!target && others.length) { target = others[others.length - 1]; before = false; }
    }
    if (!target) return;
    const ref = before ? target : target.nextElementSibling;
    if (ref === ph || (before && target.previousElementSibling === ph) || (!before && target.nextElementSibling === ph)) return;
    const rects = snapshot();
    container.insertBefore(ph, ref);
    flipFrom(rects);
  }

  function autoscroll() {
    if (!st) return;
    const edge = 70;
    const y = st.y;
    const h = window.innerHeight;
    let v = 0;
    if (y < edge + 60) v = -Math.ceil((edge + 60 - y) / 6);
    else if (y > h - edge) v = Math.ceil((y - (h - edge)) / 6);
    if (v) {
      window.scrollBy(0, v);
      placeAt(st.x, st.y);
    }
    st.raf = requestAnimationFrame(autoscroll);
  }

  function start(e, item) {
    const r = item.getBoundingClientRect();
    const ph = item.cloneNode(true);
    ph.classList.add('sort-ph');
    ph.removeAttribute('data-id');
    ph.style.height = `${r.height}px`;
    container.insertBefore(ph, item);
    st = { item, ph, x: e.clientX, y: e.clientY, ox: e.clientX - r.left, oy: e.clientY - r.top, before: idsOf(kids()), id: e.pointerId };
    Object.assign(item.style, {
      position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, margin: '0', boxSizing: 'border-box',
    });
    item.classList.add('is-lifted');
    item.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.015)' }], { duration: 180, easing: EASE, fill: 'forwards' });
    document.body.classList.add('is-sorting');
    st.raf = requestAnimationFrame(autoscroll);
  }

  function move(e) {
    if (!st || e.pointerId !== st.id) return;
    e.preventDefault();
    st.x = e.clientX;
    st.y = e.clientY;
    st.item.style.left = `${e.clientX - st.ox}px`;
    st.item.style.top = `${e.clientY - st.oy}px`;
    placeAt(e.clientX, e.clientY);
  }

  function end(e) {
    if (!st || (e && e.pointerId !== st.id)) return;
    const { item, ph, before, raf } = st;
    cancelAnimationFrame(raf);
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', end);
    const from = item.getBoundingClientRect();
    const to = ph.getBoundingClientRect();
    item.getAnimations().forEach((a) => a.cancel());
    item.classList.remove('is-lifted');
    item.removeAttribute('style');
    container.insertBefore(item, ph);
    ph.remove();
    document.body.classList.remove('is-sorting');
    if (!reduced()) {
      item.animate([{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(1.015)` }, { transform: 'none' }], { duration: 320, easing: EASE });
    }
    st = null;
    const after = idsOf(kids());
    if (after.join() !== before.join()) onSort && onSort(after, item);
  }

  function down(e) {
    const h = e.target.closest(handle);
    if (!h || !container.contains(h)) return;
    const item = h.closest(items);
    if (!item || item.parentElement !== container) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (!enabled()) return;
    e.preventDefault();
    start(e, item);
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  }

  function key(e) {
    const h = e.target.closest(handle);
    if (!h || !container.contains(h)) return;
    const item = h.closest(items);
    if (!item || item.parentElement !== container || !enabled()) return;
    const back = e.key === 'ArrowUp' || (mode === 'grid' && e.key === 'ArrowLeft');
    const fwd = e.key === 'ArrowDown' || (mode === 'grid' && e.key === 'ArrowRight');
    if (!back && !fwd) return;
    e.preventDefault();
    const list = kids();
    const i = list.indexOf(item);
    const j = back ? i - 1 : i + 1;
    if (j < 0 || j >= list.length) return;
    const rects = new Map(list.map((n) => [n, n.getBoundingClientRect()]));
    container.insertBefore(item, back ? list[j] : list[j].nextElementSibling);
    flipFrom(rects);
    h.focus();
    onSort && onSort(idsOf(kids()), item);
  }

  container.addEventListener('pointerdown', down);
  container.addEventListener('keydown', key);
  return () => {
    end();
    container.removeEventListener('pointerdown', down);
    container.removeEventListener('keydown', key);
  };
}
