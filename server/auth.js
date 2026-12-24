'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { db, DATA_DIR } = require('./db');
const { HttpError } = require('./util');

const COOKIE = 'archivio_sid';
const SESSION_DAYS = 14;

/* ---------------- password hashing (scrypt) ---------------- */

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

function verifyPassword(password, stored) {
  const [algo, saltB64, hashB64] = String(stored).split('$');
  if (algo !== 'scrypt' || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = crypto.scryptSync(password, Buffer.from(saltB64, 'base64'), expected.length, {
    N: 16384, r: 8, p: 1,
  });
  return crypto.timingSafeEqual(expected, actual);
}

/* ---------------- bootstrap ---------------- */

function ensureAdmin() {
  const count = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
  if (count > 0) return;
  const username = (process.env.ADMIN_USER || 'admin').trim();
  let password = process.env.ADMIN_PASSWORD;
  let generated = false;
  if (!password) {
    password = crypto.randomBytes(9).toString('base64url');
    generated = true;
  }
  db.prepare('INSERT INTO users (username, password_hash) VALUES (?, ?)').run(username, hashPassword(password));
  if (generated) {
    const file = path.join(DATA_DIR, 'credenziali-iniziali.txt');
    fs.writeFileSync(
      file,
      `Utente: ${username}\nPassword: ${password}\n\nCambiala da Admin → Impostazioni e poi elimina questo file.\n`,
      { mode: 0o600 }
    );
    console.log('\n  ┌──────────────────────────────────────────────');
    console.log('  │ Account amministratore creato');
    console.log(`  │ utente:   ${username}`);
    console.log(`  │ password: ${password}`);
    console.log(`  │ (salvata anche in ${file})`);
    console.log('  └──────────────────────────────────────────────\n');
  }
}

/* ---------------- sessions ---------------- */

function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function createSession(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expires = Date.now() + SESSION_DAYS * 864e5;
  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(token, userId, expires);
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
  return { token, expires };
}

function setSessionCookie(req, res, token, expires) {
  const secure = req.secure ? '; Secure' : '';
  const maxAge = expires ? `; Max-Age=${Math.floor((expires - Date.now()) / 1000)}` : '; Max-Age=0';
  res.setHeader('Set-Cookie', `${COOKIE}=${token || ''}; Path=/; HttpOnly; SameSite=Lax${secure}${maxAge}`);
}

function currentUser(req) {
  const token = parseCookies(req.headers.cookie)[COOKIE];
  if (!token) return null;
  const row = db
    .prepare(
      `SELECT u.id, u.username, s.token, s.expires_at FROM sessions s
       JOIN users u ON u.id = s.user_id WHERE s.token = ?`
    )
    .get(token);
  if (!row || row.expires_at < Date.now()) return null;
  return { id: row.id, username: row.username, token: row.token };
}

/** Requires a valid session; mutating requests must also carry the X-Requested-With header (CSRF guard). */
function requireAdmin(req, res, next) {
  const user = currentUser(req);
  if (!user) return next(new HttpError(401, 'Sessione scaduta: accedi di nuovo.'));
  if (req.method !== 'GET' && req.get('X-Requested-With') !== 'archivio') {
    return next(new HttpError(403, 'Richiesta non valida.'));
  }
  req.user = user;
  next();
}

/* ---------------- login throttling ---------------- */

const attempts = new Map();
function throttleLogin(ip) {
  const now = Date.now();
  const rec = attempts.get(ip) || { n: 0, until: 0, first: now };
  if (rec.until > now) {
    throw new HttpError(429, `Troppi tentativi. Riprova tra ${Math.ceil((rec.until - now) / 1000)} secondi.`);
  }
  return rec;
}
function registerFailure(ip) {
  const now = Date.now();
  const rec = attempts.get(ip) || { n: 0, until: 0, first: now };
  if (now - rec.first > 15 * 60e3) { rec.n = 0; rec.first = now; }
  rec.n += 1;
  if (rec.n >= 5) rec.until = now + Math.min(15 * 60e3, 30e3 * 2 ** (rec.n - 5));
  attempts.set(ip, rec);
}
const clearFailures = (ip) => attempts.delete(ip);

module.exports = {
  hashPassword,
  verifyPassword,
  ensureAdmin,
  createSession,
  setSessionCookie,
  currentUser,
  requireAdmin,
  throttleLogin,
  registerFailure,
  clearFailures,
};
