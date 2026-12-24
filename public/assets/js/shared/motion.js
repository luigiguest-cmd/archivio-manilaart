// Motion primitives: WAAPI wrappers, FLIP for lists, and an aspect-aware
// shared-element "morph" that carries an image from one box to another.

export const EASE = {
  out: 'cubic-bezier(0.16, 1, 0.3, 1)',
  in: 'cubic-bezier(0.7, 0, 0.84, 0)',
  inOut: 'cubic-bezier(0.65, 0, 0.35, 1)',
  spring: 'cubic-bezier(0.34, 1.4, 0.64, 1)',
  soft: 'cubic-bezier(0.22, 1, 0.36, 1)',
};

export const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** el.animate() that resolves when done; respects reduced motion. */
export function animate(el, keyframes, opts = {}) {
  if (!el || !el.animate) return Promise.resolve();
  const o = { duration: 400, easing: EASE.out, fill: 'both', ...opts };
  if (reduced()) { o.duration = 1; o.delay = 0; }
  const a = el.animate(keyframes, o);
  return a.finished.then(() => a).catch(() => a);
}

/** Commits the final styles of a finished fill:'both' animation, then cancels it. */
export function settle(anim) {
  if (!anim) return;
  try { anim.commitStyles(); } catch { /* element detached */ }
  anim.cancel();
}

export function stagger(els, keyframes, { delay = 0, step = 40, max = 12, ...opts } = {}) {
  return Promise.all(
    Array.from(els).map((el, i) => animate(el, keyframes, { delay: delay + Math.min(i, max) * step, ...opts }))
  );
}

/* ------------------------------------------------------------------ */
/* FLIP for keyed children                                             */
/* ------------------------------------------------------------------ */

/**
 * Records the boxes of `[data-key]` children of `container`, runs `mutate()`,
 * then animates every surviving child from its old box to the new one.
 * New children fade/rise in. Returns a promise.
 */
export async function flip(container, mutate, { duration = 620, easing = EASE.out, enter = true, uniform = false } = {}) {
  const before = new Map();
  for (const c of container.querySelectorAll(':scope > [data-key]')) {
    before.set(c.dataset.key, c.getBoundingClientRect());
  }
  await mutate();
  if (reduced()) return;
  const jobs = [];
  let i = 0;
  const vh = window.innerHeight;
  for (const c of container.querySelectorAll(':scope > [data-key]')) {
    const now = c.getBoundingClientRect();
    const old = before.get(c.dataset.key);
    if (old) {
      const dx = old.left - now.left;
      const dy = old.top - now.top;
      const sx = old.width / now.width;
      const sy = uniform ? sx : old.height / now.height;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(sx - 1) < 0.01) continue;
      // Skip items far outside the viewport both before and after.
      if ((old.bottom < -200 || old.top > vh + 200) && (now.bottom < -200 || now.top > vh + 200)) continue;
      jobs.push(
        animate(c, [
          { transformOrigin: '0 0', transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` },
          { transformOrigin: '0 0', transform: 'none' },
        ], { duration, easing, fill: 'none' })
      );
    } else if (enter && now.top < vh + 100) {
      jobs.push(
        animate(c, [
          { opacity: 0, transform: 'translateY(28px)' },
          { opacity: 1, transform: 'none' },
        ], { duration: duration * 0.9, delay: 80 + Math.min(i++, 10) * 35, easing, fill: 'backwards' })
      );
    }
  }
  await Promise.all(jobs);
}

/* ------------------------------------------------------------------ */
/* Shared-element morph                                                */
/* ------------------------------------------------------------------ */

/** Box occupied by an image of natural size iw×ih drawn into rect r with object-fit `fit`. */
function fitBox(r, iw, ih, fit) {
  const s = fit === 'cover' ? Math.max(r.width / iw, r.height / ih) : Math.min(r.width / iw, r.height / ih);
  const w = iw * s;
  const h = ih * s;
  return { x: r.left + (r.width - w) / 2, y: r.top + (r.height - h) / 2, w, h };
}

function visible(r, d) {
  const x1 = Math.max(r.left, d.x);
  const y1 = Math.max(r.top, d.y);
  const x2 = Math.min(r.left + r.width, d.x + d.w);
  const y2 = Math.min(r.top + r.height, d.y + d.h);
  return { x: x1, y: y1, w: Math.max(0, x2 - x1), h: Math.max(0, y2 - y1) };
}

function geometry(rect, iw, ih, fit, base) {
  const d = fitBox(rect, iw, ih, fit);
  const v = visible(rect, d);
  const k = d.w / base.w;
  const inset = [
    (v.y - d.y) / k,
    (d.x + d.w - (v.x + v.w)) / k,
    (d.y + d.h - (v.y + v.h)) / k,
    (v.x - d.x) / k,
  ];
  return {
    transform: `translate(${d.x - base.x}px, ${d.y - base.y}px) scale(${k})`,
    clipPath: `inset(${inset.map((n) => `${Math.max(0, n).toFixed(2)}px`).join(' ')})`,
  };
}

/**
 * Animates an image from one rect to another, morphing between their crops.
 * from/to: { rect: DOMRect, fit: 'cover'|'contain' }
 * The ghost is appended to `layer` (fixed, full-viewport) and removed afterwards
 * unless `keep` is true (the caller then removes it).
 */
export function morph({ src, iw, ih, color, from, to, layer = document.body, duration = 760, easing = EASE.out, keep = false, z = 200, fade }) {
  iw = iw || 1000;
  ih = ih || 1000;
  // The ghost is the full image, sized as it appears in the destination.
  const base = fitBox(to.rect, iw, ih, to.fit);
  const ghost = document.createElement('div');
  ghost.className = 'morph-ghost';
  Object.assign(ghost.style, {
    position: 'fixed',
    left: `${base.x}px`,
    top: `${base.y}px`,
    width: `${base.w}px`,
    height: `${base.h}px`,
    zIndex: z,
    transformOrigin: '0 0',
    pointerEvents: 'none',
    backgroundColor: color || 'transparent',
    backgroundImage: `url("${src}")`,
    backgroundSize: '100% 100%',
    willChange: 'transform, clip-path',
  });
  layer.appendChild(ghost);
  const a = geometry(from.rect, iw, ih, from.fit, base);
  const b = geometry(to.rect, iw, ih, to.fit, base);
  const frames = [a, b];
  if (fade) {
    frames[0].opacity = fade[0];
    frames[1].opacity = fade[1];
  }
  const done = animate(ghost, frames, { duration, easing });
  return {
    ghost,
    finished: done.then(() => { if (!keep) ghost.remove(); return ghost; }),
  };
}

/** Splits text into masked lines/words for a reveal; returns inner spans. */
export function splitWords(node) {
  const words = node.textContent.trim().split(/\s+/);
  node.innerHTML = words.map((w) => `<span class="reveal-line" style="display:inline-block"><span>${w.replace(/</g, '&lt;')}</span></span>`).join(' ');
  return Array.from(node.querySelectorAll('.reveal-line > span'));
}

export function revealText(node, { delay = 0, step = 45, duration = 900 } = {}) {
  if (!node) return Promise.resolve();
  const spans = splitWords(node);
  return stagger(spans, [
    { transform: 'translateY(105%)' },
    { transform: 'none' },
  ], { delay, step, duration, easing: EASE.out });
}
