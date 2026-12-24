import { html, el, esc } from '../../shared/dom.js';
import { icon } from '../../shared/icons.js';
import { pad, price, AVAILABILITY } from '../../shared/format.js';
import { animate, flip, stagger, revealText, EASE } from '../../shared/motion.js';
import { pinch } from '../../shared/gestures.js';
import { store } from '../store.js';
import { cardHtml } from '../card.js';
import { openSheet } from '../sheet.js';
import { bindFavButtons } from './common.js';
import { link } from '../paths.js';

const SORTS = {
  curated: 'In vetrina',
  new: 'Più recenti',
  'price-asc': 'Prezzo crescente',
  'price-desc': 'Prezzo decrescente',
  name: 'Nome A–Z',
};

const isMobile = () => matchMedia('(max-width: 720px)').matches;
const densityRange = () => (isMobile() ? [1, 3] : matchMedia('(max-width: 1080px)').matches ? [2, 4] : [2, 5]);
const defaultDensity = () => (isMobile() ? 2 : matchMedia('(max-width: 1080px)').matches ? 3 : 4);

function readState(route) {
  const q = route.query;
  const list = (k) => (q.get(k) ? q.get(k).split(',').filter(Boolean) : []);
  const cat = route.params.slug ? store.catBySlug.get(route.params.slug) : null;
  return {
    cat,
    missing: !!route.params.slug && !cat,
    q: q.get('q') || '',
    sort: SORTS[q.get('sort')] ? q.get('sort') : 'curated',
    avail: new Set(list('disp')),
    mat: new Set(list('mat')),
    col: new Set(list('col')),
    min: q.get('min') ? Number(q.get('min')) : null,
    max: q.get('max') ? Number(q.get('max')) : null,
    isNew: q.get('novita') === '1',
    gift: q.get('regalo') === '1',
  };
}

export function catalogView({ router }) {
  let S = null;
  let cols = clampDensity(store.density || defaultDensity());

  function clampDensity(n) {
    const [a, b] = densityRange();
    return Math.max(a, Math.min(b, n));
  }

  const node = el(`<div class="catalog">
    <section class="cat-head" data-head></section>
    <div class="toolbar">
      <div class="tabs" data-tabs role="tablist" aria-label="Sezioni"></div>
      <div class="toolbar__right">
        <button class="btn btn--sm filters-btn" type="button" data-filters>${icon('sliders', 'i--sm')} <span>Filtri</span> <span class="count" data-fcount></span></button>
        <select class="select" data-sort aria-label="Ordina">${Object.entries(SORTS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
        <div class="density" role="group" aria-label="Densità griglia" data-density></div>
      </div>
    </div>
    <div class="subcats" data-subcats></div>
    <div class="active-filters" data-active></div>
    <div class="grid" data-grid></div>
    <div class="empty" data-empty hidden>
      <h2 class="display">Nessun oggetto</h2>
      <p>Nessun risultato con i filtri attuali. Prova a rimuoverne qualcuno.</p>
      <button class="btn" type="button" data-reset>Azzera i filtri</button>
    </div>
  </div>`);
  const grid = node.querySelector('[data-grid]');

  /* ---------------- data ---------------- */

  function base() { return store.inCategory(S.cat ? S.cat.id : null); }

  function compute(list = base()) {
    let out = list;
    if (S.q) {
      const hits = new Set(store.search(S.q).map((p) => p.id));
      out = out.filter((p) => hits.has(p.id));
    }
    if (S.avail.size) out = out.filter((p) => S.avail.has(p.availability));
    if (S.mat.size) out = out.filter((p) => p.materials.some((m) => S.mat.has(m)));
    if (S.col.size) out = out.filter((p) => p.colors.some((c) => S.col.has(c.name)));
    if (S.min != null) out = out.filter((p) => p.price != null && p.price >= S.min * 100);
    if (S.max != null) out = out.filter((p) => p.price != null && p.price <= S.max * 100);
    if (S.isNew) out = out.filter((p) => p.isNew);
    if (S.gift) out = out.filter((p) => p.giftWrap || p.categories.some((c) => (store.catById.get(c) || {}).slug === 'idee-regalo'));
    const byPrice = (dir) => (a, b) => {
      if (a.price == null) return 1;
      if (b.price == null) return -1;
      return dir * (a.price - b.price);
    };
    switch (S.sort) {
      case 'new': out = out.slice().sort((a, b) => String(b.publishedAt || b.createdAt).localeCompare(String(a.publishedAt || a.createdAt))); break;
      case 'price-asc': out = out.slice().sort(byPrice(1)); break;
      case 'price-desc': out = out.slice().sort(byPrice(-1)); break;
      case 'name': out = out.slice().sort((a, b) => a.title.localeCompare(b.title, 'it')); break;
      default: break;
    }
    return out;
  }

  function filterCount() {
    return S.avail.size + S.mat.size + S.col.size + (S.min != null ? 1 : 0) + (S.max != null ? 1 : 0) + (S.isNew ? 1 : 0) + (S.gift ? 1 : 0);
  }

  function syncUrl() {
    router.replaceQuery({
      q: S.q, sort: S.sort === 'curated' ? '' : S.sort,
      disp: [...S.avail], mat: [...S.mat], col: [...S.col],
      min: S.min ?? '', max: S.max ?? '', novita: S.isNew ? '1' : '', regalo: S.gift ? '1' : '',
    });
  }

  /* ---------------- render parts ---------------- */

  function headHtml() {
    const c = S.cat;
    const trail = c ? store.ancestors(c.id) : [];
    return String(html`
      <nav class="crumbs mono" aria-label="Percorso">
        <a href="${link('/')}">Home</a><span aria-hidden="true">/</span>
        ${c ? html`<a href="${link('/catalogo')}">Catalogo</a>` : html`<span>Catalogo</span>`}
        ${trail.map((t) => html`<span aria-hidden="true">/</span><a href="${link(`/catalogo/${t.slug}`)}">${t.name}</a>`)}
        ${c ? html`<span aria-hidden="true">/</span><span>${c.name}</span>` : ''}
      </nav>
      <h1 class="cat-head__title display" data-title>${c ? c.name : 'Catalogo'}</h1>
      <div class="cat-head__side">
        ${c && c.description ? html`<p class="cat-head__desc">${c.description}</p>` : !c ? html`<p class="cat-head__desc">${store.settings.tagline}</p>` : ''}
        <span class="cat-head__count num" data-count></span>
      </div>`);
  }

  function rootOf(c) {
    if (!c) return null;
    const anc = store.ancestors(c.id);
    return anc.length ? anc[0] : c;
  }

  function tabsHtml() {
    const r = rootOf(S.cat);
    return String(html`<a class="chip ${!S.cat ? 'is-active' : ''}" href="${link(`/catalogo${location.search}`)}" role="tab" aria-selected="${!S.cat}">Tutto <span class="count num">${pad(store.products.length)}</span></a>
      ${store.roots().map((c) => html`<a class="chip ${r && r.id === c.id ? 'is-active' : ''}" href="${link(`/catalogo/${c.slug}`)}" role="tab" aria-selected="${!!(r && r.id === c.id)}">${c.name} <span class="count num">${pad(store.branchCount(c.id))}</span></a>`)}`);
  }

  function subcatsHtml() {
    const r = rootOf(S.cat);
    if (!r) return '';
    const kids = store.children(r.id);
    if (!kids.length) return '';
    return String(html`<a class="chip ${S.cat.id === r.id ? 'is-active' : ''}" href="${link(`/catalogo/${r.slug}`)}">Tutto ${r.name}</a>
      ${kids.map((k) => html`<a class="chip ${S.cat.id === k.id || store.ancestors(S.cat.id).some((a) => a.id === k.id) ? 'is-active' : ''}" href="${link(`/catalogo/${k.slug}`)}">${k.name} <span class="count num">${pad(store.branchCount(k.id))}</span></a>`)}`);
  }

  function activeHtml() {
    const chips = [];
    const x = icon('close');
    if (S.q) chips.push(`<button class="chip is-active" data-clear="q">“${esc(S.q)}” ${x}</button>`);
    for (const a of S.avail) chips.push(`<button class="chip" data-clear="disp:${esc(a)}">${esc(AVAILABILITY[a] || a)} ${x}</button>`);
    for (const m of S.mat) chips.push(`<button class="chip" data-clear="mat:${esc(m)}">${esc(m)} ${x}</button>`);
    for (const c of S.col) chips.push(`<button class="chip" data-clear="col:${esc(c)}">${esc(c)} ${x}</button>`);
    if (S.min != null || S.max != null) chips.push(`<button class="chip" data-clear="price">${S.min != null ? esc(price(S.min * 100, store.settings.currency)) : '0'} – ${S.max != null ? esc(price(S.max * 100, store.settings.currency)) : '∞'} ${x}</button>`);
    if (S.isNew) chips.push(`<button class="chip" data-clear="novita">Novità ${x}</button>`);
    if (S.gift) chips.push(`<button class="chip" data-clear="regalo">Da regalare ${x}</button>`);
    if (chips.length > 1) chips.push('<button class="chip" data-clear="all" style="border-style:dashed">Azzera tutto</button>');
    return chips.join('');
  }

  function densityHtml() {
    const [a, b] = densityRange();
    let out = '';
    for (let n = a; n <= b; n++) out += `<button class="icon-btn" type="button" data-cols="${n}" aria-pressed="${n === cols}" aria-label="${n} colonne">${icon(`cols-${Math.min(4, n)}`, 'i--sm')}</button>`;
    return out;
  }

  /* ---------------- grid reconciliation ---------------- */

  async function renderGrid({ animateIt = true, list } = {}) {
    const items = list || compute();
    node.querySelector('[data-count]').textContent = `${pad(items.length)} ${items.length === 1 ? 'oggetto' : 'oggetti'}`;
    node.querySelector('[data-fcount]').textContent = filterCount() || '';
    node.querySelector('[data-active]').innerHTML = activeHtml();
    const empty = node.querySelector('[data-empty]');

    const existing = new Map([...grid.children].map((c) => [c.dataset.key, c]));
    const wanted = new Set(items.map((p) => String(p.id)));
    const removed = [...existing.entries()].filter(([k]) => !wanted.has(k)).map(([, n]) => n);

    const mutate = () => {
      removed.forEach((n) => n.remove());
      let prev = null;
      items.forEach((p, i) => {
        let n = existing.get(String(p.id));
        if (!n || !n.isConnected) n = el(String(cardHtml(p, { eager: i < 4 })));
        if (prev ? prev.nextElementSibling !== n : grid.firstElementChild !== n) {
          if (prev) prev.after(n); else grid.prepend(n);
        }
        prev = n;
      });
      empty.hidden = items.length > 0;
    };

    if (!animateIt) { mutate(); return; }
    if (removed.length) {
      const vh = innerHeight;
      await Promise.all(removed.filter((n) => { const r = n.getBoundingClientRect(); return r.bottom > 0 && r.top < vh; })
        .map((n) => animate(n, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.94)' }], { duration: 200, easing: EASE.in })));
    }
    await flip(grid, mutate, { duration: 700 });
    if (items.length === 0) animate(empty, [{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 600 });
  }

  function setCols(n, { animateIt = true } = {}) {
    n = clampDensity(n);
    if (n === cols && grid.dataset.cols === String(n)) return;
    cols = n;
    store.density = n;
    node.querySelectorAll('[data-cols]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.cols) === n)));
    const apply = () => { grid.style.setProperty('--cols', n); grid.dataset.cols = n; };
    if (!animateIt) return apply();
    return flip(grid, apply, { duration: 720, uniform: true, enter: false });
  }

  /* ---------------- filters sheet ---------------- */

  function openFilters() {
    const list = base();
    const counts = (fn) => {
      const m = new Map();
      for (const p of list) for (const v of fn(p)) m.set(v, (m.get(v) || 0) + 1);
      return m;
    };
    const avail = counts((p) => [p.availability]);
    const mats = [...counts((p) => p.materials).entries()].sort((a, b) => b[1] - a[1]);
    const colorHex = new Map();
    for (const p of list) for (const c of p.colors) if (c.name && !colorHex.has(c.name)) colorHex.set(c.name, c.hex);
    const colors = [...counts((p) => p.colors.map((c) => c.name).filter(Boolean)).entries()].sort((a, b) => b[1] - a[1]);
    const prices = list.map((p) => p.price).filter((v) => v != null);
    const pmin = prices.length ? Math.floor(Math.min(...prices) / 100) : 0;
    const pmax = prices.length ? Math.ceil(Math.max(...prices) / 100) : 0;

    const body = String(html`<form data-form>
      <div class="fgroup"><div class="fgroup__t"><span class="label">Disponibilità</span></div>
        <div class="fgroup__list">${Object.keys(AVAILABILITY).filter((k) => avail.has(k)).map((k) => html`<label class="check"><input type="checkbox" name="disp" value="${k}" ${S.avail.has(k) ? 'checked' : ''}><span class="check__box"></span><span class="avail avail--${k}">${AVAILABILITY[k]}</span><span class="muted num" style="margin-left:auto;font-size:12px">${pad(avail.get(k))}</span></label>`)}</div>
      </div>
      ${mats.length ? html`<div class="fgroup"><div class="fgroup__t"><span class="label">Materiali</span></div>
        <div class="fgroup__chips">${mats.map(([m, n]) => html`<button type="button" class="chip" data-toggle="mat" data-v="${m}" aria-pressed="${S.mat.has(m)}">${m} <span class="count">${n}</span></button>`)}</div></div>` : ''}
      ${colors.length ? html`<div class="fgroup"><div class="fgroup__t"><span class="label">Colori</span></div>
        <div class="fgroup__chips">${colors.map(([c]) => html`<button type="button" class="chip" data-toggle="col" data-v="${c}" aria-pressed="${S.col.has(c)}"><i class="swatch" style="--c:${colorHex.get(c) || 'transparent'}"></i>${c}</button>`)}</div></div>` : ''}
      ${prices.length && store.settings.showPrices ? html`<div class="fgroup"><div class="fgroup__t"><span class="label">Prezzo (${store.settings.currency})</span><span class="label num">${pmin} – ${pmax}</span></div>
        <div class="fgroup__range">
          <input class="input num" type="number" inputmode="numeric" name="min" placeholder="${pmin}" value="${S.min ?? ''}" aria-label="Prezzo minimo">
          <span class="muted">—</span>
          <input class="input num" type="number" inputmode="numeric" name="max" placeholder="${pmax}" value="${S.max ?? ''}" aria-label="Prezzo massimo">
        </div></div>` : ''}
      <div class="fgroup fgroup__list">
        <label class="switch"><input type="checkbox" name="novita" ${S.isNew ? 'checked' : ''}><span class="switch__track"></span>Solo novità</label>
        <label class="switch"><input type="checkbox" name="regalo" ${S.gift ? 'checked' : ''}><span class="switch__track"></span>Da regalare</label>
      </div>
    </form>`);
    const footer = `<button class="btn" type="button" data-freset>Azzera</button><button class="btn btn--ink" type="button" data-fdone>Mostra <span data-n></span></button>`;
    const sh = openSheet({ title: 'Filtri', body, footer });
    const form = sh.bd.querySelector('form');
    const n = () => { sh.ft.querySelector('[data-n]').textContent = `${compute().length} oggetti`; };
    n();
    const apply = () => { syncUrl(); renderGrid(); n(); };
    form.addEventListener('change', (e) => {
      const t = e.target;
      if (t.name === 'disp') t.checked ? S.avail.add(t.value) : S.avail.delete(t.value);
      if (t.name === 'novita') S.isNew = t.checked;
      if (t.name === 'regalo') S.gift = t.checked;
      if (t.name === 'min' || t.name === 'max') S[t.name] = t.value === '' ? null : Math.max(0, Number(t.value));
      apply();
    });
    form.addEventListener('submit', (e) => { e.preventDefault(); sh.close(); });
    form.addEventListener('click', (e) => {
      const b = e.target.closest('[data-toggle]');
      if (!b) return;
      const set = S[b.dataset.toggle];
      const v = b.dataset.v;
      set.has(v) ? set.delete(v) : set.add(v);
      b.setAttribute('aria-pressed', String(set.has(v)));
      apply();
    });
    sh.ft.querySelector('[data-fdone]').addEventListener('click', () => sh.close());
    sh.ft.querySelector('[data-freset]').addEventListener('click', () => {
      clearFilters();
      form.querySelectorAll('input[type=checkbox]').forEach((i) => { i.checked = false; });
      form.querySelectorAll('input[type=number]').forEach((i) => { i.value = ''; });
      form.querySelectorAll('[data-toggle]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
      apply();
    });
  }

  function clearFilters() {
    S.avail.clear(); S.mat.clear(); S.col.clear();
    S.min = null; S.max = null; S.isNew = false; S.gift = false;
  }

  /* ---------------- events ---------------- */

  node.querySelector('[data-filters]').addEventListener('click', openFilters);
  node.querySelector('[data-sort]').addEventListener('change', (e) => { S.sort = e.target.value; syncUrl(); renderGrid(); });
  node.querySelector('[data-density]').addEventListener('click', (e) => {
    const b = e.target.closest('[data-cols]');
    if (b) setCols(Number(b.dataset.cols));
  });
  node.querySelector('[data-active]').addEventListener('click', (e) => {
    const b = e.target.closest('[data-clear]');
    if (!b) return;
    const [k, v] = b.dataset.clear.split(/:(.*)/s);
    if (k === 'q') S.q = '';
    else if (k === 'disp') S.avail.delete(v);
    else if (k === 'mat') S.mat.delete(v);
    else if (k === 'col') S.col.delete(v);
    else if (k === 'price') { S.min = null; S.max = null; }
    else if (k === 'novita') S.isNew = false;
    else if (k === 'regalo') S.gift = false;
    else if (k === 'all') { clearFilters(); S.q = ''; }
    syncUrl();
    renderGrid();
  });
  node.querySelector('[data-reset]').addEventListener('click', () => { clearFilters(); S.q = ''; syncUrl(); renderGrid(); });

  const cleanups = [bindFavButtons(node)];

  // pinch the grid to change density (touch)
  let pinchStep = 0;
  const hint = el('<div class="pinch-hint mono"></div>');
  const p = pinch(grid, {
    onStart: () => { pinchStep = 0; },
    onMove: ({ scale }) => {
      const target = scale > 1.22 ? -1 : scale < 0.8 ? 1 : 0;
      if (target && target !== pinchStep) {
        pinchStep = target;
        const next = clampDensity(cols + target);
        if (next !== cols) {
          setCols(next);
          if (!hint.isConnected) document.body.appendChild(hint);
          hint.textContent = `${next} ${next === 1 ? 'colonna' : 'colonne'}`;
          animate(hint, [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], { duration: 1000 });
        }
      }
    },
  });
  cleanups.push(() => { p.destroy(); hint.remove(); });

  const onResize = () => {
    const n = clampDensity(cols);
    if (n !== Number(grid.dataset.cols)) setCols(n, { animateIt: false });
    node.querySelector('[data-density]').innerHTML = densityHtml();
  };
  window.addEventListener('resize', onResize);
  cleanups.push(() => window.removeEventListener('resize', onResize));

  /* ---------------- lifecycle ---------------- */

  function applyRoute(route) {
    S = readState(route);
    node.querySelector('[data-head]').innerHTML = headHtml();
    node.querySelector('[data-tabs]').innerHTML = tabsHtml();
    node.querySelector('[data-subcats]').innerHTML = subcatsHtml();
    node.querySelector('[data-sort]').value = S.sort;
    node.querySelector('[data-density]').innerHTML = densityHtml();
  }

  function titleFor() {
    const s = store.settings;
    return `${S.cat ? S.cat.name : 'Catalogo'} — ${s.siteName}`;
  }

  function scrollTabIntoView() {
    const a = node.querySelector('.tabs .is-active');
    if (a) a.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }

  const view = {
    name: 'catalog',
    node,
    get title() { return titleFor(); },
    list: () => compute(),
    init(route) {
      applyRoute(route);
      grid.style.setProperty('--cols', cols);
      grid.dataset.cols = cols;
      renderGrid({ animateIt: false });
    },
    async enter() {
      revealText(node.querySelector('[data-title]'), { step: 60, duration: 1000 });
      stagger(node.querySelectorAll('.crumbs, .cat-head__side, .toolbar, .subcats'), [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { delay: 150, step: 70, duration: 800 });
      const vis = [...grid.children].filter((c) => c.getBoundingClientRect().top < innerHeight);
      stagger(vis, [{ opacity: 0, transform: 'translateY(40px)' }, { opacity: 1, transform: 'none' }], { delay: 260, step: 55, duration: 900 });
      scrollTabIntoView();
    },
    /** In-place update for catalogue → catalogue navigation. */
    update(route) {
      const prev = S;
      const next = readState(route);
      const catChanged = (prev.cat && prev.cat.id) !== (next.cat && next.cat.id);
      if (catChanged) {
        const oldTitle = node.querySelector('[data-title]');
        const head = node.querySelector('[data-head]');
        applyRoute(route);
        const t = head.querySelector('[data-title]');
        if (oldTitle) {
          oldTitle.style.position = 'absolute';
          head.style.position = 'relative';
          head.appendChild(oldTitle);
          const r = t.getBoundingClientRect();
          const hr = head.getBoundingClientRect();
          oldTitle.style.left = `${r.left - hr.left}px`;
          oldTitle.style.top = `${r.top - hr.top}px`;
          oldTitle.style.margin = '0';
          animate(oldTitle, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-40%)' }], { duration: 380, easing: EASE.in }).then(() => oldTitle.remove());
        }
        revealText(t, { delay: 160, step: 60, duration: 900 });
        animate(head.querySelector('.cat-head__side'), [{ opacity: 0 }, { opacity: 1 }], { delay: 200, duration: 600 });
        const sc = node.querySelector('[data-subcats]');
        stagger(sc.children, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { step: 30, duration: 500 });
        scrollTabIntoView();
        // keep the toolbar in place: if we were scrolled past the header, jump back to the top of the grid
        const tb = node.querySelector('.toolbar');
        if (tb.getBoundingClientRect().top <= parseFloat(getComputedStyle(tb).top) + 1) {
          window.scrollTo({ top: node.querySelector('[data-head]').offsetHeight, behavior: 'smooth' });
        }
      } else {
        S = next;
        node.querySelector('[data-sort]').value = S.sort;
      }
      renderGrid();
      document.title = titleFor();
      return true;
    },
    leave: () => animate(node, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-14px)' }], { duration: 260, easing: EASE.in }),
    destroy: () => cleanups.forEach((fn) => fn && fn()),
    get missing() { return S && S.missing; },
  };
  return view;
}
