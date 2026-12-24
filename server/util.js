'use strict';

const { db } = require('./db');

class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

function slugify(input) {
  return String(input || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'senza-titolo';
}

/** Returns a slug unique within `table`, ignoring the row with id `exceptId`. */
function uniqueSlug(table, base, exceptId = null) {
  const root = slugify(base);
  const exists = db.prepare(`SELECT id FROM ${table} WHERE slug = ? AND (? IS NULL OR id != ?)`);
  let slug = root;
  let n = 2;
  while (exists.get(slug, exceptId, exceptId)) slug = `${root}-${n++}`;
  return slug;
}

const str = (v, max = 5000) => (v == null ? '' : String(v).trim().slice(0, max));

function num(v) {
  if (v === '' || v == null) return null;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

function int(v) {
  const n = num(v);
  return n == null ? null : Math.round(n);
}

const bool = (v) => (v === true || v === 1 || v === '1' || v === 'true' || v === 'on' ? 1 : 0);

function strList(v, maxItems = 40, maxLen = 60) {
  const arr = Array.isArray(v) ? v : String(v || '').split(',');
  const seen = new Set();
  const out = [];
  for (const raw of arr) {
    const s = str(raw, maxLen);
    if (!s || seen.has(s.toLowerCase())) continue;
    seen.add(s.toLowerCase());
    out.push(s);
    if (out.length >= maxItems) break;
  }
  return out;
}

function colorList(v) {
  if (!Array.isArray(v)) return [];
  return v
    .map((c) => ({
      name: str(c && c.name, 40),
      hex: /^#[0-9a-f]{6}$/i.test(c && c.hex) ? c.hex.toLowerCase() : '',
    }))
    .filter((c) => c.name || c.hex)
    .slice(0, 16);
}

const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

module.exports = { HttpError, slugify, uniqueSlug, str, num, int, bool, strList, colorList, asyncRoute };
