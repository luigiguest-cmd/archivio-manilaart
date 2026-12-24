'use strict';

// The Express application: API, files and HTML pages. server/index.js starts it,
// server/cli/export.js renders it into a static folder for GitHub Pages.

const fs = require('fs');
const path = require('path');
const express = require('express');

const { db, UPLOAD_DIR, getSettings } = require('./db');
const { HttpError } = require('./util');
const publicApi = require('./routes/public');
const adminApi = require('./routes/admin');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');

const app = express();
app.disable('x-powered-by');
if (process.env.TRUST_PROXY) {
  const v = process.env.TRUST_PROXY.trim();
  // 'true' → trust all, '1' → number of hops, anything else → addresses/subnets
  app.set('trust proxy', v === 'true' ? true : /^\d+$/.test(v) ? Number(v) : v);
}

app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'SAMEORIGIN',
  });
  next();
});

app.use(express.json({ limit: '2mb' }));

/* ---------------- API ---------------- */
app.use('/api/admin', adminApi.router);
app.use('/api', publicApi.router);
app.use('/api', (req, res, next) => next(new HttpError(404, 'Risorsa non trovata.')));

/* ---------------- files ---------------- */
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '365d', immutable: true, fallthrough: false }));
app.use(
  express.static(PUBLIC_DIR, {
    index: false,
    setHeaders(res, file) {
      // Assets are small and change with deploys: revalidate, but allow conditional caching.
      res.set('Cache-Control', /\.(woff2?|png|jpg|webp|svg|ico)$/.test(file) ? 'public, max-age=604800' : 'no-cache');
    },
  })
);

/* ---------------- HTML shells ---------------- */
const escapeHtml = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function renderShell(file, meta) {
  let html = fs.readFileSync(path.join(PUBLIC_DIR, file), 'utf8');
  const tags = [
    `<title>${escapeHtml(meta.title)}</title>`,
    `<meta name="description" content="${escapeHtml(meta.description)}">`,
    `<meta property="og:title" content="${escapeHtml(meta.title)}">`,
    `<meta property="og:description" content="${escapeHtml(meta.description)}">`,
    `<meta property="og:type" content="${meta.type || 'website'}">`,
    meta.image ? `<meta property="og:image" content="${escapeHtml(meta.image)}">` : '',
    `<meta name="twitter:card" content="${meta.image ? 'summary_large_image' : 'summary'}">`,
  ].join('\n    ');
  return html.replace('<!--META-->', tags);
}

app.get(['/admin', '/admin/*'], (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.type('html').send(renderShell('admin.html', { title: 'Admin — Archivio', description: 'Area riservata' }));
});

app.get('*', (req, res) => {
  const s = getSettings();
  const meta = {
    title: `${s.siteName} — ${s.siteKicker}`,
    description: s.tagline,
  };
  const m = req.path.match(/^\/oggetto\/([\w-]+)\/?$/);
  const cat = req.path.match(/^\/catalogo(?:\/([\w-]+))?\/?$/);
  let status = 200;
  if (cat && cat[1]) {
    const c = db.prepare('SELECT * FROM categories WHERE slug = ? AND visible = 1').get(cat[1]);
    if (c) {
      meta.title = `${c.name} — ${s.siteName}`;
      meta.description = c.description || s.tagline;
    } else {
      status = 404;
    }
  } else if (cat) {
    meta.title = `Catalogo — ${s.siteName}`;
  } else if (/^\/preferiti\/?$/.test(req.path)) {
    meta.title = `Preferiti — ${s.siteName}`;
  }
  if (m) {
    const p = db.prepare(`SELECT * FROM products WHERE slug = ? AND status = 'published'`).get(m[1]);
    if (p) {
      const img = db.prepare('SELECT file FROM images WHERE product_id = ? ORDER BY position LIMIT 1').get(p.id);
      meta.title = p.seo_title || `${p.title} — ${s.siteName}`;
      meta.description = p.seo_description || p.subtitle || p.description.slice(0, 200) || s.tagline;
      meta.type = 'product';
      if (img) meta.image = `${req.protocol}://${req.get('host')}/uploads/${img.file}`;
    } else {
      status = 404;
    }
  }
  res.set('Cache-Control', 'no-cache');
  res.status(status).type('html').send(renderShell('index.html', meta));
});

/* ---------------- errors ---------------- */
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  let status = err.status || err.statusCode || 500;
  let message = err.message || 'Errore inatteso.';
  if (err.code === 'LIMIT_FILE_SIZE') { status = 413; message = 'Immagine troppo grande (max 20 MB).'; }
  if (err.type === 'entity.too.large') { status = 413; message = 'Richiesta troppo grande.'; }
  if (status >= 500) {
    console.error(err);
    message = 'Errore interno del server.';
  }
  if (req.path.startsWith('/api')) return res.status(status).json({ error: message, details: err.details });
  res.status(status).type('text').send(message);
});

module.exports = { app, PUBLIC_DIR };
