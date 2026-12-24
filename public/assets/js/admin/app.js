// Admin entry: session check, shell (sidebar / mobile tab bar), router with an
// unsaved-changes guard, and the login screen.

import { html, el } from '../shared/dom.js';
import { icon } from '../shared/icons.js';
import { toast } from '../shared/toast.js';
import { animate, EASE } from '../shared/motion.js';
import { api, setUnauthorizedHandler } from './api.js';
import { state } from './state.js';
import { confirmDialog, enter } from './ui.js';
import { dashboardView } from './views/dashboard.js';
import { productsView } from './views/products.js';
import { editorView } from './views/editor.js';
import { categoriesView } from './views/categories.js';
import { settingsView } from './views/settings.js';

const app = document.getElementById('app');

const ROUTES = [
  { re: /^\/admin\/?$/, nav: 'dashboard', view: dashboardView, title: 'Panoramica' },
  { re: /^\/admin\/oggetti\/?$/, nav: 'products', view: productsView, title: 'Oggetti' },
  { re: /^\/admin\/oggetti\/nuovo\/?$/, nav: 'products', view: editorView, title: 'Nuovo oggetto', params: () => ({ id: null }) },
  { re: /^\/admin\/oggetti\/(\d+)\/?$/, nav: 'products', view: editorView, title: 'Modifica oggetto', params: (m) => ({ id: +m[1] }) },
  { re: /^\/admin\/categorie\/?$/, nav: 'categories', view: categoriesView, title: 'Categorie' },
  { re: /^\/admin\/impostazioni\/?$/, nav: 'settings', view: settingsView, title: 'Impostazioni' },
];

let current = null; // { route, view: { el, canLeave, destroy }, url }
let main;
let navToken = 0;

function match(pathname) {
  for (const r of ROUTES) {
    const m = pathname.match(r.re);
    if (m) return { route: r, params: r.params ? r.params(m) : {} };
  }
  return null;
}

async function canLeave() {
  if (!current || !current.view.canLeave) return true;
  if (current.view.canLeave()) return true;
  return confirmDialog({
    title: 'Modifiche non salvate',
    message: 'Hai delle modifiche non salvate. Se esci adesso andranno perse.',
    confirm: 'Esci senza salvare',
    cancel: 'Resta qui',
    danger: true,
  });
}

export async function navigate(url, { replace = false, force = false } = {}) {
  const u = new URL(url, location.origin);
  if (!force && !(await canLeave())) return false;
  if (current && current.view.canLeave) current.view.canLeave = null; // left on purpose
  history[replace ? 'replaceState' : 'pushState']({ admin: true }, '', u.pathname + u.search);
  await render();
  return true;
}

async function render() {
  const token = ++navToken;
  const m = match(location.pathname);
  if (!m) { history.replaceState({ admin: true }, '', '/admin'); return render(); }
  const query = new URLSearchParams(location.search);
  document.body.classList.add('is-loading');
  if (current && current.view.destroy) current.view.destroy();
  let view;
  try {
    view = await m.route.view({ params: m.params, query, navigate, setQuery, replaceUrl });
  } catch (err) {
    if (token !== navToken) return;
    document.body.classList.remove('is-loading');
    if (err.status === 401) return;
    view = { el: el(html`<div class="page"><div class="empty-state"><h3>Qualcosa non ha funzionato</h3><p class="muted">${err.message}</p><a class="btn" href="/admin">Torna alla panoramica</a></div></div>`) };
  }
  if (token !== navToken) { view.destroy && view.destroy(); return; }
  document.body.classList.remove('is-loading');
  current = { route: m.route, view, url: location.pathname + location.search };
  main.replaceChildren(view.el);
  document.title = `${view.title || m.route.title} — Admin · ${state.settings?.siteName || 'Archivio'}`;
  setNav(m.route.nav);
  window.scrollTo(0, 0);
  enter(view.el);
  view.mounted && view.mounted();
}

/** Swaps the address of the current page (e.g. a new product got its id). */
function replaceUrl(url) {
  history.replaceState({ admin: true }, '', url);
  if (current) current.url = url;
}

/** Updates the query string of the current page without re-rendering it. */
function setQuery(params) {
  const q = new URLSearchParams(params);
  for (const [k, v] of [...q]) if (v === '' || v == null) q.delete(k);
  const s = q.toString();
  const url = location.pathname + (s ? `?${s}` : '');
  history.replaceState({ admin: true }, '', url);
  if (current) current.url = url;
}

function setNav(key) {
  document.querySelectorAll('[data-nav]').forEach((a) => {
    const on = a.dataset.nav === key;
    a.classList.toggle('is-current', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
}

/* ---------------- shell ---------------- */

function shell() {
  const name = state.settings?.siteName || 'Archivio';
  app.innerHTML = String(html`<div class="shell">
    <aside class="side textured textured--soft" aria-label="Menu amministrazione">
      <a class="side__brand" href="/admin"><span class="display">${name}</span><span class="label">Area riservata</span></a>
      <nav class="side__nav">
        <a class="nav-link" href="/admin" data-nav="dashboard">${icon('layout')}Panoramica</a>
        <a class="nav-link" href="/admin/oggetti" data-nav="products">${icon('box')}Oggetti<span class="num" data-count-products></span></a>
        <a class="nav-link" href="/admin/categorie" data-nav="categories">${icon('folder')}Categorie<span class="num" data-count-cats></span></a>
        <a class="nav-link" href="/admin/impostazioni" data-nav="settings">${icon('settings')}Impostazioni</a>
      </nav>
      <a class="btn btn--ink btn--block side__new" href="/admin/oggetti/nuovo">${icon('plus', 'i--sm')}Nuovo oggetto<span class="kbd">N</span></a>
      <div class="side__foot">
        <a class="nav-link" href="/" target="_blank" rel="noopener" data-native>${icon('external', 'i--sm')}Vedi il sito</a>
        <button class="nav-link" type="button" data-logout>${icon('logout', 'i--sm')}Esci</button>
        <div class="side__user label">${state.user.username}</div>
      </div>
    </aside>
    <header class="topbar">
      <a href="/admin" style="display:flex;align-items:baseline"><span class="display">${name}</span><span class="label">Admin</span></a>
      <div class="row" style="gap:4px">
        <a class="icon-btn icon-btn--bare" href="/" target="_blank" rel="noopener" data-native aria-label="Vedi il sito">${icon('external')}</a>
        <button class="icon-btn icon-btn--bare" type="button" data-logout aria-label="Esci">${icon('logout')}</button>
      </div>
    </header>
    <main class="main" id="main" tabindex="-1"></main>
    <nav class="tabbar" aria-label="Sezioni">
      <a href="/admin" data-nav="dashboard">${icon('layout')}Home</a>
      <a href="/admin/oggetti" data-nav="products">${icon('box')}Oggetti</a>
      <a class="tabbar__new" href="/admin/oggetti/nuovo">${icon('plus')}Nuovo</a>
      <a href="/admin/categorie" data-nav="categories">${icon('folder')}Categorie</a>
      <a href="/admin/impostazioni" data-nav="settings">${icon('settings')}Opzioni</a>
    </nav>
  </div>`);
  main = document.getElementById('main');
  const updateCounts = () => {
    const c = document.querySelector('[data-count-cats]');
    if (c) c.textContent = state.categories.length || '';
    const p = document.querySelector('[data-count-products]');
    if (p) p.textContent = state.productCount ?? '';
  };
  state.on(updateCounts);
  updateCounts();
  app.querySelectorAll('[data-logout]').forEach((b) => b.addEventListener('click', logout));
}

async function logout() {
  if (!(await canLeave())) return;
  try { await api.post('/logout'); } catch { /* ignore */ }
  location.href = '/admin';
}

/* ---------------- login ---------------- */

function loginScreen() {
  const name = state.settings?.siteName || 'Archivio';
  document.title = `Accesso — ${name}`;
  app.innerHTML = String(html`<div class="login">
    <section class="login__art textured textured--fiber">
      <span class="label">${name} · Area riservata</span>
      <div class="login__word display">Archivio</div>
      <span class="label">Catalogo · Oggetti · Categorie</span>
    </section>
    <section class="login__form">
      <form class="login__card" novalidate>
        <h1>Accedi</h1>
        <p class="muted">Inserisci le credenziali per gestire il catalogo.</p>
        <label class="field"><span class="label">Utente</span><input class="input" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
        <label class="field"><span class="label">Password</span>
          <span class="input-affix"><input class="input" type="password" name="password" autocomplete="current-password" required>
          <button type="button" class="icon-btn icon-btn--bare icon-btn--sm" style="position:absolute;right:5px;top:5px" data-peek aria-label="Mostra password">${icon('eye', 'i--sm')}</button></span>
        </label>
        <p class="login__err" role="alert"></p>
        <button class="btn btn--ink btn--block" type="submit">Entra ${icon('arrow-right', 'i--sm')}</button>
        <a class="muted link-u" href="/" data-native style="justify-self:start;font-size:14px">← Torna al sito</a>
      </form>
    </section>
  </div>`);
  document.body.classList.remove('is-loading');
  const form = app.querySelector('form');
  const err = form.querySelector('.login__err');
  form.username.focus();
  animate(app.querySelector('.login__word'), [{ opacity: 0, transform: 'translateY(40px)' }, { opacity: 1, transform: 'none' }], { duration: 1100, easing: EASE.out });
  form.querySelector('[data-peek]').addEventListener('click', (e) => {
    const p = form.password;
    p.type = p.type === 'password' ? 'text' : 'password';
    e.currentTarget.innerHTML = String(icon(p.type === 'password' ? 'eye' : 'eye-off', 'i--sm'));
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.textContent = '';
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    try {
      const { user } = await api.post('/login', { username: form.username.value.trim(), password: form.password.value });
      state.user = user;
      await start();
    } catch (ex) {
      err.textContent = ex.message;
      animate(form, [{ transform: 'translateX(0)' }, { transform: 'translateX(-8px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(-3px)' }, { transform: 'none' }], { duration: 380 });
      form.password.select();
    } finally {
      btn.disabled = false;
    }
  });
}

/* ---------------- boot ---------------- */

async function start() {
  await Promise.all([state.loadCategories(), state.loadSettings()]);
  shell();
  if (location.pathname === '/admin/login') history.replaceState({ admin: true }, '', '/admin');
  await render();
}

function bindGlobal() {
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest('a[href]');
    if (!a || a.target === '_blank' || a.hasAttribute('data-native') || a.hasAttribute('download')) return;
    const u = new URL(a.href, location.href);
    if (u.origin !== location.origin || !u.pathname.startsWith('/admin')) return;
    e.preventDefault();
    if (u.pathname + u.search === location.pathname + location.search) return;
    navigate(u.pathname + u.search);
  });

  window.addEventListener('popstate', async () => {
    if (!current) return render();
    const target = location.pathname + location.search;
    if (current.view.canLeave && !current.view.canLeave()) {
      history.pushState({ admin: true }, '', current.url); // stay until confirmed
      if (await canLeave()) navigate(target, { force: true, replace: true });
      return;
    }
    render();
  });

  window.addEventListener('beforeunload', (e) => {
    if (current && current.view.canLeave && !current.view.canLeave()) { e.preventDefault(); e.returnValue = ''; }
  });

  document.addEventListener('keydown', (e) => {
    const t = e.target;
    const typing = t.closest && t.closest('input, textarea, select, [contenteditable]');
    if (typing || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('.dlg-root, .drw-root')) return;
    if (e.key === 'n' && state.user) { e.preventDefault(); navigate('/admin/oggetti/nuovo'); }
    if (e.key === '/' && document.querySelector('[data-search-input]')) { e.preventDefault(); document.querySelector('[data-search-input]').focus(); }
  });

  setUnauthorizedHandler(() => {
    toast('Sessione scaduta: accedi di nuovo.', { type: 'error' });
    state.user = null;
    current = null;
    loginScreen();
  });
}

(async function boot() {
  bindGlobal();
  try {
    const { user } = await api.get('/me');
    state.user = user;
    await start();
  } catch (err) {
    if (err.status === 401) {
      try { state.settings = (await (await fetch('/api/site')).json()).settings; } catch { /* noop */ }
      loginScreen();
    } else {
      document.body.classList.remove('is-loading');
      app.innerHTML = String(html`<div class="page" style="padding:40px"><h1 class="page__title display">Errore</h1><p>${err.message}</p></div>`);
    }
  }
})();
