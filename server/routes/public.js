'use strict';

const express = require('express');
const { db, getSettings, hydrate, categoryToApi, categoryOrderMap } = require('../db');
const { HttpError } = require('../util');

const router = express.Router();

const PUBLIC_SETTINGS = [
  'siteName', 'siteKicker', 'tagline', 'intro', 'currency', 'showPrices', 'contactEmail',
  'contactPhone', 'whatsapp', 'address', 'instagram', 'footerNote', 'giftNote',
];

/** Fields dropped from the catalogue listing to keep the payload light. */
function toListItem(p) {
  const { description, care, seoTitle, seoDescription, ...rest } = p;
  return rest;
}

function listPublished() {
  const rows = db
    .prepare(`SELECT * FROM products WHERE status = 'published' ORDER BY position, id`)
    .all();
  const items = hydrate(rows, { maxImages: 2 }).map(toListItem);
  const order = categoryOrderMap(rows.map((r) => r.id));
  for (const it of items) it.catOrder = order.get(it.id) || {};
  return items;
}

router.get('/site', (req, res) => {
  const s = getSettings();
  const settings = Object.fromEntries(PUBLIC_SETTINGS.map((k) => [k, s[k]]));
  const categories = db
    .prepare(
      `SELECT c.*, (
         SELECT COUNT(*) FROM product_categories pc JOIN products p ON p.id = pc.product_id
         WHERE pc.category_id = c.id AND p.status = 'published'
       ) AS count
       FROM categories c WHERE c.visible = 1 ORDER BY c.position, c.name`
    )
    .all()
    .map(categoryToApi);
  res.set('Cache-Control', 'no-cache');
  res.json({ settings, categories });
});

router.get('/products', (req, res) => {
  res.set('Cache-Control', 'no-cache');
  res.json({ products: listPublished() });
});

router.get('/products/:slug', (req, res) => {
  const row = db
    .prepare(`SELECT * FROM products WHERE slug = ? AND status = 'published'`)
    .get(req.params.slug);
  if (!row) throw new HttpError(404, 'Oggetto non trovato.');
  const [product] = hydrate([row]);

  // Related: objects sharing at least one category, ranked by overlap then curated order.
  let related = [];
  if (product.categories.length) {
    const marks = product.categories.map(() => '?').join(',');
    const rel = db
      .prepare(
        `SELECT p.*, COUNT(*) AS overlap FROM products p
         JOIN product_categories pc ON pc.product_id = p.id
         WHERE pc.category_id IN (${marks}) AND p.id != ? AND p.status = 'published'
         GROUP BY p.id ORDER BY overlap DESC, p.position LIMIT 8`
      )
      .all(...product.categories, product.id);
    related = hydrate(rel, { maxImages: 1 }).map(toListItem);
  }
  res.set('Cache-Control', 'no-cache');
  res.json({ product, related });
});

module.exports = { router, listPublished };
