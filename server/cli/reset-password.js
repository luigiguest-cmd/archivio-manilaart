'use strict';

/** npm run reset-password -- <nuova-password> [utente] */
const { db } = require('../db');
const { hashPassword } = require('../auth');

const [password, username] = process.argv.slice(2);
if (!password || password.length < 10) {
  console.error('Uso: npm run reset-password -- <nuova-password (min 10 caratteri)> [utente]');
  process.exit(1);
}
const user = username
  ? db.prepare('SELECT * FROM users WHERE username = ?').get(username)
  : db.prepare('SELECT * FROM users ORDER BY id LIMIT 1').get();
if (!user) {
  db.prepare('INSERT INTO users (username, password_hash) VALUES (?, ?)').run(username || 'admin', hashPassword(password));
  console.log(`Creato l'utente ${username || 'admin'}.`);
} else {
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(password), user.id);
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);
  console.log(`Password aggiornata per ${user.username}. Tutte le sessioni sono state chiuse.`);
}
