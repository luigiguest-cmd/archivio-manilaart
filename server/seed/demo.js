'use strict';

const fs = require('fs');
const path = require('path');
const { db, UPLOAD_DIR, syncAllOrder } = require('../db');
const { scene, lathe, sphere, pebble, box, contactShadow, shade, E, f } = require('./render');

/* ================================================================== */
/* Object drawings                                                      */
/* ================================================================== */

const L = (o) => lathe(o).svg;

const DRAW = {
  amphora: (c) => ({ cx, ground, s }) => {
    const prof = [[0, 4.2], [1.2, 3.9], [5, 3.4], [9, 6.5], [14, 9], [20, 8.6], [27, 6], [31, 4.4], [32, 4.6]];
    return contactShadow(cx, ground, 4.6 * s * 1.6) + L({ cx, bottom: ground, s, profile: prof, color: c, open: true, wall: 0.7, gloss: 0.12 });
  },
  column: (c) => ({ cx, ground, s }) => {
    const prof = [[0, 6.4], [2, 6.6], [40, 6.9], [45, 7]];
    return contactShadow(cx, ground, 7 * s * 1.3) + L({ cx, bottom: ground, s, profile: prof, color: c, open: true, wall: 1.1, smooth: false, rings: 5 });
  },
  bottle: (c) => ({ cx, ground, s }) => {
    const prof = [[0, 1.7], [1, 1.6], [7, 1.5], [11, 3.6], [14, 6.8], [22, 7.3], [27, 6.6], [28, 6.2]];
    return contactShadow(cx, ground, 6.4 * s * 1.4) + L({ cx, bottom: ground, s, profile: prof, color: c, open: true, wall: 0.4, gloss: 0.06 });
  },
  mushroomLamp: (shadeColor, metal) => ({ cx, ground, s }) => {
    let out = contactShadow(cx, ground, 10 * s, 1);
    out += L({ cx, bottom: ground, s, profile: [[0, 9], [1.2, 9.5], [1.6, 9.4]], color: metal, smooth: false, gloss: 0.3 });
    out += L({ cx, bottom: ground - 1.4 * s, s, profile: [[0, 1], [20, 1.2]], color: metal, smooth: false, gloss: 0.4 });
    const dome = lathe({ cx, bottom: ground - 19 * s, s, profile: [[0, 0], [1.2, 6], [3.6, 10], [7, 12.6], [12, 13], [13, 12.8]], color: shadeColor, gloss: 0.15 });
    // warm inner glow under the dome
    out += `<ellipse cx="${f(cx)}" cy="${f(ground - 19 * s)}" rx="${f(12.6 * s)}" ry="${f(12.6 * s * E)}" fill="${shade(shadeColor, -0.12)}"/>`;
    out += dome.svg;
    return out;
  },
  pillarLamp: (stone, glassColor) => ({ cx, ground, s }) => {
    let out = contactShadow(cx, ground, 8 * s);
    out += L({ cx, bottom: ground, s, profile: [[0, 7.5], [26, 7.5]], color: stone, smooth: false, rings: 7 });
    out += sphere(cx, ground - 26 * s - 9.2 * s, 10 * s, glassColor, { glass: true });
    out += `<circle cx="${f(cx)}" cy="${f(ground - 35 * s)}" r="${f(4 * s)}" fill="#fff6dd" opacity=".55"/>`;
    return out;
  },
  stool: (c) => ({ cx, ground, s }) => {
    const prof = [[0, 17], [3, 17.5], [10, 15], [22, 13.5], [35, 15.5], [42, 17.5], [45, 17]];
    return contactShadow(cx, ground, 17 * s * 1.15) + L({ cx, bottom: ground, s, profile: prof, color: c, rings: 9 });
  },
  spool: (c) => ({ cx, ground, s }) => {
    const prof = [[0, 25], [5, 25], [5.6, 11], [36, 11], [36.6, 21], [42, 21]];
    return contactShadow(cx, ground, 21 * s * 1.15) + L({ cx, bottom: ground, s, profile: prof, color: c, smooth: false, rings: 6 });
  },
  mirror: (frame) => ({ cx, ground, s }) => {
    const r = 30 * s;
    const cy = ground - r;
    const sh = 'shm';
    const fg = 'frm';
    const mg = 'mir';
    return `<defs>
      <filter id="${sh}" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="${f(r * 0.06)}"/></filter>
      <linearGradient id="${fg}" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="${shade(frame, 0.18)}"/><stop offset="0.45" stop-color="${shade(frame, -0.05)}"/>
        <stop offset="0.55" stop-color="${shade(frame, 0.08)}"/><stop offset="1" stop-color="${shade(frame, -0.22)}"/></linearGradient>
      <linearGradient id="${mg}" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#d9d6cf"/><stop offset="0.38" stop-color="#c8c5bd"/>
        <stop offset="0.4" stop-color="#ecebe6"/><stop offset="0.47" stop-color="#ecebe6"/>
        <stop offset="0.49" stop-color="#c3c0b8"/><stop offset="1" stop-color="#a9a59c"/></linearGradient>
    </defs>
    <circle cx="${f(cx + r * 0.08)}" cy="${f(cy + r * 0.12)}" r="${f(r)}" fill="#3b2f22" opacity=".22" filter="url(#${sh})"/>
    <circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}" fill="url(#${fg})"/>
    <circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r * 0.93)}" fill="url(#${mg})"/>
    <circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r * 0.93)}" fill="none" stroke="${shade(frame, -0.3)}" stroke-opacity=".5" stroke-width="2"/>`;
  },
  clock: (face, frame) => ({ cx, ground, s }) => {
    const r = 20 * s;
    const cy = ground - r;
    let ticks = '';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const r1 = r * (i % 3 === 0 ? 0.74 : 0.8), r2 = r * 0.86;
      ticks += `<line x1="${f(cx + Math.sin(a) * r1)}" y1="${f(cy - Math.cos(a) * r1)}" x2="${f(cx + Math.sin(a) * r2)}" y2="${f(cy - Math.cos(a) * r2)}" stroke="${frame}" stroke-width="${i % 3 === 0 ? 4 : 2}"/>`;
    }
    const hand = (deg, len, w) => {
      const a = (deg * Math.PI) / 180;
      return `<line x1="${f(cx)}" y1="${f(cy)}" x2="${f(cx + Math.sin(a) * r * len)}" y2="${f(cy - Math.cos(a) * r * len)}" stroke="${frame}" stroke-width="${w}"/>`;
    };
    return `<defs><filter id="cs" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="${f(r * 0.05)}"/></filter>
      <radialGradient id="cf" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="${shade(face, 0.04)}"/><stop offset="1" stop-color="${shade(face, -0.07)}"/></radialGradient></defs>
      <circle cx="${f(cx + r * 0.07)}" cy="${f(cy + r * 0.1)}" r="${f(r)}" fill="#3b2f22" opacity=".22" filter="url(#cs)"/>
      <circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}" fill="${frame}"/>
      <circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r * 0.95)}" fill="url(#cf)"/>
      ${ticks}${hand(305, 0.5, 6)}${hand(60, 0.72, 3.5)}${hand(180, 0.8, 1.5)}
      <circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r * 0.03)}" fill="${frame}"/>`;
  },
  bowl: (c) => ({ cx, ground, s }) => {
    const prof = [[0, 13], [2.5, 12.6], [5.5, 10.5], [8, 7], [9.2, 4.6], [10, 4.4]];
    return contactShadow(cx, ground, 6 * s * 1.6) + L({ cx, bottom: ground, s, profile: prof, color: c, open: true, wall: 0.6, gloss: 0.1 });
  },
  cups: (colors) => ({ cx, ground, s }) => {
    const cup = (x, y, col, k = 1) => {
      const prof = [[0, 4.2], [4, 4.1], [7, 3.6], [8.5, 2.8], [9, 2.7]].map(([a, b]) => [a * k, b * k]);
      const h = 9 * k;
      const handle = `<path d="M${f(x + 3.9 * k * s)} ${f(y - h * 0.75 * s)} c${f(3.2 * k * s)} 0 ${f(3.2 * k * s)} ${f(4.4 * k * s)} ${f(-0.2 * k * s)} ${f(4.6 * k * s)}" fill="none" stroke="${shade(col, -0.12)}" stroke-width="${f(1 * k * s)}" stroke-linecap="round"/>`;
      return contactShadow(x, y, 3 * k * s * 1.5, 0.8) + handle + L({ cx: x, bottom: y, s, profile: prof, color: col, open: true, wall: 0.35, gloss: 0.12 });
    };
    return cup(cx - 6 * s, ground - 7 * s, colors[0], 0.92) + cup(cx + 6.5 * s, ground - 7.5 * s, colors[1], 0.92)
      + cup(cx - 12 * s, ground, colors[2]) + cup(cx + 1 * s, ground + 1 * s, colors[3]);
  },
  carafe: (c) => ({ cx, ground, s }) => {
    const prof = [[0, 4], [1, 3.4], [6, 2.8], [10, 4.8], [16, 7.4], [24, 7.6], [27, 7]];
    let out = contactShadow(cx, ground, 7 * s * 1.3, 0.6);
    // water
    out += L({ cx, bottom: ground - 0.4 * s, s, profile: [[0, 7.2], [10, 7.2], [10.4, 6.6]], color: '#b8c9c9', glass: true, smooth: false });
    out += L({ cx, bottom: ground, s, profile: prof, color: c, open: true, wall: 0.25, glass: true });
    return out;
  },
  candles: (c) => ({ cx, ground, s }) => {
    const one = (x, y, h, r) => contactShadow(x, y, r * s * 1.2, 0.9)
      + L({ cx: x, bottom: y, s, profile: [[0, r], [h, r]], color: c, smooth: false })
      + `<line x1="${f(x)}" y1="${f(y - h * s)}" x2="${f(x + 0.2 * s)}" y2="${f(y - h * s - 1.4 * s)}" stroke="#2b2520" stroke-width="${f(0.25 * s)}" stroke-linecap="round"/>`;
    return one(cx + 7 * s, ground - 3 * s, 10, 3.6) + one(cx - 6.5 * s, ground - 1 * s, 15, 3.6) + one(cx + 1 * s, ground + 2 * s, 20, 3.6);
  },
  obelisk: (c, wax) => ({ cx, ground, s }) => {
    let out = contactShadow(cx, ground, 5 * s * 1.3);
    out += L({ cx, bottom: ground, s, profile: [[0, 2.2], [14, 3.4], [16, 5], [18, 5]], color: c, smooth: false, gloss: 0.12 });
    out += L({ cx, bottom: ground - 18 * s, s, profile: [[0, 1.1], [16, 1.1]], color: wax, smooth: false });
    out += `<line x1="${f(cx)}" y1="${f(ground - 34 * s)}" x2="${f(cx)}" y2="${f(ground - 35.3 * s)}" stroke="#2b2520" stroke-width="${f(0.2 * s)}"/>`;
    return out;
  },
  diffuser: (glassC) => ({ cx, ground, s }) => {
    let sticks = '';
    const angles = [-16, -8, -2, 6, 13];
    for (const a of angles) {
      const r = (a * Math.PI) / 180;
      const len = 26 * s;
      sticks += `<line x1="${f(cx)}" y1="${f(ground - 14 * s)}" x2="${f(cx + Math.sin(r) * len)}" y2="${f(ground - 14 * s - Math.cos(r) * len)}" stroke="#4a3a2c" stroke-width="${f(0.32 * s)}" stroke-linecap="round"/>`;
    }
    return contactShadow(cx, ground, 5 * s * 1.4, 0.7) + sticks
      + L({ cx, bottom: ground - 0.6 * s, s, profile: [[0, 4.6], [6, 4.6], [6.4, 4.2]], color: '#8b6b3d', glass: true, smooth: false })
      + L({ cx, bottom: ground, s, profile: [[0, 1.4], [2.5, 1.3], [4, 3.6], [6, 5], [14, 5]], color: glassC, glass: true, open: true, wall: 0.3 });
  },
  tray: (c) => ({ cx, ground, s }) => {
    const t = lathe({ cx: 0, bottom: 0, s, profile: [[0, 22], [3, 21.2], [3.4, 20.6]], color: c, smooth: false, gloss: 0.25 });
    return contactShadow(cx, ground, 22 * s * 1.25, 0.8) + `<g transform="translate(${f(cx)} ${f(ground)}) scale(1.35 1)">${t.svg}
      <ellipse cx="0" cy="${f(-3.4 * s)}" rx="${f(20 * s)}" ry="${f(20 * s * E)}" fill="${shade(c, -0.1)}"/>
      <ellipse cx="${f(-4 * s)}" cy="${f(-3.6 * s)}" rx="${f(10 * s)}" ry="${f(10 * s * E * 0.5)}" fill="#fff" opacity=".1"/></g>`;
  },
  pebbleDish: (c) => ({ cx, ground, s }) => {
    return contactShadow(cx, ground, 9 * s * 1.3, 0.8) + `<g transform="translate(${f(cx)} ${f(ground)}) scale(1.25 1)">${lathe({ cx: 0, bottom: 0, s, profile: [[0, 9], [1.4, 8.8], [3, 7.2]], color: c, open: true, wall: 1.2, gloss: 0.3 }).svg}</g>`;
  },
  stones: (colors) => ({ cx, ground, s }) => {
    let out = contactShadow(cx, ground, 13 * s * 1.1);
    const st = [[0, 13, 5.2, -1], [1, 10, 4.4, 1.2], [2, 7.6, 3.8, -0.6], [3, 5, 3.2, 0.5]];
    let y = ground;
    for (const [i, rx, ry, off] of st) {
      out += pebble(cx + off * s, y - ry * s, rx * s, ry * s, colors[i]);
      y -= ry * s * 1.7;
    }
    return out;
  },
  cushion: (c) => ({ cx, ground, s }) => {
    const w = 25 * s, h = 25 * s;
    const x = cx, y = ground - h + 1.5 * s;
    const p = `M${f(x - w)} ${f(y - h)} Q${f(x)} ${f(y - h + 3 * s)} ${f(x + w)} ${f(y - h)} Q${f(x + w - 3 * s)} ${f(y)} ${f(x + w)} ${f(y + h)} Q${f(x)} ${f(y + h - 3 * s)} ${f(x - w)} ${f(y + h)} Q${f(x - w + 3 * s)} ${f(y)} ${f(x - w)} ${f(y - h)}Z`;
    return contactShadow(cx, ground, 22 * s, 0.9) + `<defs><radialGradient id="cu" cx=".42" cy=".38" r=".75">
      <stop offset="0" stop-color="${shade(c, 0.08)}"/><stop offset=".7" stop-color="${shade(c, -0.03)}"/><stop offset="1" stop-color="${shade(c, -0.16)}"/></radialGradient>
      <pattern id="lin" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 3h6M3 0v6" stroke="${shade(c, -0.2)}" stroke-opacity=".18" stroke-width="1"/></pattern></defs>
      <path d="${p}" fill="url(#cu)"/><path d="${p}" fill="url(#lin)"/>
      <path d="${p}" fill="none" stroke="${shade(c, -0.18)}" stroke-width="2" stroke-dasharray="1 5" transform="translate(${f(x)} ${f(y)}) scale(.93) translate(${f(-x)} ${f(-y)})"/>`;
  },
  blanket: (colors) => ({ cx, ground, s }) => {
    let out = contactShadow(cx, ground, 30 * s, 0.9);
    let y = ground;
    const w = 56 * s;
    colors.forEach((c, i) => {
      const h = 7 * s;
      y -= h;
      out += box(cx - w / 2 + i * 1.2 * s, y, w - i * 2.4 * s, h, 40 * s, c, { round: 3 * s });
      // fringe
      for (let k = 0; k < 14; k++) {
        const fx = cx + w / 2 - i * 1.2 * s - 1;
        out += `<line x1="${f(fx)}" y1="${f(y + (k + 0.5) * (h / 14))}" x2="${f(fx + 2.4 * s)}" y2="${f(y + (k + 0.5) * (h / 14) + 1)}" stroke="${shade(c, -0.12)}" stroke-width="1.4"/>`;
      }
    });
    return out;
  },
  sphereDeco: (c) => ({ cx, ground, s }) => contactShadow(cx, ground, 7 * s * 1.1, 0.7) + sphere(cx, ground - 9.6 * s, 10 * s, c, { glass: true }),
  incense: (c) => ({ cx, ground, s }) => {
    const dish = lathe({ cx, bottom: ground, s, profile: [[0, 8], [1.5, 7.4], [2.4, 5.6]], color: c, open: true, wall: 0.8, gloss: 0.15 });
    const a = (-24 * Math.PI) / 180;
    const len = 26 * s;
    const sx = cx - 1 * s, sy = ground - 2.4 * s;
    return contactShadow(cx, ground, 8 * s * 1.25, 0.8) + dish.svg
      + `<line x1="${f(sx)}" y1="${f(sy)}" x2="${f(sx + Math.sin(-a) * len)}" y2="${f(sy - Math.cos(a) * len)}" stroke="#5a3b2a" stroke-width="${f(0.35 * s)}" stroke-linecap="round"/>
      <path d="M${f(sx + Math.sin(-a) * len)} ${f(sy - Math.cos(a) * len)} c${f(-3 * s)} ${f(-4 * s)} ${f(4 * s)} ${f(-7 * s)} ${f(0)} ${f(-13 * s)} s${f(3 * s)} ${f(-8 * s)} ${f(-1 * s)} ${f(-12 * s)}" fill="none" stroke="#8a8378" stroke-opacity=".35" stroke-width="${f(0.5 * s)}" stroke-linecap="round"/>`;
  },
  plate: (c) => ({ cx, ground, s }) => {
    const r = 16 * s;
    const cy = ground - r - 1 * s;
    return contactShadow(cx, ground, 10 * s, 0.9) + `<defs><radialGradient id="pl" cx=".5" cy=".5" r=".5">
        <stop offset="0" stop-color="${shade(c, 0.02)}"/><stop offset=".62" stop-color="${shade(c, 0.06)}"/>
        <stop offset=".7" stop-color="${shade(c, -0.1)}"/><stop offset=".78" stop-color="${shade(c, 0.08)}"/><stop offset="1" stop-color="${shade(c, -0.12)}"/></radialGradient>
        <linearGradient id="pll" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
      <rect x="${f(cx - 6 * s)}" y="${f(ground - 2 * s)}" width="${f(12 * s)}" height="${f(2 * s)}" fill="#3a332c"/>
      <circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}" fill="url(#pl)"/>
      <circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}" fill="url(#pll)"/>`;
  },
  bench: (c) => ({ cx, ground, s }) => {
    const w = 120 * s, top = 4 * s, legH = 40 * s, d = 34 * s;
    let out = contactShadow(cx, ground, w * 0.45, 0.9);
    const leg = (x, back) => `<rect x="${f(x)}" y="${f(ground - legH - (back ? d * E * 0.7 : 0))}" width="${f(4.5 * s)}" height="${f(legH)}" fill="${shade(c, back ? -0.22 : -0.08)}"/>`;
    out += leg(cx - w / 2 + 8 * s, true) + leg(cx + w / 2 - 12 * s, true);
    out += leg(cx - w / 2 + 4 * s, false) + leg(cx + w / 2 - 8.5 * s, false);
    out += box(cx - w / 2, ground - legH - top, w, top, d, c, { grain: true });
    return out;
  },
};

/* ================================================================== */
/* Catalogue content                                                   */
/* ================================================================== */

const CATEGORIES = [
  { key: 'arredo', name: 'Arredamento', description: 'Sedute, tavolini, luci e specchi: complementi che definiscono uno spazio.' },
  { key: 'sedute', parent: 'arredo', name: 'Sedute', description: 'Sgabelli e panche dal disegno essenziale.' },
  { key: 'tavolini', parent: 'arredo', name: 'Tavolini', description: 'Piani d’appoggio in pietra e legno.' },
  { key: 'luce', parent: 'arredo', name: 'Illuminazione', description: 'Lampade da tavolo e da appoggio.' },
  { key: 'specchi', parent: 'arredo', name: 'Specchi & pareti', description: 'Specchi, orologi e oggetti da parete.' },
  { key: 'oggetti', name: 'Oggettistica', description: 'Piccoli oggetti per abitare con cura: vasi, ceramiche, sculture.' },
  { key: 'vasi', parent: 'oggetti', name: 'Vasi', description: 'Forme scultoree in ceramica, gesso e gres.' },
  { key: 'ceramiche', parent: 'oggetti', name: 'Ceramiche', description: 'Pezzi fatti a mano, ognuno leggermente diverso.' },
  { key: 'candele', parent: 'oggetti', name: 'Candele & profumi', description: 'Cera naturale, diffusori e incensi.' },
  { key: 'contenitori', parent: 'oggetti', name: 'Vassoi & contenitori', description: 'Per ordinare, servire, custodire.' },
  { key: 'tavola', name: 'Tavola', description: 'Tazze, piatti e caraffe per la tavola di tutti i giorni.' },
  { key: 'tessile', name: 'Tessile', description: 'Lino, lana e fibre naturali.' },
  { key: 'regalo', name: 'Idee regalo', description: 'Una selezione di oggetti pensati per essere regalati.' },
];

const P = [
  {
    title: 'Vaso Anfora', subtitle: 'Ceramica smaltata, finitura opaca sabbia', cats: ['vasi', 'ceramiche', 'regalo'],
    price: 68, availability: 'available', quantity: 6, featured: 1, isNew: 1,
    dims: { h: 32, diameter: 18 }, weight: 1.4, materials: ['Ceramica'], finish: 'Smalto opaco', colors: [{ name: 'Sabbia', hex: '#d8c6a8' }],
    designer: 'Studio Fornace', origin: 'Italia', year: '2025', tags: ['fatto a mano', 'fiori secchi'],
    description: 'Un’anfora dalle proporzioni classiche, ridisegnata con un collo sottile e una spalla piena.\n\nModellata al tornio e smaltata a mano: ogni pezzo presenta piccole variazioni di tono che ne fanno un oggetto unico. Pensata per fiori secchi e rami, è impermeabile anche per fiori freschi.',
    care: 'Pulire con un panno umido. Non lavare in lavastoviglie.',
    draw: DRAW.amphora('#d8c6a8'), size: [18, 32], palettes: ['ivory', 'stone'],
  },
  {
    title: 'Vaso Colonna', subtitle: 'Gesso ceramico con scanalature orizzontali', cats: ['vasi'],
    price: 94, availability: 'low', quantity: 2,
    dims: { h: 45, diameter: 14 }, weight: 2.1, materials: ['Gesso ceramico', 'Resina'], finish: 'Grezzo naturale', colors: [{ name: 'Gesso', hex: '#efe9de' }],
    designer: 'Studio Fornace', origin: 'Italia', year: '2024', tags: ['architettonico'],
    description: 'Una colonna minimale con anelli incisi a mano. Da sola su una consolle o in gruppo con altre altezze.\n\nL’interno è trattato con resina per contenere acqua.',
    care: 'Spolverare con pennello morbido. Evitare detergenti.',
    draw: DRAW.column('#ece5d8'), size: [14, 45], palettes: ['stone', 'sage'],
  },
  {
    title: 'Vaso Bottiglia Notte', subtitle: 'Gres nero cotto ad alta temperatura', cats: ['vasi', 'ceramiche'],
    price: 52, availability: 'available', quantity: 9,
    dims: { h: 28, diameter: 15 }, weight: 0.9, materials: ['Gres'], finish: 'Satinato', colors: [{ name: 'Nero carbone', hex: '#3a3633' }],
    origin: 'Portogallo', tags: ['monofiore'],
    description: 'Collo lungo per un solo stelo. Il gres nero, cotto a 1250°, ha una superficie satinata e calda al tatto.',
    draw: DRAW.bottle('#3d3935'), size: [15, 28], palettes: ['ivory', 'blush'],
  },
  {
    title: 'Lampada Fungo', subtitle: 'Vetro opale e ottone spazzolato', cats: ['luce', 'regalo'],
    price: 180, availability: 'available', quantity: 4, featured: 1,
    dims: { h: 34, diameter: 26 }, weight: 2.6, materials: ['Vetro soffiato', 'Ottone'], finish: 'Ottone spazzolato', colors: [{ name: 'Opale', hex: '#f4efe6' }, { name: 'Ottone', hex: '#b89558' }],
    designer: 'Laboratorio Muro', origin: 'Italia', year: '2025', tags: ['luce calda', 'dimmerabile'],
    description: 'La cupola in vetro opale diffonde una luce morbida e uniforme. Stelo e base in ottone pieno, spazzolato a mano.\n\nCavo in tessuto da 180 cm con interruttore dimmer.',
    care: 'Lampadina E14 LED max 6W, inclusa.',
    draw: DRAW.mushroomLamp('#f1ebe0', '#b89558'), size: [26, 34], palettes: ['blush', 'ivory'],
  },
  {
    title: 'Lampada Pilastro', subtitle: 'Travertino romano e sfera in vetro', cats: ['luce'],
    price: 420, availability: 'order', isNew: 1,
    dims: { h: 46, diameter: 20 }, weight: 6.8, materials: ['Travertino', 'Vetro'], finish: 'Travertino levigato', colors: [{ name: 'Travertino', hex: '#d9ccb4' }],
    designer: 'Laboratorio Muro', origin: 'Italia', edition: 'Su ordinazione, 4 settimane', tags: ['pietra'],
    description: 'Un pilastro in travertino pieno, tagliato e levigato a Tivoli, sorregge una sfera in vetro satinato.\n\nOgni blocco ha venature e porosità differenti.',
    draw: DRAW.pillarLamp('#d6c8ad', '#eef0ea'), size: [20, 46], palettes: ['sage', 'stone'],
  },
  {
    title: 'Sgabello Tamburo', subtitle: 'Frassino massello tornito', cats: ['sedute', 'regalo'],
    price: 240, availability: 'available', quantity: 3, featured: 1,
    dims: { h: 45, diameter: 35 }, weight: 4.2, materials: ['Frassino'], finish: 'Olio naturale', colors: [{ name: 'Frassino naturale', hex: '#c8a77d' }],
    designer: 'Bottega Rina', origin: 'Italia', year: '2023', tags: ['legno', 'tavolino'],
    description: 'Sgabello o tavolino d’appoggio, ricavato da un unico blocco di frassino. Le linee di tornitura restano visibili come una texture.',
    care: 'Ravvivare con olio di lino una volta l’anno.',
    draw: DRAW.stool('#c8a77d'), size: [35, 45], palettes: ['ivory', 'clay'],
  },
  {
    title: 'Tavolino Rocchetto', subtitle: 'Travertino, pezzo unico', cats: ['tavolini'],
    price: 690, availability: 'unique', quantity: 1, featured: 1,
    dims: { h: 42, diameter: 50 }, weight: 38, materials: ['Travertino'], finish: 'Spazzolato', colors: [{ name: 'Travertino', hex: '#d9ccb4' }],
    designer: 'Laboratorio Muro', origin: 'Italia', edition: 'Pezzo unico', tags: ['pietra', 'salotto'],
    description: 'Tre elementi in travertino sovrapposti a secco. Il blocco di partenza era un residuo di cava: ne è uscito un solo esemplare.',
    care: 'Trattato con idrorepellente. Asciugare subito liquidi acidi.',
    draw: DRAW.spool('#d9ccb4'), size: [50, 42], palettes: ['stone', 'ivory'],
  },
  {
    title: 'Specchio Luna', subtitle: 'Cornice in ottone, Ø 60 cm', cats: ['specchi', 'regalo'],
    price: 260, availability: 'available', quantity: 5,
    dims: { w: 60, d: 3, h: 60 }, weight: 5.5, materials: ['Ottone', 'Specchio'], finish: 'Ottone anticato', colors: [{ name: 'Ottone', hex: '#b89558' }],
    origin: 'Italia', tags: ['ingresso'],
    description: 'Uno specchio rotondo con una sottile cornice in ottone anticato. Gancio a scomparsa per il fissaggio a parete.',
    draw: DRAW.mirror('#b89558'), size: [60, 60], wall: true, palettes: ['blush', 'sage'],
  },
  {
    title: 'Orologio Meridiana', subtitle: 'Da parete, movimento silenzioso', cats: ['specchi', 'regalo'],
    price: 98, availability: 'available', quantity: 7,
    dims: { w: 40, d: 4, h: 40 }, weight: 1.1, materials: ['Acciaio', 'Carta cotone'], colors: [{ name: 'Avorio', hex: '#f3eee5' }, { name: 'Nero', hex: '#2b2926' }],
    designer: 'Studio Fornace', tags: ['silenzioso'],
    description: 'Quadrante in carta di cotone e cassa in acciaio verniciato. Meccanismo al quarzo a scorrimento continuo, senza ticchettio.',
    care: 'Una batteria AA (non inclusa).',
    draw: DRAW.clock('#f3eee5', '#2b2926'), size: [40, 40], wall: true, palettes: ['ivory', 'stone'],
  },
  {
    title: 'Ciotola Onda', subtitle: 'Ceramica fatta a mano, verde salvia', cats: ['ceramiche', 'tavola', 'regalo'],
    price: 38, availability: 'available', quantity: 14, isNew: 1,
    dims: { h: 10, diameter: 26 }, weight: 0.8, materials: ['Ceramica'], finish: 'Smalto lucido', colors: [{ name: 'Salvia', hex: '#a9b3a5' }],
    designer: 'Bottega Rina', origin: 'Italia', tags: ['servire', 'fatto a mano'],
    description: 'Ampia e bassa, per insalate, frutta o semplicemente da lasciare vuota al centro del tavolo.',
    care: 'Lavabile in lavastoviglie.',
    draw: DRAW.bowl('#a9b3a5'), size: [26, 10], fill: 0.4, palettes: ['ivory', 'sage'],
  },
  {
    title: 'Tazze Mattino', subtitle: 'Set di 4, gres colorato', cats: ['tavola', 'regalo'],
    price: 56, availability: 'available', quantity: 10, featured: 1,
    dims: { h: 9, diameter: 8.5 }, weight: 1.2, materials: ['Gres'], finish: 'Smalto semi-lucido', colors: [{ name: 'Avena', hex: '#c9b7a1' }, { name: 'Terracotta', hex: '#b56b4b' }, { name: 'Salvia', hex: '#a9b3a5' }, { name: 'Latte', hex: '#efe8dc' }],
    origin: 'Portogallo', tags: ['colazione', 'set'], giftWrap: 1,
    description: 'Quattro tazze in quattro colori, capienza 250 ml. Il manico ad anello sottile è pensato per una presa naturale.',
    care: 'Lavabili in lavastoviglie e microonde.',
    draw: DRAW.cups(['#c9b7a1', '#a9b3a5', '#b56b4b', '#efe8dc']), size: [34, 18], fill: 0.45, palettes: ['blush', 'ivory'],
  },
  {
    title: 'Caraffa Fonte', subtitle: 'Vetro borosilicato soffiato', cats: ['tavola'],
    price: 44, availability: 'available', quantity: 8,
    dims: { h: 27, diameter: 15 }, weight: 0.6, materials: ['Vetro borosilicato'], colors: [{ name: 'Trasparente', hex: '#e6ece9' }],
    tags: ['acqua'],
    description: 'Un litro di capienza, vetro sottile e resistente agli sbalzi termici. Il collo stretto trattiene il ghiaccio.',
    care: 'Lavabile in lavastoviglie.',
    draw: DRAW.carafe('#cdd8d4'), size: [15, 27], palettes: ['sage', 'ivory'],
  },
  {
    title: 'Candele Cera d’api', subtitle: 'Set di 3 candele a colonna', cats: ['candele', 'regalo'],
    price: 24, availability: 'available', quantity: 30, giftWrap: 1,
    dims: { h: 20, diameter: 7 }, materials: ['Cera d’api', 'Cotone'], colors: [{ name: 'Miele', hex: '#e8cf8a' }],
    origin: 'Italia', tags: ['naturale', 'non profumate'],
    description: 'Cera d’api pura colata a mano, stoppino in cotone. Bruciano lente e senza fumo, con un leggero profumo di miele.\n\nAltezze 10, 15 e 20 cm.',
    care: 'Accorciare lo stoppino a 5 mm prima di ogni accensione.',
    draw: DRAW.candles('#e3c983'), size: [26, 24], palettes: ['clay', 'ivory'],
  },
  {
    title: 'Portacandela Obelisco', subtitle: 'Marmo bianco di Carrara', cats: ['candele'],
    price: 48, availability: 'low', quantity: 3,
    dims: { h: 18, diameter: 10 }, weight: 1.3, materials: ['Marmo di Carrara'], finish: 'Levigato', colors: [{ name: 'Bianco', hex: '#ece8e1' }],
    origin: 'Italia', tags: ['marmo'],
    description: 'Un piccolo obelisco tornito in marmo, per candele a stelo standard (Ø 2,2 cm).',
    draw: DRAW.obelisk('#e9e5dd', '#f3eee4'), size: [10, 35], palettes: ['stone', 'blush'],
  },
  {
    title: 'Diffusore Fico & Legno', subtitle: 'Fragranza per ambienti, 200 ml', cats: ['candele', 'regalo'],
    price: 39, availability: 'available', quantity: 22, isNew: 1, giftWrap: 1,
    dims: { h: 14, diameter: 10 }, materials: ['Vetro', 'Rattan'], colors: [{ name: 'Ambra', hex: '#c9a96e' }],
    origin: 'Italia', tags: ['profumo', 'casa'],
    description: 'Note verdi di foglia di fico su un fondo di cedro e legni chiari. Durata circa 3 mesi.',
    draw: DRAW.diffuser('#d9e0da'), size: [20, 40], palettes: ['sage', 'ivory'],
  },
  {
    title: 'Vassoio Laguna', subtitle: 'Legno laccato rosso ossido', cats: ['contenitori', 'regalo'],
    price: 72, availability: 'available', quantity: 6,
    dims: { w: 60, d: 44, h: 3.4 }, weight: 1.1, materials: ['Legno di betulla', 'Lacca'], finish: 'Laccato lucido', colors: [{ name: 'Rosso ossido', hex: '#6b2f26' }],
    tags: ['servire', 'ingresso'],
    description: 'Ovale, leggero, con bordo rialzato. Per servire o per raccogliere chiavi e piccoli oggetti all’ingresso.',
    draw: DRAW.tray('#6b2f26'), size: [60, 14], fill: 0.3, palettes: ['ivory', 'clay'],
  },
  {
    title: 'Svuotatasche Ciottolo', subtitle: 'Marmo verde Guatemala', cats: ['contenitori', 'regalo'],
    price: 35, availability: 'available', quantity: 11,
    dims: { w: 22, d: 18, h: 3 }, weight: 0.9, materials: ['Marmo verde'], finish: 'Lucido', colors: [{ name: 'Verde', hex: '#4f6356' }],
    tags: ['marmo', 'scrivania'],
    description: 'Un ciottolo scavato nel marmo verde, per anelli, chiavi o graffette.',
    draw: DRAW.pebbleDish('#4f6356'), size: [24, 12], fill: 0.3, maxW: 0.7, palettes: ['stone', 'ivory'],
  },
  {
    title: 'Scultura Equilibrio', subtitle: 'Pietre di fiume impilate', cats: ['oggetti', 'regalo'],
    price: 120, availability: 'unique', quantity: 1,
    dims: { h: 30, w: 26 }, weight: 3.4, materials: ['Pietra di fiume', 'Perno in ottone'], colors: [{ name: 'Grigio pietra', hex: '#8c8a85' }],
    designer: 'Bottega Rina', edition: 'Pezzo unico', tags: ['scultura'],
    description: 'Quattro pietre raccolte sul greto del fiume, forate e fissate su un perno nascosto. Un oggetto silenzioso, da libreria.',
    draw: DRAW.stones(['#8c8a85', '#b6b1a7', '#5e5b57', '#d1ccc2']), size: [26, 30], palettes: ['sage', 'ivory'],
  },
  {
    title: 'Cuscino Lino Grezzo', subtitle: '50 × 50 cm, lino lavato', cats: ['tessile'],
    price: 45, availability: 'available', quantity: 18,
    dims: { w: 50, h: 50 }, materials: ['Lino 100%', 'Imbottitura in piuma'], colors: [{ name: 'Naturale', hex: '#d6cbb8' }, { name: 'Ruggine', hex: '#a35b3c' }],
    origin: 'Lituania', tags: ['lino', 'divano'],
    description: 'Lino pesante lavato in pietra, morbido dal primo giorno. Imbottitura in piuma d’oca, chiusura con cerniera nascosta.',
    care: 'Fodera lavabile a 40°.',
    draw: DRAW.cushion('#d6cbb8'), size: [50, 52], palettes: ['blush', 'stone'],
  },
  {
    title: 'Plaid Merino', subtitle: 'Lana merino, 130 × 180 cm', cats: ['tessile', 'regalo'],
    price: 135, comparePrice: 160, availability: 'available', quantity: 5, giftWrap: 1, personalizable: 1,
    dims: { w: 130, h: 180 }, weight: 0.9, materials: ['Lana merino'], colors: [{ name: 'Tabacco', hex: '#b9a58c' }, { name: 'Salvia', hex: '#8e9a8a' }, { name: 'Panna', hex: '#e3dccf' }],
    origin: 'Italia', tags: ['inverno', 'personalizzabile'],
    description: 'Tessuto a Biella in lana merino extrafine, con frange annodate a mano. Ricamo delle iniziali su richiesta.',
    care: 'Lavaggio a secco o a mano in acqua fredda.',
    draw: DRAW.blanket(['#b9a58c', '#8e9a8a', '#e3dccf']), size: [60, 26], fill: 0.5, maxW: 0.8, palettes: ['ivory', 'clay'],
  },
  {
    title: 'Sfera Pianeta', subtitle: 'Vetro soffiato, Ø 20 cm', cats: ['oggetti'],
    price: 29, availability: 'sold', quantity: 0,
    dims: { diameter: 20 }, weight: 0.7, materials: ['Vetro'], colors: [{ name: 'Fumo', hex: '#c7d3d6' }],
    tags: ['decorazione'],
    description: 'Una sfera di vetro leggermente fumé. Cattura la luce e la restituisce sul tavolo.',
    draw: DRAW.sphereDeco('#c4d0d3'), size: [20, 20], fill: 0.36, palettes: ['blush', 'sage'],
  },
  {
    title: 'Portaincenso Fumo', subtitle: 'Ceramica terracotta', cats: ['candele'],
    price: 22, availability: 'available', quantity: 16,
    dims: { diameter: 16, h: 2.4 }, materials: ['Ceramica'], colors: [{ name: 'Terracotta', hex: '#b56b4b' }],
    tags: ['incenso'],
    description: 'Un piattino con foro inclinato per bastoncini. Raccoglie la cenere senza sporcare.',
    draw: DRAW.incense('#b56b4b'), size: [20, 30], palettes: ['ivory', 'blush'],
  },
  {
    title: 'Piatto Sole', subtitle: 'Piatto da portata, smalto giallo', cats: ['tavola', 'ceramiche'],
    price: 58, availability: 'order',
    dims: { diameter: 32, h: 3 }, weight: 1.6, materials: ['Ceramica'], finish: 'Smalto lucido', colors: [{ name: 'Giallo sole', hex: '#e0b45a' }],
    origin: 'Italia', edition: 'Su ordinazione', tags: ['servire'],
    description: 'Grande piatto da portata con bordo rialzato. Lo smalto giallo è stratificato in tre passaggi per un colore profondo.',
    draw: DRAW.plate('#e0b45a'), size: [32, 34], palettes: ['sage', 'stone'],
  },
  {
    title: 'Panca Lunga', subtitle: 'Rovere massello, 120 cm', cats: ['sedute'],
    price: 540, availability: 'order', isNew: 1,
    dims: { w: 120, d: 34, h: 44 }, weight: 14, materials: ['Rovere'], finish: 'Olio cera', colors: [{ name: 'Rovere naturale', hex: '#b58e62' }],
    designer: 'Bottega Rina', origin: 'Italia', edition: 'Su misura', tags: ['ingresso', 'legno'],
    description: 'Una panca dal disegno elementare: piano spesso e quattro gambe squadrate. Realizzabile su misura in lunghezza.',
    care: 'Pulire con panno asciutto. Olio cera una volta l’anno.',
    draw: DRAW.bench('#b58e62'), size: [120, 50], fill: 0.5, maxW: 0.84, palettes: ['ivory', 'clay'],
  },
];

/* ================================================================== */
/* Seeding                                                             */
/* ================================================================== */

function slug(s) {
  return s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function renderImages(p) {
  const base = { size: p.size, fill: p.fill, wall: p.wall, maxW: p.maxW };
  const [pa, pb] = p.palettes;
  return [
    scene(p.draw, { ...base, palette: pa }),
    scene(p.draw, { ...base, palette: pa, zoom: 2.1, focusY: p.wall ? 0.4 : 0.35 }),
    scene(p.draw, { ...base, palette: pb, fill: (p.fill || 0.56) * 0.82, shift: -0.08 }),
  ];
}

function seed({ quiet = true } = {}) {
  const t0 = Date.now();
  const catIds = {};
  db.transaction(() => {
    const insCat = db.prepare('INSERT INTO categories (name, slug, description, parent_id, position) VALUES (?, ?, ?, ?, ?)');
    const posBy = {};
    for (const c of CATEGORIES) {
      const parent = c.parent ? catIds[c.parent] : null;
      const k = parent || 0;
      posBy[k] = (posBy[k] ?? -1) + 1;
      catIds[c.key] = insCat.run(c.name, slug(c.name), c.description, parent, posBy[k]).lastInsertRowid;
    }

    const insProd = db.prepare(`INSERT INTO products (slug, code, title, subtitle, description, status, availability, quantity,
      price_cents, compare_price_cents, featured, is_new, width_cm, depth_cm, height_cm, diameter_cm, weight_kg, materials, finish,
      colors, designer, origin, year, edition, care, tags, gift_wrap, personalizable, position, published_at, created_at, updated_at)
      VALUES (@slug, @code, @title, @subtitle, @description, 'published', @availability, @quantity, @price, @compare, @featured, @isNew,
      @w, @d, @h, @diameter, @weight, @materials, @finish, @colors, @designer, @origin, @year, @edition, @care, @tags, @giftWrap,
      @personalizable, @position, @at, @at, @at)`);
    const insImg = db.prepare('INSERT INTO images (product_id, file, thumb, width, height, color, alt, position) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    const insPc = db.prepare('INSERT INTO product_categories (product_id, category_id, position) VALUES (?, ?, ?)');
    const catPos = {};

    P.forEach((p, i) => {
      const s = slug(p.title);
      const at = new Date(Date.now() - (P.length - i) * 36e5 * 7).toISOString().replace('T', ' ').slice(0, 19);
      const pid = insProd.run({
        slug: s, code: `MA-${String(i + 1).padStart(3, '0')}`, title: p.title, subtitle: p.subtitle || '', description: p.description || '',
        availability: p.availability || 'available', quantity: p.quantity ?? null,
        price: p.price != null ? p.price * 100 : null, compare: p.comparePrice != null ? p.comparePrice * 100 : null,
        featured: p.featured || 0, isNew: p.isNew || 0,
        w: p.dims.w ?? null, d: p.dims.d ?? null, h: p.dims.h ?? null, diameter: p.dims.diameter ?? null, weight: p.weight ?? null,
        materials: JSON.stringify(p.materials || []), finish: p.finish || '', colors: JSON.stringify(p.colors || []),
        designer: p.designer || '', origin: p.origin || '', year: p.year || '', edition: p.edition || '', care: p.care || '',
        tags: JSON.stringify(p.tags || []), giftWrap: p.giftWrap || 0, personalizable: p.personalizable || 0, position: i, at,
      }).lastInsertRowid;

      renderImages(p).forEach((img, k) => {
        const file = `demo-${s}-${k + 1}.svg`;
        fs.writeFileSync(path.join(UPLOAD_DIR, file), img.svg);
        const alt = k === 0 ? p.title : k === 1 ? `${p.title}, dettaglio` : `${p.title}, ambientazione`;
        insImg.run(pid, file, file, img.width, img.height, img.color, alt, k);
      });

      for (const key of p.cats) {
        const cid = catIds[key];
        catPos[cid] = (catPos[cid] ?? -1) + 1;
        insPc.run(pid, cid, catPos[cid]);
      }
    });
    // every category page (parents included) gets the catalogue's order to start with
    syncAllOrder();
  })();
  if (!quiet) console.log(`  Catalogo dimostrativo creato: ${P.length} oggetti, ${CATEGORIES.length} categorie (${Date.now() - t0} ms).`);
}

module.exports = { seed };
