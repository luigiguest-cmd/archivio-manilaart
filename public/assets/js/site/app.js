import { html } from '../shared/dom.js';
import { icon } from '../shared/icons.js';
import { toast } from '../shared/toast.js';
import { store } from './store.js';
import { createRouter, match, current } from './router.js';
import { renderHeader } from './header.js';
import { createSearch } from './search.js';
import { createProductOverlay } from './product.js';
import { homeView } from './views/home.js';
import { catalogView } from './views/catalog.js';
import { favoritesView, notFoundView } from './views/favorites.js';
import { syncFav } from './views/common.js';
import { link, STATIC } from './paths.js';

const main = document.getElementById('view');
let view = null;
let viewRoute = null;
let router;
let header;
let search;
let overlay;

function renderFooter(root) {
  const s = store.settings;
  const year = new Date().getFullYear();
  const wa = String(s.whatsapp || '').replace(/[^\d]/g, '');
  root.innerHTML = String(html`<div class="ftr__grid">
      <div><p class="ftr__lead">${s.tagline}</p></div>
      <div><h4 class="label">Contatti</h4><ul>
        ${s.contactEmail ? html`<li><a href="mailto:${s.contactEmail}" data-native>${s.contactEmail}</a></li>` : ''}
        ${s.contactPhone ? html`<li><a href="tel:${s.contactPhone.replace(/\s+/g, '')}" data-native>${s.contactPhone}</a></li>` : ''}
        ${wa ? html`<li><a href="https://wa.me/${wa}" target="_blank" rel="noopener">WhatsApp</a></li>` : ''}
        ${s.instagram ? html`<li><a href="https://instagram.com/${s.instagram.replace(/^@/, '')}" target="_blank" rel="noopener">@${s.instagram.replace(/^@/, '')}</a></li>` : ''}
        ${s.address ? html`<li class="muted">${s.address}</li>` : ''}
        ${!s.contactEmail && !s.contactPhone && !wa ? html`<li class="muted">Contatti in arrivo.</li>` : ''}
      </ul></div>
      <div><h4 class="label">Catalogo</h4><ul>
        ${store.roots().map((c) => html`<li><a href="${link(`/catalogo/${c.slug}`)}">${c.name}</a></li>`)}
      </ul></div>
      <div><h4 class="label">Archivio</h4><ul>
        <li><a href="${link('/catalogo')}">Tutti gli oggetti</a></li>
        <li><a href="${link('/preferiti')}">Preferiti</a></li>
        <li><a href="#" data-foot-search>Cerca ${icon('search', 'i--sm')}</a></li>
      </ul></div>
    </div>
    <div class="ftr__word display" aria-hidden="true">${s.siteName}</div>
    <div class="ftr__base mono"><span>© ${year} ${s.siteName}${s.footerNote ? ` · ${s.footerNote}` : ''}</span>${STATIC ? '' : html`<a href="${link('/admin')}" data-native>Area riservata</a>`}</div>`);
  root.querySelector('[data-foot-search]').addEventListener('click', (e) => { e.preventDefault(); search.open(); });
}

function createView(route) {
  switch (route.name) {
    case 'home': return homeView({ openSearch: () => search.open() });
    case 'catalog': {
      const v = catalogView({ router });
      v.init(route);
      return v.missing ? notFoundView() : v;
    }
    case 'favorites': return favoritesView();
    default: return notFoundView();
  }
}

async function mountView(route, ctx = {}) {
  const old = view;
  if (old && ctx.nav !== 'initial') await old.leave();
  if (old) old.destroy();
  view = createView(route);
  viewRoute = route;
  main.replaceChildren(view.node);
  window.scrollTo(0, ctx.scroll || 0);
  header.setCurrent(view.name);
  document.title = view.title;
  view.enter();
}

const sameBase = (a, b) => a && b && a.name === b.name && a.path === b.path;

async function handle(route, ctx = {}) {
  header.menu.close();

  if (route.name === 'product') {
    const p = store.bySlug.get(route.params.slug);
    if (!p) {
      if (overlay.isOpen()) await overlay.close();
      await mountView(route, ctx);
      return;
    }
    if (!view) await mountView(match('/catalogo'), { nav: 'initial' });
    document.title = `${p.title} — ${store.settings.siteName}`;
    const opening = overlay.isOpen() ? overlay.update(p, ctx) : overlay.open(p, ctx);
    if (search.isOpen) search.close();
    await opening;
    return;
  }

  if (search.isOpen) search.close({ instant: !!overlay.isOpen() });

  if (overlay.isOpen()) {
    if (view && (sameBase(route, viewRoute) || (route.name === 'catalog' && view.name === 'catalog'))) {
      await overlay.close();
      if (route.url !== viewRoute.url && view.update) view.update(route);
      viewRoute = route;
      document.title = view.title;
      return;
    }
    overlay.close();
  }

  if (view && view.name === route.name && view.update && view.name !== 'notfound') {
    const handled = view.update(route);
    if (handled !== false) { viewRoute = route; header.setCurrent(view.name); return; }
  }
  await mountView(route, ctx);
}

function closeProduct() {
  const depth = (history.state && history.state.depth) || 0;
  if (depth > 0) history.go(-depth);
  else router.go(viewRoute ? viewRoute.url : '/catalogo', { replace: true, force: true });
}

async function boot() {
  try {
    await store.load();
  } catch (e) {
    document.body.classList.remove('is-loading');
    main.innerHTML = '<section class="nf"><span class="label">Errore</span><h1 class="display">Archivio non raggiungibile</h1><p class="prose">Riprova tra qualche istante.</p></section>';
    return;
  }
  header = renderHeader(document.getElementById('hdr'), { onSearch: () => search.open() });
  search = createSearch();
  overlay = createProductOverlay({
    onRequestClose: closeProduct,
    getContextList: () => (view && view.list ? view.list() : store.products),
  });
  renderFooter(document.getElementById('ftr'));

  // `depth` counts product layers pushed above the base page (used by closeProduct)
  router = createRouter(handle, {
    stateFor: (r, { replace }) => {
      const depth = (history.state && history.state.depth) || 0;
      return { depth: r.name === 'product' ? (replace ? depth : depth + 1) : 0 };
    },
  });

  store.on((type, id) => { if (type === 'favorites' && id != null) syncFav(id); });

  document.addEventListener('keydown', (e) => {
    const typing = /input|textarea|select/i.test(document.activeElement.tagName) || document.activeElement.isContentEditable;
    if (e.key === '/' && !typing && !search.isOpen) { e.preventDefault(); search.open(); }
  });

  await handle(current(), { nav: 'initial' });
  document.body.classList.remove('is-loading');
  if (new URLSearchParams(location.search).has('admin-saved')) toast('Modifiche pubblicate');
}

boot();
