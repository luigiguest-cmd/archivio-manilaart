'use strict';

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data'));
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const DB_FILE = path.join(DATA_DIR, 'archivio.sqlite');
const isNew = !fs.existsSync(DB_FILE);

const db = new Database(DB_FILE);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 4000');

/* ------------------------------------------------------------------ */
/* Schema & migrations                                                 */
/* ------------------------------------------------------------------ */

const MIGRATIONS = [
  `
  CREATE TABLE settings (
    key   TEXT PRIMARY KEY,
    value TEXT
  );

  CREATE TABLE users (
    id            INTEGER PRIMARY KEY,
    username      TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at    TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE sessions (
    token      TEXT PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );

  CREATE TABLE categories (
    id          INTEGER PRIMARY KEY,
    parent_id   INTEGER REFERENCES categories(id) ON DELETE SET NULL,
    slug        TEXT NOT NULL UNIQUE,
    name        TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    position    INTEGER NOT NULL DEFAULT 0,
    visible     INTEGER NOT NULL DEFAULT 1,
    created_at  TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE products (
    id                  INTEGER PRIMARY KEY,
    slug                TEXT NOT NULL UNIQUE,
    code                TEXT NOT NULL DEFAULT '',
    title               TEXT NOT NULL,
    subtitle            TEXT NOT NULL DEFAULT '',
    description         TEXT NOT NULL DEFAULT '',
    status              TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
    availability        TEXT NOT NULL DEFAULT 'available',
    quantity            INTEGER,
    price_cents         INTEGER,
    compare_price_cents INTEGER,
    price_on_request    INTEGER NOT NULL DEFAULT 0,
    featured            INTEGER NOT NULL DEFAULT 0,
    is_new              INTEGER NOT NULL DEFAULT 0,
    width_cm            REAL,
    depth_cm            REAL,
    height_cm           REAL,
    diameter_cm         REAL,
    weight_kg           REAL,
    materials           TEXT NOT NULL DEFAULT '[]',
    finish              TEXT NOT NULL DEFAULT '',
    colors              TEXT NOT NULL DEFAULT '[]',
    designer            TEXT NOT NULL DEFAULT '',
    brand               TEXT NOT NULL DEFAULT '',
    origin              TEXT NOT NULL DEFAULT '',
    year                TEXT NOT NULL DEFAULT '',
    edition             TEXT NOT NULL DEFAULT '',
    care                TEXT NOT NULL DEFAULT '',
    tags                TEXT NOT NULL DEFAULT '[]',
    gift_wrap           INTEGER NOT NULL DEFAULT 0,
    personalizable      INTEGER NOT NULL DEFAULT 0,
    notes               TEXT NOT NULL DEFAULT '',
    seo_title           TEXT NOT NULL DEFAULT '',
    seo_description     TEXT NOT NULL DEFAULT '',
    position            INTEGER NOT NULL DEFAULT 0,
    created_at          TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at          TEXT NOT NULL DEFAULT (datetime('now')),
    published_at        TEXT
  );
  CREATE INDEX idx_products_status ON products(status, position);

  CREATE TABLE product_categories (
    product_id  INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
    position    INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (product_id, category_id)
  );
  CREATE INDEX idx_pc_category ON product_categories(category_id, position);

  CREATE TABLE images (
    id         INTEGER PRIMARY KEY,
    product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
    file       TEXT NOT NULL,
    thumb      TEXT NOT NULL,
    width      INTEGER NOT NULL DEFAULT 0,
    height     INTEGER NOT NULL DEFAULT 0,
    color      TEXT NOT NULL DEFAULT '#e9e4d8',
    alt        TEXT NOT NULL DEFAULT '',
    position   INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX idx_images_product ON images(product_id, position);
  `,

  // v2 — the curated order of a category page lives apart from membership, so a
  // parent category (e.g. Arredamento) can be ordered although its products sit
  // in sub-categories. Every product gets a slot in each category page that lists it.
  () => {
    db.exec(`
      CREATE TABLE category_order (
        category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
        product_id  INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        position    INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (category_id, product_id)
      );
      CREATE INDEX idx_co_category ON category_order(category_id, position);
      INSERT INTO category_order (category_id, product_id, position)
        SELECT category_id, product_id, position FROM product_categories;
    `);
    syncOrder(db.prepare('SELECT id FROM products ORDER BY position DESC, id DESC').all().map((r) => r.id));
  },
];

function migrate() {
  const current = db.pragma('user_version', { simple: true });
  for (let v = current; v < MIGRATIONS.length; v++) {
    db.transaction(() => {
      const m = MIGRATIONS[v];
      if (typeof m === 'function') m(); else db.exec(m);
      db.pragma(`user_version = ${v + 1}`);
    })();
  }
}

/**
 * Keeps category_order in step with membership: a product needs a slot in its
 * own categories and in all their ancestors (their pages list it too). Missing
 * slots are added at the top of that page; slots for pages that no longer list
 * the product are dropped. Pass ids last-to-first to keep their relative order.
 */
function syncOrder(productIds) {
  if (!productIds.length) return;
  const parents = new Map(db.prepare('SELECT id, parent_id FROM categories').all().map((r) => [r.id, r.parent_id]));
  const memberships = db.prepare('SELECT category_id FROM product_categories WHERE product_id = ?');
  const slots = db.prepare('SELECT category_id FROM category_order WHERE product_id = ?');
  const top = db.prepare('SELECT COALESCE(MIN(position), 0) AS m FROM category_order WHERE category_id = ?');
  const add = db.prepare('INSERT OR IGNORE INTO category_order (category_id, product_id, position) VALUES (?, ?, ?)');
  const drop = db.prepare('DELETE FROM category_order WHERE product_id = ? AND category_id = ?');
  for (const pid of productIds) {
    const want = new Set();
    for (const { category_id: start } of memberships.all(pid)) {
      for (let c = start; c != null && !want.has(c); c = parents.get(c) ?? null) want.add(c);
    }
    const have = new Set(slots.all(pid).map((r) => r.category_id));
    for (const c of have) if (!want.has(c)) drop.run(pid, c);
    for (const c of want) if (!have.has(c)) add.run(c, pid, top.get(c).m - 1);
  }
}

/** Re-checks every product (after a category moves or is deleted). */
function syncAllOrder() {
  syncOrder(db.prepare('SELECT id FROM products ORDER BY position DESC, id DESC').all().map((r) => r.id));
}

/** { productId: { categoryId: position } } for the given products (all when omitted). */
function categoryOrderMap(ids) {
  const rows = ids
    ? (ids.length ? db.prepare(`SELECT * FROM category_order WHERE product_id IN (${ids.map(() => '?').join(',')})`).all(...ids) : [])
    : db.prepare('SELECT * FROM category_order').all();
  const map = new Map();
  for (const r of rows) {
    if (!map.has(r.product_id)) map.set(r.product_id, {});
    map.get(r.product_id)[r.category_id] = r.position;
  }
  return map;
}

migrate();

/* ------------------------------------------------------------------ */
/* Settings                                                            */
/* ------------------------------------------------------------------ */

const DEFAULT_SETTINGS = {
  siteName: 'Manila Art',
  siteKicker: 'Archivio',
  tagline: 'Oggetti, arredi e piccole cose da regalare. Scelti uno per uno.',
  intro:
    'Un archivio in continuo aggiornamento di oggettistica, complementi d’arredo e articoli da regalo. Ogni pezzo è catalogato con misure, materiali e disponibilità.',
  currency: 'EUR',
  showPrices: true,
  contactEmail: '',
  contactPhone: '',
  whatsapp: '',
  address: '',
  instagram: '',
  footerNote: '',
  giftNote: 'Confezione regalo disponibile su richiesta.',
};

function getSettings() {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const out = { ...DEFAULT_SETTINGS };
  for (const r of rows) {
    try { out[r.key] = JSON.parse(r.value); } catch { out[r.key] = r.value; }
  }
  return out;
}

function saveSettings(patch) {
  const stmt = db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  );
  db.transaction(() => {
    for (const [k, v] of Object.entries(patch)) {
      if (!(k in DEFAULT_SETTINGS)) continue;
      stmt.run(k, JSON.stringify(v));
    }
  })();
  return getSettings();
}

/* ------------------------------------------------------------------ */
/* Serialization helpers                                               */
/* ------------------------------------------------------------------ */

const parseJSON = (s, fallback) => {
  try { const v = JSON.parse(s); return v ?? fallback; } catch { return fallback; }
};

function imageToApi(r) {
  return {
    id: r.id,
    src: `/uploads/${r.file}`,
    thumb: `/uploads/${r.thumb}`,
    w: r.width,
    h: r.height,
    color: r.color,
    alt: r.alt,
  };
}

function productToApi(r, { images = [], categories = [], admin = false } = {}) {
  const p = {
    id: r.id,
    slug: r.slug,
    code: r.code || String(r.id).padStart(4, '0'),
    title: r.title,
    subtitle: r.subtitle,
    description: r.description,
    status: r.status,
    availability: r.availability,
    quantity: r.quantity,
    price: r.price_cents,
    comparePrice: r.compare_price_cents,
    priceOnRequest: !!r.price_on_request,
    featured: !!r.featured,
    isNew: !!r.is_new,
    dimensions: { w: r.width_cm, d: r.depth_cm, h: r.height_cm, diameter: r.diameter_cm },
    weight: r.weight_kg,
    materials: parseJSON(r.materials, []),
    finish: r.finish,
    colors: parseJSON(r.colors, []),
    designer: r.designer,
    brand: r.brand,
    origin: r.origin,
    year: r.year,
    edition: r.edition,
    care: r.care,
    tags: parseJSON(r.tags, []),
    giftWrap: !!r.gift_wrap,
    personalizable: !!r.personalizable,
    seoTitle: r.seo_title,
    seoDescription: r.seo_description,
    position: r.position,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    publishedAt: r.published_at,
    images: images.map(imageToApi),
    categories,
  };
  if (admin) {
    p.notes = r.notes;
    p.rawCode = r.code;
  }
  return p;
}

/** Loads images + category ids for a list of product rows in two queries. */
function hydrate(rows, opts = {}) {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const marks = ids.map(() => '?').join(',');
  const imgs = db
    .prepare(`SELECT * FROM images WHERE product_id IN (${marks}) ORDER BY position, id`)
    .all(...ids);
  const cats = db
    .prepare(`SELECT product_id, category_id FROM product_categories WHERE product_id IN (${marks})`)
    .all(...ids);
  const imgBy = new Map();
  for (const i of imgs) {
    if (!imgBy.has(i.product_id)) imgBy.set(i.product_id, []);
    const list = imgBy.get(i.product_id);
    if (opts.maxImages && list.length >= opts.maxImages) continue;
    list.push(i);
  }
  const catBy = new Map();
  for (const c of cats) {
    if (!catBy.has(c.product_id)) catBy.set(c.product_id, []);
    catBy.get(c.product_id).push(c.category_id);
  }
  return rows.map((r) =>
    productToApi(r, {
      images: imgBy.get(r.id) || [],
      categories: catBy.get(r.id) || [],
      admin: !!opts.admin,
    })
  );
}

function categoryToApi(r) {
  return {
    id: r.id,
    parentId: r.parent_id,
    slug: r.slug,
    name: r.name,
    description: r.description,
    position: r.position,
    visible: !!r.visible,
    count: r.count ?? 0,
  };
}

module.exports = {
  db,
  isNew,
  DATA_DIR,
  UPLOAD_DIR,
  getSettings,
  saveSettings,
  DEFAULT_SETTINGS,
  hydrate,
  imageToApi,
  categoryToApi,
  parseJSON,
  syncOrder,
  syncAllOrder,
  categoryOrderMap,
};
