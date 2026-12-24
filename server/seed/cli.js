'use strict';

/**
 * npm run seed            → adds the demo catalogue (only if the catalogue is empty)
 * npm run seed -- --reset → deletes ALL products, categories and images, then adds the demo catalogue
 */
const fs = require('fs');
const path = require('path');
const { db, UPLOAD_DIR } = require('../db');
const { seed } = require('./demo');

const reset = process.argv.includes('--reset');
const count = db.prepare('SELECT COUNT(*) n FROM products').get().n;

if (reset) {
  db.transaction(() => {
    db.exec('DELETE FROM category_order; DELETE FROM product_categories; DELETE FROM images; DELETE FROM products; DELETE FROM categories;');
  })();
  for (const f of fs.readdirSync(UPLOAD_DIR)) fs.unlinkSync(path.join(UPLOAD_DIR, f));
  console.log('  Catalogo svuotato.');
} else if (count > 0) {
  console.log(`  Il catalogo contiene già ${count} oggetti: nessuna modifica. Usa "npm run seed -- --reset" per ripartire da zero.`);
  process.exit(0);
}
seed({ quiet: false });
