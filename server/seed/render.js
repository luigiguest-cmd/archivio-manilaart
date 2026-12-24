'use strict';

/**
 * Tiny procedural "still life" renderer used only for the demo catalogue.
 * Every object is drawn as SVG with lathe-style shading (light from upper left),
 * a soft contact shadow and a seamless paper backdrop, so the demo looks like a
 * coherent set of product photographs without shipping binary files.
 */

const W = 1200;
const H = 1500;

/* ---------------- colour helpers ---------------- */

function hexToHsl(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return [h, s * 100, l * 100];
}

function shade(hex, dl, ds = 0) {
  const [h, s, l] = hexToHsl(hex);
  const L = Math.max(2, Math.min(98, l + dl * 100));
  const S = Math.max(0, Math.min(100, s + ds * 100));
  return `hsl(${h.toFixed(1)} ${S.toFixed(1)}% ${L.toFixed(1)}%)`;
}

let uid = 0;
const id = (p) => `${p}${++uid}`;

/* ---------------- geometry helpers ---------------- */

const f = (n) => Math.round(n * 10) / 10;

/** Catmull-Rom spline through points, as cubic bezier segments (current point = pts[0]). */
function curve(pts, smooth = true) {
  if (!smooth) return pts.slice(1).map(([x, y]) => `L${f(x)} ${f(y)}`).join(' ');
  let d = '';
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] || p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(p2[0])} ${f(p2[1])} `;
  }
  return d;
}

const E = 0.2; // ellipse ratio = camera slightly above the objects

/**
 * Draws a body of revolution.
 * profile: [[y, r], ...] in cm, y from 0 (top) to height (bottom).
 */
function lathe({ cx, bottom, s, profile, color, open = false, wall = 0.6, smooth = true, glass = false, gloss = 0, rings = 0, topLight = true }) {
  const height = profile[profile.length - 1][0];
  const top = bottom - height * s;
  const pts = profile.map(([y, r]) => [r * s, top + y * s]);
  const right = pts.map(([r, y]) => [cx + r, y]);
  const left = pts.map(([r, y]) => [cx - r, y]).reverse();
  const rTop = pts[0][0];
  const rBot = pts[pts.length - 1][0];
  const rMax = Math.max(...pts.map((p) => p[0]));
  const g = id('lg');
  const v = id('lv');
  const a = glass ? 0.55 : 1;

  let d = `M${f(cx - rTop)} ${f(top)} `;
  d += rTop > 0 ? `A${f(rTop)} ${f(rTop * E)} 0 0 1 ${f(cx + rTop)} ${f(top)} ` : '';
  d += curve(right, smooth);
  d += rBot > 0 ? `A${f(rBot)} ${f(rBot * E)} 0 0 1 ${f(cx - rBot)} ${f(bottom)} ` : '';
  d += curve(left, smooth) + 'Z';

  const defs = `
    <linearGradient id="${g}" gradientUnits="userSpaceOnUse" x1="${f(cx - rMax)}" y1="0" x2="${f(cx + rMax)}" y2="0">
      <stop offset="0" stop-color="${shade(color, -0.26)}" stop-opacity="${a}"/>
      <stop offset="0.13" stop-color="${shade(color, -0.09)}" stop-opacity="${a}"/>
      <stop offset="0.31" stop-color="${shade(color, 0.1)}" stop-opacity="${a * 0.9}"/>
      <stop offset="0.45" stop-color="${shade(color, 0.05)}" stop-opacity="${a * 0.9}"/>
      <stop offset="0.72" stop-color="${shade(color, -0.07)}" stop-opacity="${a}"/>
      <stop offset="0.92" stop-color="${shade(color, -0.2)}" stop-opacity="${a}"/>
      <stop offset="1" stop-color="${shade(color, -0.3)}" stop-opacity="${a}"/>
    </linearGradient>
    <linearGradient id="${v}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity="${topLight ? 0.10 : 0}"/>
      <stop offset="0.55" stop-color="#fff" stop-opacity="0"/>
      <stop offset="1" stop-color="#2a1d10" stop-opacity="0.16"/>
    </linearGradient>`;

  let body = `<path d="${d}" fill="url(#${g})"/><path d="${d}" fill="url(#${v})"/>`;

  if (gloss || glass) {
    const hl = id('hl');
    const x = cx - rMax * 0.42;
    body += `<defs><linearGradient id="${hl}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity="0"/>
      <stop offset="0.25" stop-color="#fff" stop-opacity="${glass ? 0.75 : gloss}"/>
      <stop offset="0.8" stop-color="#fff" stop-opacity="${glass ? 0.35 : gloss * 0.4}"/>
      <stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
      <clipPath id="${hl}c"><path d="${d}"/></clipPath>
      <rect clip-path="url(#${hl}c)" x="${f(x)}" y="${f(top)}" width="${f(rMax * 0.09)}" height="${f(height * s)}" fill="url(#${hl})"/>`;
    if (glass) {
      body += `<path d="${d}" fill="none" stroke="${shade(color, -0.25)}" stroke-opacity=".35" stroke-width="1.5"/>`;
    }
  }

  if (rings) {
    const clip = id('rc');
    body += `<clipPath id="${clip}"><path d="${d}"/></clipPath><g clip-path="url(#${clip})" fill="none" stroke="${shade(color, -0.2)}" stroke-opacity=".35" stroke-width="1.4">`;
    for (let i = 1; i <= rings; i++) {
      const y = top + (height * s * i) / (rings + 1);
      body += `<path d="M${f(cx - rMax)} ${f(y)} A${f(rMax)} ${f(rMax * E)} 0 0 0 ${f(cx + rMax)} ${f(y)}"/>`;
    }
    body += '</g>';
  }

  if (open && rTop > 0) {
    const inner = Math.max(1, rTop - wall * s);
    const ig = id('ig');
    body += `<defs><linearGradient id="${ig}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${shade(color, -0.42)}"/>
      <stop offset="1" stop-color="${shade(color, -0.18)}"/></linearGradient></defs>
      <ellipse cx="${f(cx)}" cy="${f(top)}" rx="${f(rTop)}" ry="${f(rTop * E)}" fill="${shade(color, 0.06)}"/>
      <ellipse cx="${f(cx)}" cy="${f(top)}" rx="${f(inner)}" ry="${f(inner * E)}" fill="url(#${ig})" ${glass ? 'fill-opacity=".5"' : ''}/>`;
  } else if (rTop > 0) {
    body += `<ellipse cx="${f(cx)}" cy="${f(top)}" rx="${f(rTop)}" ry="${f(rTop * E)}" fill="${shade(color, 0.08)}" ${glass ? 'fill-opacity=".6"' : ''}/>
      <ellipse cx="${f(cx - rTop * 0.12)}" cy="${f(top - rTop * E * 0.1)}" rx="${f(rTop * 0.7)}" ry="${f(rTop * E * 0.6)}" fill="#fff" fill-opacity=".08"/>`;
  }

  return { svg: `<defs>${defs}</defs>${body}`, top, bottom, rMax, rBot, cx };
}

function contactShadow(cx, y, rx, strength = 1) {
  const fl = id('bl');
  const fl2 = id('bl');
  return `<defs>
      <filter id="${fl}" x="-50%" y="-200%" width="200%" height="500%"><feGaussianBlur stdDeviation="${f(rx * 0.16)}"/></filter>
      <filter id="${fl2}" x="-50%" y="-200%" width="200%" height="500%"><feGaussianBlur stdDeviation="${f(rx * 0.05 + 2)}"/></filter>
    </defs>
    <ellipse cx="${f(cx + rx * 0.55)}" cy="${f(y + 4)}" rx="${f(rx * 1.6)}" ry="${f(rx * E * 1.5)}" fill="#3b2f22" opacity="${0.16 * strength}" filter="url(#${fl})"/>
    <ellipse cx="${f(cx + rx * 0.06)}" cy="${f(y + 2)}" rx="${f(rx * 1.04)}" ry="${f(rx * E * 0.85)}" fill="#2b2016" opacity="${0.32 * strength}" filter="url(#${fl2})"/>`;
}

function sphere(cx, cy, r, color, { glass = false, opacity = 1 } = {}) {
  const g = id('sg');
  return `<defs><radialGradient id="${g}" cx="0.36" cy="0.32" r="0.75">
      <stop offset="0" stop-color="${shade(color, glass ? 0.25 : 0.14)}" stop-opacity="${glass ? 0.85 : opacity}"/>
      <stop offset="0.55" stop-color="${shade(color, -0.02)}" stop-opacity="${glass ? 0.45 : opacity}"/>
      <stop offset="1" stop-color="${shade(color, -0.3)}" stop-opacity="${glass ? 0.7 : opacity}"/>
    </radialGradient></defs>
    <circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}" fill="url(#${g})"/>
    ${glass ? `<ellipse cx="${f(cx - r * 0.38)}" cy="${f(cy - r * 0.42)}" rx="${f(r * 0.18)}" ry="${f(r * 0.1)}" transform="rotate(-35 ${f(cx - r * 0.38)} ${f(cy - r * 0.42)})" fill="#fff" opacity=".8"/>
    <circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}" fill="none" stroke="${shade(color, -0.3)}" stroke-opacity=".3" stroke-width="1.5"/>` : ''}`;
}

/** A pebble/ellipsoid seen from slightly above. */
function pebble(cx, cy, rx, ry, color) {
  const g = id('pg');
  return `<defs><radialGradient id="${g}" cx="0.4" cy="0.3" r="0.8">
      <stop offset="0" stop-color="${shade(color, 0.12)}"/>
      <stop offset="0.6" stop-color="${shade(color, -0.03)}"/>
      <stop offset="1" stop-color="${shade(color, -0.25)}"/></radialGradient></defs>
    <ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(rx)}" ry="${f(ry)}" fill="url(#${g})"/>`;
}

/** A box (front face + top face) with optional rounded front ends. */
function box(x, y, w, h, depth, color, { round = 0, grain = false } = {}) {
  const gf = id('bf');
  const dy = depth * E;
  let s = `<defs><linearGradient id="${gf}" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="${shade(color, -0.12)}"/><stop offset="0.3" stop-color="${shade(color, 0.02)}"/>
      <stop offset="1" stop-color="${shade(color, -0.1)}"/></linearGradient></defs>
    <path d="M${f(x + round)} ${f(y - dy)} L${f(x + w - round)} ${f(y - dy)} Q${f(x + w + 6)} ${f(y - dy)} ${f(x + w)} ${f(y)} L${f(x)} ${f(y)} Q${f(x - 6)} ${f(y - dy)} ${f(x + round)} ${f(y - dy)}Z" fill="${shade(color, 0.09)}"/>
    <rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="${f(round)}" fill="url(#${gf})"/>
    <rect x="${f(x)}" y="${f(y + h * 0.6)}" width="${f(w)}" height="${f(h * 0.4)}" rx="${f(round)}" fill="#2a1d10" opacity=".07"/>`;
  if (grain) {
    for (let i = 1; i < 5; i++) {
      const yy = y + (h * i) / 5;
      s += `<path d="M${f(x + 4)} ${f(yy)} C${f(x + w * 0.3)} ${f(yy - 3)} ${f(x + w * 0.6)} ${f(yy + 3)} ${f(x + w - 4)} ${f(yy)}" stroke="${shade(color, -0.18)}" stroke-opacity=".35" fill="none" stroke-width="1.2"/>`;
    }
  }
  return s;
}

/* ---------------- backdrop ---------------- */

const PALETTES = {
  ivory: { wall: '#efe9df', floor: '#e2d9c9' },
  stone: { wall: '#e3dccf', floor: '#d1c6b3' },
  sage: { wall: '#e1e3d9', floor: '#cdd1c2' },
  blush: { wall: '#eee2d8', floor: '#dfcdbf' },
  clay: { wall: '#e6d8c8', floor: '#d4bfa9' },
};

function backdrop(paletteName, horizon) {
  const p = PALETTES[paletteName] || PALETTES.ivory;
  const g = id('bg');
  const spot = id('sp');
  const noise = id('nz');
  return {
    color: p.wall,
    svg: `<defs>
      <linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="${shade(p.wall, 0.015)}"/>
        <stop offset="${(horizon / H - 0.06).toFixed(3)}" stop-color="${p.wall}"/>
        <stop offset="${(horizon / H + 0.04).toFixed(3)}" stop-color="${p.floor}"/>
        <stop offset="1" stop-color="${shade(p.floor, -0.03)}"/>
      </linearGradient>
      <radialGradient id="${spot}" cx="0.42" cy="0.38" r="0.7">
        <stop offset="0" stop-color="#fff" stop-opacity=".38"/>
        <stop offset="1" stop-color="#fff" stop-opacity="0"/>
      </radialGradient>
      <filter id="${noise}"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" stitchTiles="stitch"/>
        <feColorMatrix values="0 0 0 0 0.3  0 0 0 0 0.25  0 0 0 0 0.2  0 0 0 .55 0"/></filter>
    </defs>
    <rect width="${W}" height="${H}" fill="url(#${g})"/>
    <rect width="${W}" height="${H}" fill="url(#${spot})"/>
    <rect width="${W}" height="${H}" filter="url(#${noise})" opacity=".09"/>`,
  };
}

/**
 * Renders a scene.
 * @param draw   (ctx) => svg string. ctx = { cx, ground, s } (s = px per cm)
 * @param opts   { palette, size: [wCm, hCm], zoom, focusY, shift, wall }
 */
function scene(draw, opts = {}) {
  uid = 0;
  const horizon = opts.wall ? H * 1.2 : H * 0.7;
  const bg = backdrop(opts.palette || 'ivory', horizon);
  const [wCm, hCm] = opts.size || [30, 30];
  const fill = opts.fill || 0.56;
  const s = Math.min((H * fill) / hCm, (W * (opts.maxW || 0.62)) / wCm);
  const ground = opts.wall ? H * 0.5 + (hCm * s) / 2 : H * 0.79;
  const cx = W / 2 + (opts.shift || 0) * W;
  const content = draw({ cx, ground, s });

  let vb = `0 0 ${W} ${H}`;
  if (opts.zoom && opts.zoom > 1) {
    const vw = W / opts.zoom;
    const vh = H / opts.zoom;
    const fy = opts.focusY != null ? opts.focusY : 0.5;
    const objTop = ground - hCm * s;
    const focus = objTop + (ground - objTop) * fy;
    const x = Math.max(0, Math.min(W - vw, cx - vw / 2 + (opts.focusX || 0) * W));
    const y = Math.max(0, Math.min(H - vh, focus - vh / 2));
    vb = `${f(x)} ${f(y)} ${f(vw)} ${f(vh)}`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="${W}" height="${H}">${bg.svg}${content}</svg>`;
  return { svg, color: bg.color, width: W, height: H };
}

module.exports = { scene, lathe, sphere, pebble, box, contactShadow, shade, E, W, H, f, id };
