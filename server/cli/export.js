'use strict';

/**
 * Static copy of the public site, ready for GitHub Pages (or any static host).
 *
 *   npm run export                          → writes the site into docs/
 *   npm run export -- --url https://…/      → the address the site will have
 *   npm run export -- --out cartella        → another folder
 *   npm run anteprima                       → export, then serve the folder as GitHub Pages would
 *
 * The address is taken, in order, from --url, from a CNAME file in the folder (custom domain)
 * or from the GitHub remote of this repository (https://<utente>.github.io/<repository>/).
 * Pages, data and images come from the same server code the live site uses.
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
// same rule as server/db.js, read here before db.js would create an empty database
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data'));
const DB_FILE = path.join(DATA_DIR, 'archivio.sqlite');
const MARK = '.archivio-export';
const KEEP = new Set(['CNAME', '.nojekyll', '.DS_Store']);

/* ---------------- arguments ---------------- */

function option(name) {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === `--${name}`) return args[i + 1];
    if (args[i].startsWith(`--${name}=`)) return args[i].slice(name.length + 3);
  }
  return undefined;
}
const has = (name) => process.argv.includes(`--${name}`);

function fail(message) {
  console.error(`\n  ✕ ${message}\n`);
  process.exit(1);
}

const OUT = path.resolve(ROOT, option('out') || 'docs');
const PREVIEW = has('anteprima');
const PREVIEW_PORT = Number(option('porta')) || 4000;

/* ---------------- checks ---------------- */

const inside = (child, parent) => {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
};
/** Short form for messages: relative inside the project, absolute elsewhere. */
const shown = (p) => (inside(p, ROOT) ? path.relative(ROOT, p) || '.' : p);

function checkOut() {
  if (inside(ROOT, OUT)) fail(`"${OUT}" contiene il progetto: scegli una sottocartella, per esempio --out docs.`);
  for (const dir of ['public', 'server', 'node_modules', '.git'].map((d) => path.join(ROOT, d)).concat(DATA_DIR)) {
    if (inside(OUT, dir)) fail(`"${OUT}" è dentro ${path.relative(ROOT, dir) || dir}: scegli un'altra cartella.`);
  }
  if (!fs.existsSync(OUT)) return;
  const entries = fs.readdirSync(OUT);
  if (!entries.includes(MARK) && entries.some((e) => !KEEP.has(e))) {
    fail(`La cartella "${shown(OUT)}" contiene già altri file. Svuotala o scegline un'altra con --out.`);
  }
}

function siteUrl() {
  let url = option('url') || process.env.SITE_URL;
  let source = '--url';
  if (!url) {
    const cname = path.join(OUT, 'CNAME');
    if (fs.existsSync(cname)) {
      const domain = fs.readFileSync(cname, 'utf8').split('\n')[0].trim();
      if (domain) { url = `https://${domain}/`; source = 'CNAME'; }
    }
  }
  if (!url) {
    try {
      const remote = execFileSync('git', ['config', '--get', 'remote.origin.url'], { cwd: ROOT, encoding: 'utf8' }).trim();
      const m = remote.match(/github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?\/?$/i);
      if (m) {
        const owner = m[1].toLowerCase();
        url = m[2].toLowerCase() === `${owner}.github.io` ? `https://${owner}.github.io/` : `https://${owner}.github.io/${m[2]}/`;
        source = 'repository GitHub';
      }
    } catch { /* not a git checkout */ }
  }
  if (!url) return { url: null, base: '/', source: null };
  let u;
  try { u = new URL(url); } catch { fail(`Indirizzo non valido: ${url}`); }
  if (!/^https?:$/.test(u.protocol)) fail(`L'indirizzo deve iniziare con https:// (${url}).`);
  if (!u.pathname.endsWith('/')) u.pathname += '/';
  u.search = ''; u.hash = '';
  return { url: u.href, base: u.pathname, source };
}

/* ---------------- helpers ---------------- */

const xml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));

function write(rel, content) {
  const file = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

function folderSize(dir) {
  let total = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    total += e.isDirectory() ? folderSize(p) : fs.statSync(p).size;
  }
  return total;
}

const mb = (n) => `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;

/* ---------------- export ---------------- */

async function run() {
  checkOut();
  if (!fs.existsSync(DB_FILE)) {
    fail(`Nessun catalogo in ${shown(DATA_DIR)}/. Avvia prima "npm start" e inserisci gli oggetti dall'area riservata.`);
  }
  const site = siteUrl();

  const { app, PUBLIC_DIR } = require('../app');
  const { UPLOAD_DIR } = require('../db');

  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const get = async (p) => {
    const r = await fetch(origin + p);
    if (p.startsWith('/api/') && !r.ok) throw new Error(`${p}: ${r.status}`);
    return r.text();
  };

  try {
    /* data */
    const siteJson = await get('/api/site');
    const productsJson = await get('/api/products');
    const { settings, categories } = JSON.parse(siteJson);
    const { products } = JSON.parse(productsJson);
    const details = [];
    for (const p of products) details.push([p.slug, await get(`/api/products/${encodeURIComponent(p.slug)}`)]);

    /* pages: [site path, file] */
    const pages = [
      ['/', 'index.html'],
      ['/catalogo', 'catalogo/index.html'],
      ...categories.map((c) => [`/catalogo/${c.slug}`, `catalogo/${c.slug}/index.html`]),
      ['/preferiti', 'preferiti/index.html'],
      ...products.map((p) => [`/oggetto/${p.slug}`, `oggetto/${p.slug}/index.html`]),
    ];
    const rendered = [];
    for (const [route, file] of pages) rendered.push([route, file, await get(route)]);
    const notFound = await get('/pagina-non-trovata');

    /* clean the folder, keeping a custom-domain CNAME */
    if (fs.existsSync(OUT)) {
      for (const e of fs.readdirSync(OUT)) if (e !== 'CNAME') fs.rmSync(path.join(OUT, e), { recursive: true, force: true });
    } else {
      fs.mkdirSync(OUT, { recursive: true });
    }
    write(MARK, `Cartella generata da "npm run export" il ${new Date().toISOString()}.\nViene svuotata e riscritta a ogni esportazione.\n`);
    write('.nojekyll', ''); // serve the files as they are

    /* assets, without the admin */
    fs.cpSync(path.join(PUBLIC_DIR, 'assets'), path.join(OUT, 'assets'), {
      recursive: true,
      filter: (src) => {
        const rel = path.relative(path.join(PUBLIC_DIR, 'assets'), src).split(path.sep).join('/');
        return rel !== 'js/admin' && !rel.startsWith('js/admin/') && rel !== 'css/admin.css';
      },
    });

    /* JSON, with image addresses under the base */
    const images = new Set();
    const json = (text) => text.replace(/"\/uploads\/([^"\\]+)"/g, (m, file) => {
      images.add(file);
      return JSON.stringify(`${site.base}uploads/${file}`);
    });
    write('api/site.json', json(siteJson));
    write('api/products.json', json(productsJson));
    for (const [slug, text] of details) write(`api/products/${slug}.json`, json(text));

    /* images */
    let missing = 0;
    for (const file of images) {
      const src = path.join(UPLOAD_DIR, file);
      if (fs.existsSync(src)) fs.cpSync(src, path.join(OUT, 'uploads', file));
      else missing++;
    }

    /* HTML */
    const page = (text, route) => {
      let out = text
        .replace(/<html([^>]*)>/, '<html$1 data-static>')
        .split(`${origin}/`).join(site.url || site.base)
        .replace(/\b(href|src)="\/(?!\/)/g, `$1="${site.base}`);
      if (site.url && route) {
        const address = site.url + (route === '/' ? '' : `${route.slice(1)}/`);
        out = out.replace('</head>', `  <link rel="canonical" href="${xml(address)}">\n  <meta property="og:url" content="${xml(address)}">\n</head>`);
      }
      return out;
    };
    for (const [route, file, text] of rendered) write(file, page(text, route));
    write('404.html', page(notFound, null));

    /* search engines */
    if (site.url) {
      const urls = pages.map(([route]) => site.url + (route === '/' ? '' : `${route.slice(1)}/`));
      write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${xml(u)}</loc></url>`).join('\n')}\n</urlset>\n`);
      // crawlers read robots.txt only at the root of a domain
      if (site.base === '/') write('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${site.url}sitemap.xml\n`);
    }

    /* summary */
    console.log(`\n  Sito esportato in ${shown(OUT)}/  (${mb(folderSize(OUT))})`);
    console.log(`  ${settings.siteName} · ${products.length} oggetti · ${categories.length} categorie · ${images.size - missing} immagini · ${pages.length + 1} pagine`);
    if (missing) console.log(`  ! ${missing} immagini non trovate in ${shown(UPLOAD_DIR)}/`);
    if (site.url) {
      console.log(`  Indirizzo: ${site.url}  (da ${site.source}; per cambiarlo: --url https://…/)`);
    } else {
      console.log('  ! Indirizzo del sito sconosciuto: i link per i social e la sitemap sono stati omessi.');
      console.log('    Indicalo con: npm run export -- --url https://…/');
    }
    if (!products.length) console.log('  ! Nessun oggetto pubblicato: il catalogo online sarà vuoto.');
  } finally {
    server.closeAllConnections();
    server.close();
  }

  if (PREVIEW) preview(site);
  else if (path.relative(ROOT, OUT) === 'docs') {
    console.log('\n  Per pubblicarlo: git add docs && git commit -m "Aggiorna il sito" && git push');
    console.log('  (la prima volta: GitHub → Settings → Pages → Deploy from a branch → main, /docs)\n');
  } else {
    console.log('');
  }
}

/** Serves the folder the way GitHub Pages does: under the base, folders with "/", 404.html. */
function preview(site) {
  const express = require('express');
  const web = express();
  web.use(site.base, express.static(OUT, { dotfiles: 'ignore', redirect: true }));
  web.use((req, res) => {
    if (!req.path.startsWith(site.base)) return res.redirect(site.base);
    res.status(404).sendFile(path.join(OUT, '404.html'));
  });
  web.listen(PREVIEW_PORT, () => {
    console.log(`\n  Anteprima: http://localhost:${PREVIEW_PORT}${site.base}   (Ctrl+C per chiudere)\n`);
  });
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
