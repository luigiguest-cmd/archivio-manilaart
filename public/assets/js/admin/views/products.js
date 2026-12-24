// Product list: search, filters, manual ordering (global or per category page)
// by drag & drop / keyboard / move-to-top, multi-select with bulk actions.

import { html, el, debounce } from '../../shared/dom.js';
import { icon } from '../../shared/icons.js';
import { AVAILABILITY, STATUS, price, pad } from '../../shared/format.js';
import { toast } from '../../shared/toast.js';
import { flip } from '../../shared/motion.js';
import { api } from '../api.js';
import { state } from '../state.js';
import { sortable } from '../sortable.js';
import { confirmDialog, pickCategory, popMenu } from '../ui.js';

const SORTS = {
  manual: 'Ordine manuale',
  updated: 'Ultime modifiche',
  title: 'Titolo A–Z',
  priceAsc: 'Prezzo crescente',
  priceDesc: 'Prezzo decrescente',
};

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export async function productsView({ query, setQuery, navigate }) {
  const { products } = await api.get('/products');
  let all = products;
  state.productCount = all.length;
  state.emit('count');

  const f = {
    q: query.get('q') || '',
    stato: query.get('stato') || '',
    cat: +query.get('cat') || 0,
    problemi: query.get('problemi') || '',
    ordine: SORTS[query.get('ordine')] ? query.get('ordine') : 'manual',
    vista: query.get('vista') === 'griglia' ? 'griglia' : 'lista',
  };
  if (f.cat && !state.cat(f.cat)) f.cat = 0;
  const selected = new Set();
  const cleanups = [];

  const node = el(html`<div class="page">
    <header class="page__hd">
      <div>
        <div class="page__kicker label"><span data-total></span></div>
        <h1 class="page__title display">Oggetti</h1>
      </div>
      <div class="page__actions">
        <a class="btn btn--ink" href="/admin/oggetti/nuovo" data-hide-m>${icon('plus', 'i--sm')}Nuovo oggetto</a>
      </div>
    </header>

    <div class="toolbar">
      <label class="toolbar__search">${icon('search', 'i--sm')}<input class="input" type="search" placeholder="Cerca per titolo, codice, materiale…  /" data-search-input value="${f.q}" aria-label="Cerca"></label>
      <div class="seg" data-status role="group" aria-label="Stato"></div>
      <span class="toolbar__sp"></span>
      <select class="select select--sm" data-sort aria-label="Ordina">${Object.entries(SORTS).map(([k, v]) => html`<option value="${k}" ${k === f.ordine ? 'selected' : ''}>${v}</option>`)}</select>
      <div class="seg" role="group" aria-label="Vista">
        <button type="button" data-vista="lista" aria-pressed="${f.vista === 'lista'}" aria-label="Lista">${icon('list', 'i--sm')}</button>
        <button type="button" data-vista="griglia" aria-pressed="${f.vista === 'griglia'}" aria-label="Griglia">${icon('cols-4', 'i--sm')}</button>
      </div>
    </div>

    <div class="scope">
      <span class="label">Pagina</span>
      <select class="select select--sm" data-scope aria-label="Categoria"></select>
      <span class="scope__hint" data-hint></span>
    </div>

    <div data-list></div>
  </div>`);

  const listHost = node.querySelector('[data-list]');
  const search = node.querySelector('[data-search-input]');

  /* ---------------- data shaping ---------------- */

  function scoped() {
    if (!f.cat) return all.slice().sort((a, b) => a.position - b.position || a.id - b.id);
    const branch = new Set([f.cat, ...state.descendants(f.cat)]);
    const own = (p) => (p.catOrder && p.catOrder[f.cat] != null ? p.catOrder[f.cat] : null);
    return all
      .filter((p) => p.categories.some((c) => branch.has(c)))
      .sort((a, b) => {
        const oa = own(a), ob = own(b);
        if (oa != null && ob != null) return oa - ob || a.position - b.position;
        if (oa != null) return -1;
        if (ob != null) return 1;
        return a.position - b.position;
      });
  }
  const matches = (p) => {
    if (f.stato && p.status !== f.stato) return false;
    if (f.problemi === 'immagini' && p.imageCount) return false;
    if (f.problemi === 'categoria' && p.categories.length) return false;
    if (f.q) {
      const hay = norm([p.title, p.subtitle, p.code, p.rawCode, p.slug, p.designer, p.brand, ...(p.materials || []), ...(p.tags || [])].join(' '));
      if (!norm(f.q).split(/\s+/).filter(Boolean).every((t) => hay.includes(t))) return false;
    }
    return true;
  };
  function visible() {
    let list = scoped().filter(matches);
    const by = {
      updated: (a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''),
      title: (a, b) => a.title.localeCompare(b.title, 'it'),
      priceAsc: (a, b) => (a.price ?? Infinity) - (b.price ?? Infinity),
      priceDesc: (a, b) => (b.price ?? -1) - (a.price ?? -1),
    }[f.ordine];
    if (by) list = list.slice().sort(by);
    return list;
  }
  const canSort = () => f.ordine === 'manual';

  /* ---------------- rendering ---------------- */

  const catNames = (p) => p.categories.map((id) => state.cat(id)).filter(Boolean).map((c) => c.name).join(', ');
  const priceText = (p) => (p.priceOnRequest ? 'Su richiesta' : p.price == null ? '—' : price(p.price, state.settings?.currency));
  const thumbHtml = (p) => (p.images[0]
    ? html`<span class="thumb"><img src="${p.images[0].thumb}" alt="" loading="lazy" decoding="async" style="background:${p.images[0].color}"></span>`
    : html`<span class="thumb thumb--empty" title="Nessuna immagine">${icon('image')}</span>`);
  const handleHtml = () => html`<button class="handle" type="button" data-handle aria-label="Trascina per riordinare (oppure frecce su e giù)" aria-disabled="${!canSort()}">${icon('drag')}</button>`;

  const rowHtml = (p) => html`<div class="prow ${selected.has(p.id) ? 'is-selected' : ''}" data-id="${p.id}" data-key="${p.id}">
    ${handleHtml()}
    <label class="check col-check"><input type="checkbox" data-sel="${p.id}" ${selected.has(p.id) ? 'checked' : ''} aria-label="Seleziona ${p.title}"><span class="check__box"></span></label>
    <a href="/admin/oggetti/${p.id}" tabindex="-1" aria-hidden="true">${thumbHtml(p)}</a>
    <div class="prow__title">
      <a href="/admin/oggetti/${p.id}">${p.title}</a>
      <div class="prow__sub"><span class="mono">N° ${p.code}</span>${p.subtitle ? html`<span>${p.subtitle}</span>` : ''}</div>
      <div class="prow__mob"><span class="status status--${p.status}">${STATUS[p.status]}</span><span class="num" style="font-size:12px">${priceText(p)}</span></div>
    </div>
    <div class="prow__cats col-cats">${catNames(p) || html`<span class="prow__warn">Nessuna categoria</span>`}</div>
    <div class="prow__price num col-price">${p.comparePrice && p.price != null && !p.priceOnRequest ? html`<s>${price(p.comparePrice, state.settings?.currency)}</s>` : ''}${priceText(p)}</div>
    <div class="col-status stack-sm" style="gap:5px"><span class="status status--${p.status}">${STATUS[p.status]}</span><span class="label avail avail--${p.availability}">${AVAILABILITY[p.availability]}</span></div>
    <div class="prow__flags col-flags">
      <span class="${p.featured ? 'is-on' : ''}" title="${p.featured ? 'In evidenza' : 'Non in evidenza'}">${icon('star')}</span>
      <span class="${p.isNew ? 'is-on' : ''}" title="${p.isNew ? 'Novità' : 'Non segnato come novità'}">${icon('spark')}</span>
      <span class="num ${p.imageCount ? '' : 'prow__warn'}" title="Immagini" style="font-size:11px;display:inline-flex;gap:4px;align-items:center">${icon('image')}${p.imageCount}</span>
    </div>
    <div class="prow__act">
      ${p.status === 'published' ? html`<a class="icon-btn icon-btn--bare icon-btn--sm" href="/oggetto/${p.slug}" target="_blank" rel="noopener" data-native title="Vedi sul sito" aria-label="Vedi sul sito">${icon('external', 'i--sm')}</a>` : html`<span class="icon-btn icon-btn--bare icon-btn--sm" aria-hidden="true" style="opacity:.25">${icon('eye-off', 'i--sm')}</span>`}
      <button class="icon-btn icon-btn--bare icon-btn--sm" type="button" data-dup="${p.id}" title="Duplica" aria-label="Duplica">${icon('copy', 'i--sm')}</button>
      <button class="icon-btn icon-btn--bare icon-btn--sm act-more" type="button" data-more="${p.id}" aria-haspopup="menu" aria-label="Altre azioni">${icon('menu', 'i--sm')}</button>
    </div>
  </div>`;

  const cardHtml = (p, i) => html`<div class="pcard ${selected.has(p.id) ? 'is-selected' : ''}" data-id="${p.id}" data-key="${p.id}">
    ${handleHtml()}
    <label class="check"><input type="checkbox" data-sel="${p.id}" ${selected.has(p.id) ? 'checked' : ''} aria-label="Seleziona ${p.title}"><span class="check__box"></span></label>
    <a href="/admin/oggetti/${p.id}">${thumbHtml(p)}</a>
    <div class="pcard__trow">${canSort() ? html`<span class="pcard__pos mono">${pad(i + 1)}</span>` : ''}<a class="pcard__t" href="/admin/oggetti/${p.id}">${p.title}</a></div>
    <div class="pcard__meta"><span class="status status--${p.status}">${STATUS[p.status]}</span><button class="icon-btn icon-btn--bare icon-btn--sm" type="button" data-more="${p.id}" aria-haspopup="menu" aria-label="Altre azioni">${icon('menu', 'i--sm')}</button></div>
  </div>`;

  let sorter = null;
  let sortBox = null;
  function renderList({ animate = false } = {}) {
    const list = visible();
    const mode = !all.length ? 'empty' : !list.length ? 'none' : f.vista;
    if (mode !== listHost.dataset.mode) {
      listHost.dataset.mode = mode;
      animate = false;
      if (mode === 'empty') {
        listHost.innerHTML = String(html`<div class="empty-state"><span class="label">Catalogo vuoto</span><h3>Nessun oggetto, per ora.</h3><a class="btn btn--ink" href="/admin/oggetti/nuovo">${icon('plus', 'i--sm')}Inserisci il primo oggetto</a></div>`);
      } else if (mode === 'none') {
        listHost.innerHTML = String(html`<div class="empty-state"><span class="label">0 risultati</span><h3>Nessun oggetto corrisponde ai filtri.</h3><button class="btn" type="button" data-reset>${icon('refresh', 'i--sm')}Azzera filtri</button></div>`);
      } else if (mode === 'griglia') {
        listHost.innerHTML = '<div class="pgrid" data-sortbox></div>';
      } else {
        listHost.innerHTML = String(html`<div class="plist">
          <div class="plist__head label">
            <span></span>
            <label class="check" title="Seleziona tutti"><input type="checkbox" data-all aria-label="Seleziona tutti"><span class="check__box"></span></label>
            <span></span><span>Oggetto</span><span class="col-cats">Categorie</span><span class="col-price" style="text-align:right">Prezzo</span><span class="col-status">Stato</span><span class="col-flags">Segni</span><span></span>
          </div>
          <div data-sortbox></div>
        </div>`);
      }
    }
    const box = listHost.querySelector('[data-sortbox]');
    if (box) {
      const fill = () => { box.innerHTML = String(html`${list.map((p, i) => (f.vista === 'griglia' ? cardHtml(p, i) : rowHtml(p)))}`); };
      if (animate) flip(box, fill, { duration: 480 }); else fill();
    }
    if (box !== sortBox) bindSorter(box);
    syncSelection();
    updateMeta(list);
  }

  function bindSorter(box) {
    if (sorter) { sorter(); sorter = null; }
    sortBox = box;
    if (!box) return;
    sorter = sortable(box, {
      items: '[data-id]',
      mode: f.vista === 'griglia' ? 'grid' : 'list',
      enabled: () => {
        if (!canSort()) { toast('Per riordinare a mano scegli “Ordine manuale”.'); return false; }
        return true;
      },
      onSort: (ids) => saveOrder(ids.map(Number)),
    });
  }

  function updateMeta(list) {
    const pub = all.filter((p) => p.status === 'published').length;
    node.querySelector('[data-total]').textContent = `${pad(all.length)} oggetti · ${pad(pub)} pubblicati`;
    const counts = { '': all.length, published: 0, draft: 0, archived: 0 };
    for (const p of all) counts[p.status]++;
    node.querySelector('[data-status]').innerHTML = String(html`${[['', 'Tutti'], ['published', 'Pubblicati'], ['draft', 'Bozze'], ['archived', 'Archivio']].map(([k, label]) => html`<button type="button" data-stato="${k}" aria-pressed="${f.stato === k}">${label}<span class="count">${counts[k]}</span></button>`)}`);
    const scopeSel = node.querySelector('[data-scope]');
    scopeSel.innerHTML = String(html`<option value="">Catalogo — tutti gli oggetti</option>${state.flat().map(({ cat, depth }) => html`<option value="${cat.id}" ${cat.id === f.cat ? 'selected' : ''}>${'  '.repeat(depth)}${depth ? '└ ' : ''}${cat.name} (${cat.branchCount})</option>`)}`);
    const hint = node.querySelector('[data-hint]');
    const where = f.cat ? `della pagina “${state.cat(f.cat).name}”` : 'del catalogo e della home';
    const filtered = f.q || f.stato || f.problemi;
    hint.innerHTML = String(canSort()
      ? html`${icon('drag', 'i--sm')}<span>Trascina per cambiare l’ordine ${where}.${filtered ? ' Con i filtri attivi gli oggetti nascosti restano al loro posto.' : ''}</span>`
      : html`${icon('info', 'i--sm')}<span>Ordinamento solo di consultazione: scegli “Ordine manuale” per riordinare.</span>`);
    if (f.problemi) hint.insertAdjacentHTML('beforeend', String(html` <button class="chip is-active" type="button" data-clear-problem>${f.problemi === 'immagini' ? 'Senza immagini' : 'Senza categoria'} ${icon('close', 'i--sm')}</button>`));
  }

  function writeQuery() {
    setQuery({ q: f.q, stato: f.stato, cat: f.cat || '', problemi: f.problemi, ordine: f.ordine === 'manual' ? '' : f.ordine, vista: f.vista === 'lista' ? '' : f.vista });
  }

  /* ---------------- ordering ---------------- */

  async function saveOrder(visibleIds) {
    const full = scoped().map((p) => p.id);
    const vis = new Set(visibleIds);
    let k = 0;
    const merged = full.map((id) => (vis.has(id) ? visibleIds[k++] : id));
    await persistOrder(merged, full);
  }

  async function persistOrder(ids, previous) {
    const scope = f.cat || 'global';
    const apply = (list) => {
      list.forEach((id, i) => {
        const p = all.find((x) => x.id === id);
        if (!p) return;
        if (scope === 'global') p.position = i;
        else (p.catOrder ||= {})[scope] = i;
      });
    };
    apply(ids);
    if (f.vista === 'griglia') node.querySelectorAll('.pcard__pos').forEach((n, i) => { n.textContent = pad(i + 1); });
    try {
      await api.put('/order', { scope, ids });
      toast('Ordine salvato', previous ? {
        action: {
          label: 'Annulla',
          run: async () => {
            apply(previous);
            renderList({ animate: true });
            try { await api.put('/order', { scope, ids: previous }); } catch (err) { toast(err.message, { type: 'error' }); }
          },
        },
        timeout: 5000,
      } : {});
    } catch (err) {
      toast(err.message, { type: 'error' });
      if (previous) { apply(previous); renderList(); }
    }
  }

  async function moveTo(id, where) {
    const full = scoped().map((p) => p.id);
    const rest = full.filter((x) => x !== id);
    const next = where === 'top' ? [id, ...rest] : [...rest, id];
    if (next.join() === full.join()) return;
    if (f.ordine !== 'manual') { f.ordine = 'manual'; node.querySelector('[data-sort]').value = 'manual'; writeQuery(); }
    const prev = full;
    const box = listHost.querySelector('[data-sortbox]');
    const p = all.find((x) => x.id === id);
    const apply = () => {
      next.forEach((pid, i) => {
        const x = all.find((y) => y.id === pid);
        if (f.cat) (x.catOrder ||= {})[f.cat] = i; else x.position = i;
      });
    };
    apply();
    renderList({ animate: !!box });
    await persistOrder(next, prev);
    const row = listHost.querySelector(`[data-id="${id}"]`);
    if (row && where === 'top') row.scrollIntoView({ block: 'nearest' });
    return p;
  }

  /* ---------------- selection & bulk ---------------- */

  let bar = null;
  function syncSelection() {
    for (const id of [...selected]) if (!all.some((p) => p.id === id)) selected.delete(id);
    listHost.querySelectorAll('[data-sel]').forEach((c) => {
      const on = selected.has(+c.dataset.sel);
      c.checked = on;
      c.closest('[data-id]').classList.toggle('is-selected', on);
    });
    const allBox = listHost.querySelector('[data-all]');
    if (allBox) {
      const vis = visible().map((p) => p.id);
      const n = vis.filter((id) => selected.has(id)).length;
      allBox.checked = n > 0 && n === vis.length;
      allBox.indeterminate = n > 0 && n < vis.length;
    }
    renderBar();
  }

  function renderBar() {
    document.body.classList.toggle('has-bulk', selected.size > 0);
    if (!selected.size) { if (bar) { bar.remove(); bar = null; } return; }
    const ids = [...selected];
    const items = ids.map((id) => all.find((p) => p.id === id)).filter(Boolean);
    const allFeatured = items.every((p) => p.featured);
    const markup = html`<div class="bulkbar" role="toolbar" aria-label="Azioni sugli oggetti selezionati">
      <span class="bulkbar__n mono">${selected.size} selezionat${selected.size === 1 ? 'o' : 'i'}</span>
      <button class="btn" type="button" data-bulk="publish">${icon('eye', 'i--sm')}Pubblica</button>
      <button class="btn" type="button" data-bulk="draft">${icon('edit', 'i--sm')}Bozza</button>
      <button class="btn" type="button" data-bulk="archive">${icon('box', 'i--sm')}Archivia</button>
      <button class="btn" type="button" data-bulk="${allFeatured ? 'unfeature' : 'feature'}">${icon('star', 'i--sm')}${allFeatured ? 'Togli evidenza' : 'In evidenza'}</button>
      <button class="btn" type="button" data-bulk="addCategory">${icon('folder', 'i--sm')}+ Categoria</button>
      <button class="btn" type="button" data-bulk="removeCategory">− Categoria</button>
      <button class="btn btn--danger" type="button" data-bulk="delete">${icon('trash', 'i--sm')}Elimina</button>
      <button class="icon-btn icon-btn--sm" type="button" data-bulk-clear aria-label="Deseleziona tutto">${icon('close', 'i--sm')}</button>
    </div>`;
    if (!bar) {
      bar = el(markup);
      document.body.append(bar);
      bar.animate([{ transform: 'translate(-50%, 140%)' }, { transform: 'translate(-50%, 0)' }], { duration: 480, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
      bar.addEventListener('click', onBulk);
    } else {
      bar.innerHTML = el(markup).innerHTML;
    }
  }

  async function onBulk(e) {
    if (e.target.closest('[data-bulk-clear]')) { selected.clear(); syncSelection(); return; }
    const b = e.target.closest('[data-bulk]');
    if (!b) return;
    const action = b.dataset.bulk;
    const ids = [...selected];
    const body = { action, ids };
    if (action === 'addCategory' || action === 'removeCategory') {
      let only;
      if (action === 'removeCategory') {
        const used = new Set();
        ids.forEach((id) => all.find((p) => p.id === id)?.categories.forEach((c) => used.add(c)));
        only = [...used];
        if (!only.length) { toast('Gli oggetti selezionati non hanno categorie.'); return; }
      }
      const cid = await pickCategory({ title: action === 'addCategory' ? 'Aggiungi a una categoria' : 'Togli da una categoria', confirm: action === 'addCategory' ? 'Aggiungi' : 'Togli', only });
      if (!cid) return;
      body.categoryId = cid;
    }
    if (action === 'delete') {
      const ok = await confirmDialog({
        title: `Eliminare ${ids.length === 1 ? 'l’oggetto' : `${ids.length} oggetti`}?`,
        message: 'Verranno eliminati anche le immagini e l’ordinamento nelle categorie. L’operazione non si può annullare: se vuoi solo nasconderli, usa “Archivia”.',
        confirm: 'Elimina definitivamente',
        danger: true,
      });
      if (!ok) return;
    }
    try {
      await api.post('/products/bulk', body);
      const done = {
        publish: 'pubblicati', draft: 'riportati in bozza', archive: 'archiviati', feature: 'messi in evidenza', unfeature: 'tolti dall’evidenza',
        addCategory: `aggiunti a “${state.cat(body.categoryId)?.name}”`, removeCategory: `tolti da “${state.cat(body.categoryId)?.name}”`, delete: 'eliminati',
      }[action];
      toast(`${ids.length} ${ids.length === 1 ? 'oggetto' : 'oggetti'} ${done}`);
      if (action === 'delete') selected.clear();
      await reload();
      if (action.endsWith('Category') || action === 'delete') state.loadCategories();
    } catch (err) {
      toast(err.message, { type: 'error' });
    }
  }

  async function reload({ animate = true } = {}) {
    const data = await api.get('/products');
    all = data.products;
    state.productCount = all.length;
    state.emit('count');
    renderList({ animate });
  }

  /* ---------------- row actions ---------------- */

  async function duplicate(id) {
    try {
      const { product } = await api.post(`/products/${id}/duplicate`);
      toast(`Creata la copia “${product.title}”`, { action: { label: 'Apri', run: () => navigate(`/admin/oggetti/${product.id}`) }, timeout: 5000 });
      await reload();
    } catch (err) { toast(err.message, { type: 'error' }); }
  }

  async function remove(p) {
    const ok = await confirmDialog({ title: `Eliminare “${p.title}”?`, message: 'L’oggetto e le sue immagini verranno eliminati definitivamente. Per toglierlo solo dal sito, archivialo.', confirm: 'Elimina', danger: true });
    if (!ok) return;
    try {
      await api.del(`/products/${p.id}`);
      selected.delete(p.id);
      toast('Oggetto eliminato');
      await reload();
      state.loadCategories();
    } catch (err) { toast(err.message, { type: 'error' }); }
  }

  async function quick(p, action) {
    try {
      await api.post('/products/bulk', { action, ids: [p.id] });
      await reload({ animate: false });
    } catch (err) { toast(err.message, { type: 'error' }); }
  }

  function more(btn, id) {
    const p = all.find((x) => x.id === id);
    if (!p) return;
    popMenu(btn, [
      { label: 'Modifica', icon: 'edit', run: () => navigate(`/admin/oggetti/${id}`) },
      p.status !== 'published' ? { label: 'Pubblica', icon: 'eye', run: () => quick(p, 'publish') } : { label: 'Riporta in bozza', icon: 'eye-off', run: () => quick(p, 'draft') },
      { label: p.featured ? 'Togli dall’evidenza' : 'Metti in evidenza', icon: 'star', run: () => quick(p, p.featured ? 'unfeature' : 'feature') },
      'sep',
      { label: 'Sposta in cima', icon: 'move-up', run: () => moveTo(id, 'top') },
      { label: 'Sposta in fondo', icon: 'arrow-down', run: () => moveTo(id, 'bottom') },
      'sep',
      { label: 'Duplica', icon: 'copy', run: () => duplicate(id) },
      p.status === 'published' ? { label: 'Vedi sul sito', icon: 'external', run: () => window.open(`/oggetto/${p.slug}`, '_blank', 'noopener') } : null,
      p.status !== 'archived' ? { label: 'Archivia', icon: 'box', run: () => quick(p, 'archive') } : null,
      { label: 'Elimina…', icon: 'trash', danger: true, run: () => remove(p) },
    ]);
  }

  /* ---------------- events ---------------- */

  const onSearch = debounce(() => { f.q = search.value.trim(); writeQuery(); renderList(); }, 120);
  search.addEventListener('input', onSearch);
  search.addEventListener('keydown', (e) => { if (e.key === 'Escape' && search.value) { search.value = ''; onSearch(); } });

  node.addEventListener('click', (e) => {
    const t = e.target;
    const st = t.closest('[data-stato]');
    if (st) { f.stato = st.dataset.stato; writeQuery(); renderList({ animate: true }); return; }
    const v = t.closest('[data-vista]');
    if (v) {
      f.vista = v.dataset.vista;
      node.querySelectorAll('[data-vista]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.vista === f.vista)));
      writeQuery();
      renderList();
      return;
    }
    if (t.closest('[data-reset]')) {
      Object.assign(f, { q: '', stato: '', problemi: '' });
      search.value = '';
      writeQuery();
      renderList();
      return;
    }
    if (t.closest('[data-clear-problem]')) { f.problemi = ''; writeQuery(); renderList({ animate: true }); return; }
    const dup = t.closest('[data-dup]');
    if (dup) { duplicate(+dup.dataset.dup); return; }
    const m = t.closest('[data-more]');
    if (m) { more(m, +m.dataset.more); }
  });

  node.addEventListener('change', (e) => {
    const t = e.target;
    if (t.matches('[data-sel]')) {
      const id = +t.dataset.sel;
      if (t.checked) selected.add(id); else selected.delete(id);
      // shift-click selects a range
      if (t.dataset.shift === '1' && lastChecked != null) {
        const ids = visible().map((p) => p.id);
        const [a, b] = [ids.indexOf(lastChecked), ids.indexOf(id)].sort((x, y) => x - y);
        if (a >= 0) ids.slice(a, b + 1).forEach((x) => (t.checked ? selected.add(x) : selected.delete(x)));
      }
      lastChecked = id;
      syncSelection();
    } else if (t.matches('[data-all]')) {
      const ids = visible().map((p) => p.id);
      ids.forEach((id) => (t.checked ? selected.add(id) : selected.delete(id)));
      syncSelection();
    } else if (t.matches('[data-sort]')) {
      f.ordine = t.value;
      writeQuery();
      renderList({ animate: true });
    } else if (t.matches('[data-scope]')) {
      f.cat = +t.value || 0;
      writeQuery();
      renderList({ animate: true });
    }
  });
  let lastChecked = null;
  // shift state is not on change events in every browser: remember it from the click
  node.addEventListener('click', (e) => { if (e.target.matches('[data-sel]')) e.target.dataset.shift = e.shiftKey ? '1' : ''; }, true);

  renderList();
  cleanups.push(state.on((what) => { if (what === 'categories') updateMeta(visible()); }));

  return {
    el: node,
    title: 'Oggetti',
    destroy() {
      if (sorter) sorter();
      if (bar) bar.remove();
      document.body.classList.remove('has-bulk');
      cleanups.forEach((fn) => fn());
    },
  };
}
