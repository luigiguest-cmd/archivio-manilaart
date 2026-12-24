'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const express = require('express');
const multer = require('multer');

const { db, UPLOAD_DIR, getSettings, saveSettings, hydrate, imageToApi, categoryToApi, syncOrder, syncAllOrder, categoryOrderMap } = require('../db');
const auth = require('../auth');
const { HttpError, uniqueSlug, str, num, int, bool, strList, colorList } = require('../util');

const router = express.Router();

const STATUSES = ['draft', 'published', 'archived'];
const AVAILABILITY = ['available', 'low', 'order', 'unique', 'sold'];

/* ================================================================== */
/* Session                                                             */
/* ================================================================== */

router.post('/login', (req, res) => {
  const ip = req.ip;
  auth.throttleLogin(ip);
  const username = str(req.body.username, 80);
  const password = String(req.body.password || '');
  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
  if (!user || !auth.verifyPassword(password, user.password_hash)) {
    auth.registerFailure(ip);
    throw new HttpError(401, 'Credenziali non corrette.');
  }
  auth.clearFailures(ip);
  const { token, expires } = auth.createSession(user.id);
  auth.setSessionCookie(req, res, token, expires);
  res.json({ user: { id: user.id, username: user.username } });
});

router.post('/logout', (req, res) => {
  const u = auth.currentUser(req);
  if (u) db.prepare('DELETE FROM sessions WHERE token = ?').run(u.token);
  auth.setSessionCookie(req, res, '', 0);
  res.json({ ok: true });
});

router.get('/me', (req, res) => {
  const u = auth.currentUser(req);
  if (!u) throw new HttpError(401, 'Non autenticato.');
  res.json({ user: { id: u.id, username: u.username } });
});

// Everything below requires a session.
router.use(auth.requireAdmin);
router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

/* ================================================================== */
/* Dashboard                                                           */
/* ================================================================== */

router.get('/stats', (req, res) => {
  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  for (const r of db.prepare('SELECT status, COUNT(*) n FROM products GROUP BY status').all()) byStatus[r.status] = r.n;
  const byAvailability = Object.fromEntries(AVAILABILITY.map((s) => [s, 0]));
  for (const r of db.prepare(`SELECT availability, COUNT(*) n FROM products WHERE status='published' GROUP BY availability`).all()) {
    byAvailability[r.availability] = r.n;
  }
  const recent = hydrate(
    db.prepare('SELECT * FROM products ORDER BY updated_at DESC, id DESC LIMIT 6').all(),
    { maxImages: 1, admin: true }
  );
  res.json({
    products: byStatus,
    availability: byAvailability,
    categories: db.prepare('SELECT COUNT(*) n FROM categories').get().n,
    images: db.prepare('SELECT COUNT(*) n FROM images WHERE product_id IS NOT NULL').get().n,
    withoutImages: db.prepare('SELECT COUNT(*) n FROM products p WHERE NOT EXISTS (SELECT 1 FROM images i WHERE i.product_id = p.id)').get().n,
    withoutCategory: db.prepare('SELECT COUNT(*) n FROM products p WHERE NOT EXISTS (SELECT 1 FROM product_categories c WHERE c.product_id = p.id)').get().n,
    recent,
  });
});

/* ================================================================== */
/* Products                                                            */
/* ================================================================== */

router.get('/products', (req, res) => {
  const rows = db.prepare('SELECT * FROM products ORDER BY position, id').all();
  const order = categoryOrderMap();
  const counts = new Map(
    db.prepare('SELECT product_id, COUNT(*) n FROM images WHERE product_id IS NOT NULL GROUP BY product_id').all()
      .map((r) => [r.product_id, r.n])
  );
  const products = hydrate(rows, { maxImages: 1, admin: true }).map((p) => {
    const { description, care, ...rest } = p;
    rest.catOrder = order.get(p.id) || {};
    rest.imageCount = counts.get(p.id) || 0;
    return rest;
  });
  res.json({ products });
});

function loadProduct(id) {
  const row = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  if (!row) throw new HttpError(404, 'Oggetto non trovato.');
  return hydrate([row], { admin: true })[0];
}

router.get('/products/:id', (req, res) => {
  res.json({ product: loadProduct(+req.params.id) });
});

function productFields(body, existing) {
  const title = str(body.title, 200);
  if (!title) throw new HttpError(422, 'Il titolo è obbligatorio.', { field: 'title' });
  const status = STATUSES.includes(body.status) ? body.status : 'draft';
  const availability = AVAILABILITY.includes(body.availability) ? body.availability : 'available';
  const dims = body.dimensions || {};
  const priceCents = (v) => { const n = num(v); return n == null ? null : Math.round(n * 100); };
  const slugInput = str(body.slug, 120) || title;
  const code = str(body.code, 40);
  if (code) {
    const dupe = db.prepare('SELECT id FROM products WHERE code = ? AND id != ?').get(code, existing ? existing.id : -1);
    if (dupe) throw new HttpError(422, `Il codice “${code}” è già usato da un altro oggetto.`, { field: 'code' });
  }
  return {
    slug: uniqueSlug('products', slugInput, existing ? existing.id : null),
    code,
    title,
    subtitle: str(body.subtitle, 240),
    description: str(body.description, 20000),
    status,
    availability,
    quantity: int(body.quantity),
    price_cents: priceCents(body.price),
    compare_price_cents: priceCents(body.comparePrice),
    price_on_request: bool(body.priceOnRequest),
    featured: bool(body.featured),
    is_new: bool(body.isNew),
    width_cm: num(dims.w),
    depth_cm: num(dims.d),
    height_cm: num(dims.h),
    diameter_cm: num(dims.diameter),
    weight_kg: num(body.weight),
    materials: JSON.stringify(strList(body.materials)),
    finish: str(body.finish, 200),
    colors: JSON.stringify(colorList(body.colors)),
    designer: str(body.designer, 120),
    brand: str(body.brand, 120),
    origin: str(body.origin, 120),
    year: str(body.year, 40),
    edition: str(body.edition, 120),
    care: str(body.care, 4000),
    tags: JSON.stringify(strList(body.tags)),
    gift_wrap: bool(body.giftWrap),
    personalizable: bool(body.personalizable),
    notes: str(body.notes, 8000),
    seo_title: str(body.seoTitle, 160),
    seo_description: str(body.seoDescription, 320),
  };
}

function removeImageFiles(rows) {
  for (const r of rows) {
    for (const f of [r.file, r.thumb]) {
      if (!f || !/^[\w.-]+$/.test(f)) continue;
      fs.promises.unlink(path.join(UPLOAD_DIR, f)).catch(() => {});
    }
  }
}

function syncImages(productId, images) {
  if (!Array.isArray(images)) return;
  const wanted = images
    .map((i) => ({ id: int(i && i.id), alt: str(i && i.alt, 240) }))
    .filter((i) => i.id);
  const wantedIds = new Set(wanted.map((i) => i.id));
  const current = db.prepare('SELECT * FROM images WHERE product_id = ?').all(productId);
  const removed = current.filter((r) => !wantedIds.has(r.id));
  if (removed.length) {
    db.prepare(`DELETE FROM images WHERE id IN (${removed.map(() => '?').join(',')})`).run(...removed.map((r) => r.id));
    removeImageFiles(removed);
  }
  const upd = db.prepare(
    'UPDATE images SET product_id = ?, position = ?, alt = ? WHERE id = ? AND (product_id IS NULL OR product_id = ?)'
  );
  wanted.forEach((img, i) => upd.run(productId, i, img.alt, img.id, productId));
}

function syncCategories(productId, categoryIds) {
  if (!Array.isArray(categoryIds)) return;
  const valid = new Set(db.prepare('SELECT id FROM categories').all().map((r) => r.id));
  const wanted = new Set(categoryIds.map(Number).filter((id) => valid.has(id)));
  const current = db.prepare('SELECT category_id FROM product_categories WHERE product_id = ?').all(productId)
    .map((r) => r.category_id);
  const del = db.prepare('DELETE FROM product_categories WHERE product_id = ? AND category_id = ?');
  const ins = db.prepare('INSERT INTO product_categories (product_id, category_id) VALUES (?, ?)');
  for (const cid of current) if (!wanted.has(cid)) del.run(productId, cid);
  for (const cid of wanted) if (!current.includes(cid)) ins.run(productId, cid);
  // new memberships land at the top of their category pages
  syncOrder([productId]);
}

const saveProduct = db.transaction((body, id) => {
  const existing = id ? db.prepare('SELECT * FROM products WHERE id = ?').get(id) : null;
  if (id && !existing) throw new HttpError(404, 'Oggetto non trovato.');
  const f = productFields(body, existing);
  let productId = id;
  if (existing) {
    const publishedAt = f.status === 'published' && !existing.published_at ? new Date().toISOString() : existing.published_at;
    const cols = Object.keys(f);
    db.prepare(
      `UPDATE products SET ${cols.map((c) => `${c} = @${c}`).join(', ')},
       updated_at = datetime('now'), published_at = @published_at WHERE id = @id`
    ).run({ ...f, published_at: publishedAt, id });
  } else {
    const position = db.prepare('SELECT COALESCE(MIN(position), 0) - 1 AS p FROM products').get().p;
    const cols = [...Object.keys(f), 'position', 'published_at'];
    const info = db.prepare(
      `INSERT INTO products (${cols.join(', ')}) VALUES (${cols.map((c) => '@' + c).join(', ')})`
    ).run({ ...f, position, published_at: f.status === 'published' ? new Date().toISOString() : null });
    productId = info.lastInsertRowid;
  }
  syncImages(productId, body.images);
  syncCategories(productId, body.categories);
  return productId;
});

router.post('/products', (req, res) => {
  const id = saveProduct(req.body || {}, null);
  res.status(201).json({ product: loadProduct(id) });
});

router.put('/products/:id', (req, res) => {
  const id = saveProduct(req.body || {}, +req.params.id);
  res.json({ product: loadProduct(id) });
});

function deleteProducts(ids) {
  if (!ids.length) return;
  const marks = ids.map(() => '?').join(',');
  const imgs = db.prepare(`SELECT * FROM images WHERE product_id IN (${marks})`).all(...ids);
  db.transaction(() => {
    db.prepare(`DELETE FROM images WHERE product_id IN (${marks})`).run(...ids);
    db.prepare(`DELETE FROM products WHERE id IN (${marks})`).run(...ids);
  })();
  removeImageFiles(imgs);
}

router.delete('/products/:id', (req, res) => {
  deleteProducts([+req.params.id]);
  res.json({ ok: true });
});

router.post('/products/:id/duplicate', (req, res) => {
  const src = loadProduct(+req.params.id);
  const newId = db.transaction(() => {
    const copyImages = db.prepare('SELECT * FROM images WHERE product_id = ? ORDER BY position').all(src.id).map((img) => {
      // Duplicate files so the two products never share (and later delete) the same file.
      const copy = (f) => {
        const ext = path.extname(f);
        const name = `${crypto.randomBytes(10).toString('hex')}${ext}`;
        fs.copyFileSync(path.join(UPLOAD_DIR, f), path.join(UPLOAD_DIR, name));
        return name;
      };
      let file = img.file, thumb = img.thumb;
      try { file = copy(img.file); thumb = img.thumb === img.file ? file : copy(img.thumb); } catch { /* keep */ }
      const info = db.prepare('INSERT INTO images (file, thumb, width, height, color, alt) VALUES (?, ?, ?, ?, ?, ?)')
        .run(file, thumb, img.width, img.height, img.color, img.alt);
      return { id: info.lastInsertRowid, alt: img.alt };
    });
    return saveProduct({
      ...src,
      title: `${src.title} (copia)`,
      slug: '',
      code: '',
      status: 'draft',
      price: src.price == null ? null : src.price / 100,
      comparePrice: src.comparePrice == null ? null : src.comparePrice / 100,
      images: copyImages,
    }, null);
  })();
  res.status(201).json({ product: loadProduct(newId) });
});

router.post('/products/bulk', (req, res) => {
  const ids = (Array.isArray(req.body.ids) ? req.body.ids : []).map(Number).filter(Boolean);
  const { action } = req.body;
  const categoryId = int(req.body.categoryId);
  if (!ids.length) throw new HttpError(422, 'Nessun oggetto selezionato.');
  const marks = ids.map(() => '?').join(',');
  db.transaction(() => {
    switch (action) {
      case 'publish':
        db.prepare(`UPDATE products SET status='published', published_at = COALESCE(published_at, ?), updated_at = datetime('now') WHERE id IN (${marks})`)
          .run(new Date().toISOString(), ...ids);
        break;
      case 'draft':
      case 'archive':
        db.prepare(`UPDATE products SET status = ?, updated_at = datetime('now') WHERE id IN (${marks})`)
          .run(action === 'draft' ? 'draft' : 'archived', ...ids);
        break;
      case 'feature':
      case 'unfeature':
        db.prepare(`UPDATE products SET featured = ?, updated_at = datetime('now') WHERE id IN (${marks})`)
          .run(action === 'feature' ? 1 : 0, ...ids);
        break;
      case 'addCategory': {
        if (!db.prepare('SELECT 1 FROM categories WHERE id = ?').get(categoryId)) throw new HttpError(422, 'Categoria non valida.');
        const ins = db.prepare('INSERT OR IGNORE INTO product_categories (product_id, category_id) VALUES (?, ?)');
        for (const id of ids) ins.run(id, categoryId);
        syncOrder([...ids].reverse()); // first selected ends up first
        break;
      }
      case 'removeCategory':
        db.prepare(`DELETE FROM product_categories WHERE category_id = ? AND product_id IN (${marks})`).run(categoryId, ...ids);
        syncOrder(ids);
        break;
      case 'delete':
        break;
      default:
        throw new HttpError(422, 'Azione non riconosciuta.');
    }
  })();
  if (action === 'delete') deleteProducts(ids);
  res.json({ ok: true });
});

/** Saves a manual order. scope = 'global' or a category id. */
router.put('/order', (req, res) => {
  const ids = (Array.isArray(req.body.ids) ? req.body.ids : []).map(Number).filter(Boolean);
  const scope = req.body.scope;
  db.transaction(() => {
    if (scope === 'global') {
      const upd = db.prepare('UPDATE products SET position = ? WHERE id = ?');
      ids.forEach((id, i) => upd.run(i, id));
    } else {
      const cid = int(scope);
      if (!db.prepare('SELECT 1 FROM categories WHERE id = ?').get(cid)) throw new HttpError(422, 'Categoria non valida.');
      const upsert = db.prepare(`INSERT INTO category_order (category_id, product_id, position) VALUES (?, ?, ?)
        ON CONFLICT (category_id, product_id) DO UPDATE SET position = excluded.position`);
      ids.forEach((id, i) => upsert.run(cid, id, i));
      syncOrder(ids); // drops any id that this page does not actually list
    }
  })();
  res.json({ ok: true });
});

/* ================================================================== */
/* Uploads                                                             */
/* ================================================================== */

const MIME_EXT = { 'image/webp': '.webp', 'image/jpeg': '.jpg', 'image/png': '.png', 'image/avif': '.avif' };

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024, files: 2 },
  fileFilter: (req, file, cb) => cb(MIME_EXT[file.mimetype] ? null : new HttpError(415, 'Formato immagine non supportato (usa JPG, PNG, WebP o AVIF).'), true),
});

router.post('/uploads', upload.fields([{ name: 'image', maxCount: 1 }, { name: 'thumb', maxCount: 1 }]), async (req, res, next) => {
  try {
    const image = req.files && req.files.image && req.files.image[0];
    if (!image) throw new HttpError(422, 'Nessuna immagine ricevuta.');
    const thumb = (req.files.thumb && req.files.thumb[0]) || image;
    const base = crypto.randomBytes(10).toString('hex');
    const file = `${base}${MIME_EXT[image.mimetype]}`;
    const thumbFile = thumb === image ? file : `${base}-t${MIME_EXT[thumb.mimetype]}`;
    await fs.promises.writeFile(path.join(UPLOAD_DIR, file), image.buffer);
    if (thumbFile !== file) await fs.promises.writeFile(path.join(UPLOAD_DIR, thumbFile), thumb.buffer);
    const color = /^#[0-9a-f]{6}$/i.test(req.body.color) ? req.body.color : '#e9e4d8';
    const info = db.prepare('INSERT INTO images (file, thumb, width, height, color, alt) VALUES (?, ?, ?, ?, ?, ?)')
      .run(file, thumbFile, int(req.body.w) || 0, int(req.body.h) || 0, color, str(req.body.alt, 240));
    res.status(201).json({ image: imageToApi(db.prepare('SELECT * FROM images WHERE id = ?').get(info.lastInsertRowid)) });
  } catch (err) {
    next(err);
  }
});

/** Removes uploads never attached to a product (abandoned edits) after a grace period. */
function cleanupOrphans() {
  const rows = db.prepare(`SELECT * FROM images WHERE product_id IS NULL AND created_at < datetime('now', '-1 day')`).all();
  if (!rows.length) return;
  db.prepare(`DELETE FROM images WHERE id IN (${rows.map(() => '?').join(',')})`).run(...rows.map((r) => r.id));
  removeImageFiles(rows);
}

/* ================================================================== */
/* Categories                                                          */
/* ================================================================== */

function listCategories() {
  // what a category page lists: its own products plus those of every sub-category
  const branch = new Map(
    db.prepare(
      `WITH RECURSIVE tree(root, id) AS (
         SELECT id, id FROM categories
         UNION SELECT tree.root, c.id FROM categories c JOIN tree ON c.parent_id = tree.id
       )
       SELECT tree.root AS id, COUNT(DISTINCT pc.product_id) AS total,
              COUNT(DISTINCT CASE WHEN p.status = 'published' THEN p.id END) AS published
       FROM tree JOIN product_categories pc ON pc.category_id = tree.id JOIN products p ON p.id = pc.product_id
       GROUP BY tree.root`
    ).all().map((r) => [r.id, r])
  );
  return db
    .prepare(
      `SELECT c.*,
        (SELECT COUNT(*) FROM product_categories pc WHERE pc.category_id = c.id) AS count,
        (SELECT COUNT(*) FROM product_categories pc JOIN products p ON p.id = pc.product_id
          WHERE pc.category_id = c.id AND p.status = 'published') AS published
       FROM categories c ORDER BY c.position, c.name`
    )
    .all()
    .map((r) => ({
      ...categoryToApi(r),
      published: r.published,
      branchCount: branch.get(r.id)?.total || 0,
      branchPublished: branch.get(r.id)?.published || 0,
    }));
}

router.get('/categories', (req, res) => res.json({ categories: listCategories() }));

function categoryFields(body, existingId) {
  const name = str(body.name, 120);
  if (!name) throw new HttpError(422, 'Il nome della categoria è obbligatorio.', { field: 'name' });
  let parentId = int(body.parentId) || null;
  if (parentId) {
    if (!db.prepare('SELECT 1 FROM categories WHERE id = ?').get(parentId)) parentId = null;
    // Refuse cycles: walk up from the new parent.
    let cur = parentId;
    while (cur && existingId) {
      if (cur === existingId) throw new HttpError(422, 'Una categoria non può stare dentro sé stessa o una sua sottocategoria.', { field: 'parentId' });
      cur = (db.prepare('SELECT parent_id FROM categories WHERE id = ?').get(cur) || {}).parent_id;
    }
  }
  return {
    name,
    slug: uniqueSlug('categories', str(body.slug, 120) || name, existingId),
    description: str(body.description, 4000),
    parent_id: parentId,
    visible: body.visible === undefined ? 1 : bool(body.visible),
  };
}

router.post('/categories', (req, res) => {
  const f = categoryFields(req.body || {}, null);
  const position = db.prepare('SELECT COALESCE(MAX(position), -1) + 1 p FROM categories WHERE parent_id IS ?').get(f.parent_id).p;
  const info = db.prepare(
    'INSERT INTO categories (name, slug, description, parent_id, visible, position) VALUES (@name, @slug, @description, @parent_id, @visible, @position)'
  ).run({ ...f, position });
  res.status(201).json({ category: listCategories().find((c) => c.id === info.lastInsertRowid) });
});

router.put('/categories/order', (req, res) => {
  const ids = (Array.isArray(req.body.ids) ? req.body.ids : []).map(Number).filter(Boolean);
  const upd = db.prepare('UPDATE categories SET position = ? WHERE id = ?');
  db.transaction(() => ids.forEach((id, i) => upd.run(i, id)))();
  res.json({ categories: listCategories() });
});

router.put('/categories/:id', (req, res) => {
  const id = +req.params.id;
  const existing = db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
  if (!existing) throw new HttpError(404, 'Categoria non trovata.');
  const f = categoryFields(req.body || {}, id);
  let position = existing.position;
  if (f.parent_id !== existing.parent_id) {
    position = db.prepare('SELECT COALESCE(MAX(position), -1) + 1 p FROM categories WHERE parent_id IS ?').get(f.parent_id).p;
  }
  db.transaction(() => {
    db.prepare(
      `UPDATE categories SET name=@name, slug=@slug, description=@description, parent_id=@parent_id,
       visible=@visible, position=@position, updated_at=datetime('now') WHERE id=@id`
    ).run({ ...f, position, id });
    if (f.parent_id !== existing.parent_id) syncAllOrder(); // the branch changed: ancestors list different products
  })();
  res.json({ category: listCategories().find((c) => c.id === id) });
});

router.delete('/categories/:id', (req, res) => {
  const id = +req.params.id;
  const existing = db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
  if (!existing) throw new HttpError(404, 'Categoria non trovata.');
  db.transaction(() => {
    // Children move up one level instead of becoming orphans at the root.
    db.prepare('UPDATE categories SET parent_id = ? WHERE parent_id = ?').run(existing.parent_id, id);
    db.prepare('DELETE FROM categories WHERE id = ?').run(id);
    syncAllOrder();
  })();
  res.json({ ok: true });
});

/* ================================================================== */
/* Settings, password, backup                                          */
/* ================================================================== */

router.get('/settings', (req, res) => res.json({ settings: getSettings() }));

router.put('/settings', (req, res) => {
  const b = req.body || {};
  const patch = {};
  for (const k of ['siteName', 'siteKicker', 'tagline', 'intro', 'contactEmail', 'contactPhone', 'whatsapp', 'address', 'instagram', 'footerNote', 'giftNote']) {
    if (k in b) patch[k] = str(b[k], 2000);
  }
  if ('currency' in b) patch.currency = /^[A-Z]{3}$/.test(b.currency) ? b.currency : 'EUR';
  if ('showPrices' in b) patch.showPrices = !!bool(b.showPrices);
  if (patch.siteName === '') throw new HttpError(422, 'Il nome del sito è obbligatorio.', { field: 'siteName' });
  res.json({ settings: saveSettings(patch) });
});

router.put('/password', (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!auth.verifyPassword(String(req.body.current || ''), user.password_hash)) {
    throw new HttpError(422, 'La password attuale non è corretta.', { field: 'current' });
  }
  const next = String(req.body.next || '');
  if (next.length < 10) throw new HttpError(422, 'La nuova password deve avere almeno 10 caratteri.', { field: 'next' });
  const username = str(req.body.username, 80) || user.username;
  db.prepare('UPDATE users SET password_hash = ?, username = ? WHERE id = ?').run(auth.hashPassword(next), username, user.id);
  // Sign out every other session.
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND token != ?').run(user.id, req.user.token);
  res.json({ ok: true, username });
});

router.get('/export', (req, res) => {
  const order = categoryOrderMap();
  const data = {
    exportedAt: new Date().toISOString(),
    settings: getSettings(),
    categories: listCategories(),
    products: hydrate(db.prepare('SELECT * FROM products ORDER BY position, id').all(), { admin: true }).map((p) => ({
      ...p,
      catOrder: order.get(p.id) || {},
    })),
  };
  res.set('Content-Disposition', `attachment; filename="archivio-${new Date().toISOString().slice(0, 10)}.json"`);
  res.json(data);
});

module.exports = { router, cleanupOrphans };
