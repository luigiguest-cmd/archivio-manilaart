import { el, loadImage } from '../shared/dom.js';
import { icon } from '../shared/icons.js';
import { pad } from '../shared/format.js';
import { animate, morph, EASE } from '../shared/motion.js';
import { rubber } from '../shared/gestures.js';

const MAX_ZOOM = 5;

/** Box of an image (iw×ih) fitted with object-fit: contain inside rect r. */
function containBox(r, iw, ih) {
  const k = Math.min(r.width / iw, r.height / ih);
  return { k, x: r.left + (r.width - iw * k) / 2, y: r.top + (r.height - ih * k) / 2 };
}

/**
 * Full-screen zoomable viewer.
 * Pinch / wheel / double-tap to zoom, drag to pan, swipe sideways to change image,
 * drag down (when not zoomed) to close.
 */
export function openLightbox({ images, index = 0, from, onChange, getTarget }) {
  let i = index;
  let im = images[i];
  const node = el(`<div class="lb" role="dialog" aria-modal="true" aria-label="Immagine ingrandita">
    <div class="lb__bg"></div>
    <img class="lb__img" alt="" draggable="false">
    <div class="lb__ui">
      <span class="mono" data-count></span>
      <div class="lb__tools">
        <button class="icon-btn icon-btn--sm" type="button" data-z="-1" aria-label="Riduci">${icon('zoom-out', 'i--sm')}</button>
        <button class="icon-btn icon-btn--sm" type="button" data-z="1" aria-label="Ingrandisci">${icon('zoom-in', 'i--sm')}</button>
        <button class="icon-btn icon-btn--sm" type="button" data-x aria-label="Chiudi">${icon('close', 'i--sm')}</button>
      </div>
    </div>
    <div class="lb__hint mono">${matchMedia('(hover: none)').matches ? 'Doppio tocco per ingrandire · trascina giù per chiudere' : 'Clic o rotella per ingrandire · Esc per chiudere'}</div>
  </div>`);
  const bg = node.querySelector('.lb__bg');
  const img = node.querySelector('.lb__img');
  const ui = node.querySelector('.lb__ui');
  const hint = node.querySelector('.lb__hint');
  document.body.appendChild(node);

  // transform state: translate(tx,ty) scale(k), origin 0 0, img at natural size
  let k = 1, tx = 0, ty = 0, base = { k: 1, x: 0, y: 0 };
  const vw = () => window.innerWidth;
  const vh = () => window.innerHeight;

  function setImage(idx) {
    im = images[idx];
    img.style.width = `${im.w}px`;
    img.style.height = `${im.h}px`;
    img.src = im.thumb;
    img.alt = im.alt || '';
    node.querySelector('[data-count]').textContent = `${pad(idx + 1)} / ${pad(images.length)}`;
    base = containBox({ left: 0, top: 0, width: vw(), height: vh() }, im.w, im.h);
    k = base.k; tx = base.x; ty = base.y;
    apply();
    const want = im.src;
    loadImage(want).then((ok) => { if (ok && images[i] === im) img.src = want; });
  }
  const apply = () => { img.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${k})`; };
  const zoomed = () => k > base.k * 1.02;

  function clampPos(nk = k, x = tx, y = ty) {
    const w = im.w * nk, h = im.h * nk;
    const cx = w <= vw() ? (vw() - w) / 2 : Math.min(0, Math.max(vw() - w, x));
    const cy = h <= vh() ? (vh() - h) / 2 : Math.min(0, Math.max(vh() - h, y));
    return [cx, cy];
  }

  function animateTo(nk, nx, ny, duration = 420) {
    const from = img.style.transform;
    k = nk; tx = nx; ty = ny;
    apply();
    return animate(img, [{ transform: from }, { transform: img.style.transform }], { duration, easing: EASE.out, fill: 'none' });
  }

  function zoomAt(factor, px, py, duration = 420) {
    const nk = Math.min(base.k * MAX_ZOOM, Math.max(base.k, k * factor));
    const nx = px - ((px - tx) * nk) / k;
    const ny = py - ((py - ty) * nk) / k;
    const [cx, cy] = clampPos(nk, nx, ny);
    node.classList.toggle('is-zoomed', nk > base.k * 1.02);
    return animateTo(nk, cx, cy, duration);
  }

  setImage(i);

  /* ---------------- open animation ---------------- */
  const vp = () => ({ left: 0, top: 0, width: vw(), height: vh() });
  if (from && from.isConnected) {
    img.style.opacity = '0';
    const mo = morph({
      src: from.currentSrc || from.src, iw: im.w, ih: im.h,
      from: { rect: from.parentElement.getBoundingClientRect(), fit: from.dataset.fit || 'contain' },
      to: { rect: vp(), fit: 'contain' },
      duration: 640, z: 410, keep: true,
    });
    mo.finished.then(() => { img.style.opacity = ''; requestAnimationFrame(() => mo.ghost.remove()); });
  } else {
    animate(img, [{ opacity: 0 }, { opacity: 1 }], { duration: 420, fill: 'none' });
  }
  animate(bg, [{ opacity: 0 }, { opacity: 1 }], { duration: 420 });
  animate(ui, [{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }], { delay: 200, duration: 400 });
  animate(hint, [{ opacity: 0 }, { opacity: 1 }, { opacity: 1 }, { opacity: 0 }], { delay: 400, duration: 3200, fill: 'forwards' });

  /* ---------------- navigation ---------------- */
  async function change(dir) {
    const ni = i + dir;
    if (ni < 0 || ni >= images.length) {
      const [cx, cy] = clampPos();
      return animateTo(k, cx, cy, 380);
    }
    const out = animate(img, [{ transform: img.style.transform, opacity: 1 }, { transform: `translate3d(${-dir * vw() * 0.6}px, ${ty}px, 0) scale(${k})`, opacity: 0 }], { duration: 260, easing: EASE.in, fill: 'none' });
    await out;
    i = ni;
    setImage(i);
    node.classList.remove('is-zoomed');
    onChange && onChange(i);
    await animate(img, [{ transform: `translate3d(${tx + dir * vw() * 0.4}px, ${ty}px, 0) scale(${k})`, opacity: 0 }, { transform: img.style.transform, opacity: 1 }], { duration: 520, easing: EASE.out, fill: 'none' });
  }

  /* ---------------- pointer gestures ---------------- */
  const pts = new Map();
  let g = null;
  let lastTap = 0;

  node.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    node.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      g = { mode: 'pinch', d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, k, tx, ty };
    } else if (pts.size === 1) {
      g = { mode: null, x: e.clientX, y: e.clientY, tx, ty, t: performance.now(), samples: [{ t: performance.now(), x: e.clientX, y: e.clientY }], pointerType: e.pointerType };
    }
  });

  node.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId) || !g) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (g.mode === 'pinch' && pts.size >= 2) {
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const nk = Math.min(base.k * MAX_ZOOM * 1.3, Math.max(base.k * 0.7, g.k * (d / g.d)));
      tx = mx - ((g.mx - g.tx) * nk) / g.k;
      ty = my - ((g.my - g.ty) * nk) / g.k;
      k = nk;
      apply();
      return;
    }
    if (pts.size !== 1) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    g.samples.push({ t: performance.now(), x: e.clientX, y: e.clientY });
    if (g.samples.length > 6) g.samples.shift();
    if (!g.mode) {
      if (Math.hypot(dx, dy) < 6) return;
      g.mode = zoomed() ? 'pan' : Math.abs(dx) > Math.abs(dy) ? 'swipe' : 'dismiss';
      if (g.mode === 'pan') node.classList.add('is-panning');
    }
    if (g.mode === 'pan') {
      let nx = g.tx + dx, ny = g.ty + dy;
      const [cx, cy] = clampPos(k, nx, ny);
      nx = cx + rubber(nx - cx, 0.35, vw());
      ny = cy + rubber(ny - cy, 0.35, vh());
      tx = nx; ty = ny;
      apply();
    } else if (g.mode === 'swipe') {
      const edge = (i === 0 && dx > 0) || (i === images.length - 1 && dx < 0);
      tx = g.tx + (edge ? rubber(dx, 0.4, vw()) : dx);
      apply();
    } else if (g.mode === 'dismiss') {
      const p = Math.min(1, Math.abs(dy) / (vh() * 0.7));
      const s = 1 - p * 0.3;
      const nk = base.k * s;
      tx = vw() / 2 - (im.w * nk) / 2 + dx * 0.4;
      ty = vh() / 2 - (im.h * nk) / 2 + dy;
      k = nk;
      apply();
      bg.style.opacity = String(1 - p);
      ui.style.opacity = String(1 - p * 2);
    }
  });

  const end = (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    node.classList.remove('is-panning');
    if (!g) return;
    if (g.mode === 'pinch') {
      if (pts.size === 1) {
        const [p] = [...pts.values()];
        g = { mode: zoomed() ? 'pan' : null, x: p.x, y: p.y, tx, ty, t: performance.now(), samples: [{ t: performance.now(), x: p.x, y: p.y }] };
      } else g = null;
      const nk = Math.min(base.k * MAX_ZOOM, Math.max(base.k, k));
      const [cx, cy] = clampPos(nk, nk === k ? tx : vw() / 2 - ((vw() / 2 - tx) * nk) / k, nk === k ? ty : vh() / 2 - ((vh() / 2 - ty) * nk) / k);
      node.classList.toggle('is-zoomed', nk > base.k * 1.02);
      animateTo(nk, cx, cy, 380);
      return;
    }
    const s = g.samples;
    const dt = Math.max(1, s[s.length - 1].t - s[0].t);
    const vx = (s[s.length - 1].x - s[0].x) / dt;
    const vy = (s[s.length - 1].y - s[0].y) / dt;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    const mode = g.mode;
    const pointerType = g.pointerType;
    g = null;
    if (mode === 'pan') {
      const [cx, cy] = clampPos(k, tx + vx * 140, ty + vy * 140);
      animateTo(k, cx, cy, 520);
    } else if (mode === 'swipe') {
      if (dx < -vw() * 0.16 || vx < -0.45) change(1);
      else if (dx > vw() * 0.16 || vx > 0.45) change(-1);
      else animateTo(base.k, base.x, base.y, 420);
    } else if (mode === 'dismiss') {
      if (Math.abs(dy) > 110 || Math.abs(vy) > 0.6) close();
      else {
        bg.style.opacity = '';
        ui.style.opacity = '';
        animateTo(base.k, base.x, base.y, 460);
      }
    } else if (e.type === 'pointerup') {
      // tap
      const now = performance.now();
      if (pointerType === 'mouse') {
        zoomed() ? animateTo(base.k, base.x, base.y).then(() => node.classList.remove('is-zoomed')) : zoomAt(2.5, e.clientX, e.clientY);
      } else if (now - lastTap < 300) {
        lastTap = 0;
        zoomed() ? animateTo(base.k, base.x, base.y).then(() => node.classList.remove('is-zoomed')) : zoomAt(2.5, e.clientX, e.clientY);
      } else lastTap = now;
    }
  };
  node.addEventListener('pointerup', end);
  node.addEventListener('pointercancel', end);

  node.addEventListener('wheel', (e) => {
    e.preventDefault();
    const f = Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0022));
    const nk = Math.min(base.k * MAX_ZOOM, Math.max(base.k, k * f));
    tx = e.clientX - ((e.clientX - tx) * nk) / k;
    ty = e.clientY - ((e.clientY - ty) * nk) / k;
    k = nk;
    [tx, ty] = clampPos();
    node.classList.toggle('is-zoomed', zoomed());
    apply();
  }, { passive: false });

  node.addEventListener('click', (e) => {
    if (e.target.closest('[data-x]')) close();
    const z = e.target.closest('[data-z]');
    if (z) zoomAt(Number(z.dataset.z) > 0 ? 1.6 : 1 / 1.6, vw() / 2, vh() / 2);
  });

  const onKey = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    else if (e.key === 'ArrowRight') change(1);
    else if (e.key === 'ArrowLeft') change(-1);
    else if (e.key === '+' || e.key === '=') zoomAt(1.6, vw() / 2, vh() / 2);
    else if (e.key === '-') zoomAt(1 / 1.6, vw() / 2, vh() / 2);
  };
  document.addEventListener('keydown', onKey, true);
  const onResize = () => { base = containBox({ left: 0, top: 0, width: vw(), height: vh() }, im.w, im.h); k = base.k; tx = base.x; ty = base.y; apply(); };
  window.addEventListener('resize', onResize);

  let closing = false;
  async function close() {
    if (closing) return;
    closing = true;
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', onResize);
    const target = getTarget ? getTarget(i) : null;
    const jobs = [animate(bg, [{ opacity: Number(bg.style.opacity || 1) }, { opacity: 0 }], { duration: 420 }), animate(ui, [{ opacity: 1 }, { opacity: 0 }], { duration: 200 })];
    if (target && target.isConnected) {
      // current on-screen box of the (possibly zoomed) image
      const cur = { left: tx, top: ty, width: im.w * k, height: im.h * k };
      img.style.visibility = 'hidden';
      const mo = morph({
        src: img.currentSrc || img.src, iw: im.w, ih: im.h,
        from: { rect: cur, fit: 'contain' },
        to: { rect: target.parentElement.getBoundingClientRect(), fit: target.dataset.fit || 'contain' },
        duration: 560, z: 410,
      });
      jobs.push(mo.finished);
    } else {
      jobs.push(animate(img, [{ opacity: 1 }, { opacity: 0 }], { duration: 300 }));
    }
    await Promise.all(jobs);
    node.remove();
  }

  return { close };
}
