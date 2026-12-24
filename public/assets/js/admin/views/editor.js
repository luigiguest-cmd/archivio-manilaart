// Product editor: every field of the catalogue record, image upload with
// client-side resizing and drag ordering, categories, SEO, unsaved-changes guard.

import { html, el } from '../../shared/dom.js';
import { icon } from '../../shared/icons.js';
import { AVAILABILITY, STATUS, relativeDate } from '../../shared/format.js';
import { toast } from '../../shared/toast.js';
import { animate, flip, EASE } from '../../shared/motion.js';
import { api } from '../api.js';
import { state } from '../state.js';
import { sortable } from '../sortable.js';
import { prepareImage, ACCEPT } from '../imaging.js';
import { chipsInput, confirmDialog, fieldError, layer, popMenu, busy } from '../ui.js';

const slugify = (s) => String(s || '')
  .normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/['’`]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);

const euros = (cents) => (cents == null ? '' : String(cents / 100).replace('.', ','));
const numStr = (n) => (n == null ? '' : String(n).replace('.', ','));

function blank() {
  return {
    id: null, title: '', subtitle: '', slug: '', rawCode: '', description: '', status: 'draft', availability: 'available',
    quantity: null, price: null, comparePrice: null, priceOnRequest: false, featured: false, isNew: true,
    dimensions: { w: null, d: null, h: null, diameter: null }, weight: null, materials: [], finish: '', colors: [],
    designer: '', brand: '', origin: '', year: '', edition: '', care: '', tags: [], giftWrap: false, personalizable: false,
    notes: '', seoTitle: '', seoDescription: '', images: [], categories: [],
  };
}

/** Distinct values used across the catalogue, most frequent first. */
function used(products, pick) {
  const m = new Map();
  for (const p of products) for (const v of [].concat(pick(p) || [])) {
    if (!v) continue;
    const k = String(v).trim();
    m.set(k, (m.get(k) || 0) + 1);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'it')).map(([k]) => k);
}

export async function editorView({ params, navigate, replaceUrl }) {
  const [detail, list] = await Promise.all([
    params.id ? api.get(`/products/${params.id}`) : Promise.resolve({ product: blank() }),
    api.get('/products'),
  ]);
  let product = detail.product;
  const others = list.products.filter((p) => p.id !== product.id);
  const sugg = {
    materials: used(others, (p) => p.materials),
    tags: used(others, (p) => p.tags),
    finish: used(others, (p) => p.finish),
    designer: used(others, (p) => p.designer),
    brand: used(others, (p) => p.brand),
    origin: used(others, (p) => p.origin),
  };
  const cur = state.settings?.currency || 'EUR';
  const curSym = { EUR: '€', USD: '$', GBP: '£', CHF: 'CHF' }[cur] || cur;
  const cleanups = [];

  let images = product.images.map((i) => ({ ...i, key: `i${i.id}` }));
  let cats = new Set(product.categories);
  let colors = product.colors.map((c) => ({ ...c }));
  let slugTouched = !!product.id && product.slug !== slugify(product.title);
  let uploading = 0;
  let saving = false;

  const node = el(html`<div class="page" style="padding-top:0">
    <div class="ed-bar">
      <a class="icon-btn icon-btn--bare" href="/admin/oggetti" aria-label="Torna agli oggetti">${icon('arrow-left')}</a>
      <div class="ed-bar__t">
        <span class="label ed-bar__state" data-state><span class="dot"></span><span></span></span>
        <strong data-bar-title></strong>
      </div>
      <a class="btn btn--sm hide-m" data-preview target="_blank" rel="noopener" data-native>${icon('external', 'i--sm')}Vedi sul sito</a>
      <button class="icon-btn icon-btn--sm" type="button" data-more aria-haspopup="menu" aria-label="Altre azioni">${icon('menu', 'i--sm')}</button>
      <button class="btn btn--ink" type="button" data-save>${icon('check', 'i--sm')}Salva<span class="kbd hide-m">⌘S</span></button>
    </div>

    <form class="editor" novalidate autocomplete="off">
      <div class="editor__main">
        <section class="panel" style="order:1" data-images-panel>
          <header class="panel__hd"><h2><span class="panel__n mono">01</span>Immagini</h2><span class="label" data-img-count></span></header>
          <div class="imgs" data-imgs></div>
          <label class="drop" data-drop>
            ${icon('upload')}
            <span><strong>Trascina qui le foto</strong> oppure scegli dal dispositivo</span>
            <span class="hint">La prima è la copertina · trascina ⠿ per riordinare · JPG, PNG, WebP: ridimensionate e alleggerite in automatico</span>
            <input type="file" accept="${ACCEPT}" multiple data-file aria-label="Aggiungi immagini">
          </label>
        </section>

        <section class="panel" style="order:2">
          <header class="panel__hd"><h2><span class="panel__n mono">02</span>Scheda</h2></header>
          <div class="stack">
            <label class="field"><span class="label">Titolo <span data-count="title" class="count-hint"></span></span>
              <input class="input title-input" name="title" maxlength="200" required placeholder="Es. Vaso Anfora" value="${product.title}"></label>
            <div class="slug-row"><span class="mono">/oggetto/</span><input class="input" name="slug" value="${product.slug}" placeholder="generato dal titolo" aria-label="Indirizzo della pagina" spellcheck="false"><button type="button" class="link-u" data-slug-auto style="font-size:12px">rigenera</button></div>
            <label class="field"><span class="label">Sottotitolo <span class="count-hint" data-count="subtitle"></span></span>
              <input class="input" name="subtitle" maxlength="240" placeholder="Materiale e finitura, in una riga" value="${product.subtitle}"></label>
            <label class="field"><span class="label">Descrizione <span class="count-hint" data-count="description"></span></span>
              <textarea class="textarea" name="description" rows="7" placeholder="Racconta l’oggetto: forma, lavorazione, uso. Lascia una riga vuota tra i paragrafi.">${product.description}</textarea></label>
            <div class="grid-2">
              <label class="field"><span class="label">Codice articolo</span>
                <input class="input is-mono" name="code" maxlength="40" placeholder="Automatico: ${product.id ? product.code : 'N° progressivo'}" value="${product.rawCode || ''}"></label>
              <label class="field"><span class="label">Quantità a magazzino</span>
                <input class="input" name="quantity" inputmode="numeric" placeholder="—" value="${product.quantity ?? ''}"></label>
            </div>
          </div>
        </section>

        <section class="panel" style="order:6">
          <header class="panel__hd"><h2><span class="panel__n mono">03</span>Misure e materiali</h2>${icon('ruler', 'i--sm')}</header>
          <div class="stack">
            <div class="grid-4">
              ${[['w', 'Larghezza'], ['d', 'Profondità'], ['h', 'Altezza'], ['diameter', 'Diametro']].map(([k, label]) => html`<label class="field"><span class="label">${label}</span>
                <span class="input-affix"><input class="input" name="dim_${k}" inputmode="decimal" placeholder="—" value="${numStr(product.dimensions[k])}"><span class="input-affix__s mono">cm</span></span></label>`)}
            </div>
            <div class="grid-2">
              <label class="field"><span class="label">Peso</span><span class="input-affix"><input class="input" name="weight" inputmode="decimal" placeholder="—" value="${numStr(product.weight)}"><span class="input-affix__s mono">kg</span></span></label>
              <label class="field"><span class="label">Finitura</span><input class="input" name="finish" list="dl-finish" maxlength="200" placeholder="Es. Opaca, spazzolata" value="${product.finish}"></label>
            </div>
            <div class="field"><span class="label">Materiali</span><div data-materials></div></div>
            <div class="field"><span class="label">Colori</span><div class="colors" data-colors></div>
              <button class="btn btn--sm btn--ghost" type="button" data-color-add style="justify-self:start">${icon('plus', 'i--sm')}Aggiungi colore</button></div>
          </div>
        </section>

        <section class="panel" style="order:7">
          <header class="panel__hd"><h2><span class="panel__n mono">04</span>Provenienza</h2></header>
          <div class="grid-2">
            <label class="field"><span class="label">Designer / autore</span><input class="input" name="designer" list="dl-designer" maxlength="120" value="${product.designer}"></label>
            <label class="field"><span class="label">Marchio / laboratorio</span><input class="input" name="brand" list="dl-brand" maxlength="120" value="${product.brand}"></label>
            <label class="field"><span class="label">Provenienza</span><input class="input" name="origin" list="dl-origin" maxlength="120" placeholder="Es. Toscana, Italia" value="${product.origin}"></label>
            <label class="field"><span class="label">Anno</span><input class="input" name="year" maxlength="40" placeholder="Es. 2024" value="${product.year}"></label>
            <label class="field span-2"><span class="label">Edizione / serie</span><input class="input" name="edition" maxlength="120" placeholder="Es. Tiratura di 30 esemplari" value="${product.edition}"></label>
          </div>
        </section>

        <section class="panel" style="order:8">
          <header class="panel__hd"><h2><span class="panel__n mono">05</span>Regalo e cura</h2>${icon('gift', 'i--sm')}</header>
          <div class="stack">
            <div class="row" style="gap:28px">
              <label class="switch"><input type="checkbox" name="giftWrap" ${product.giftWrap ? 'checked' : ''}><span class="switch__track"></span>Confezione regalo</label>
              <label class="switch"><input type="checkbox" name="personalizable" ${product.personalizable ? 'checked' : ''}><span class="switch__track"></span>Personalizzabile</label>
            </div>
            <div class="field"><span class="label">Parole chiave <span class="muted" style="text-transform:none;letter-spacing:0">— aiutano la ricerca: occasioni, stili, destinatari</span></span><div data-tags></div></div>
            <label class="field"><span class="label">Cura e manutenzione</span><textarea class="textarea" name="care" rows="3" maxlength="4000" placeholder="Es. Pulire con un panno morbido e asciutto.">${product.care}</textarea></label>
          </div>
        </section>
      </div>

      <aside class="editor__side">
        <section class="panel textured textured--soft" style="order:3">
          <header class="panel__hd"><h3>Pubblicazione</h3><span class="status status--${product.status}" data-status-pill>${STATUS[product.status]}</span></header>
          <div class="stack">
            <div class="seg seg--block" role="radiogroup" aria-label="Stato" data-status>
              ${Object.entries({ draft: 'Bozza', published: 'Pubblicato', archived: 'Archivio' }).map(([k, v]) => html`<button type="button" role="radio" data-v="${k}" aria-pressed="${product.status === k}" aria-checked="${product.status === k}">${v}</button>`)}
            </div>
            <p class="hint" data-status-hint></p>
            <label class="switch"><input type="checkbox" name="featured" ${product.featured ? 'checked' : ''}><span class="switch__track"></span>In evidenza in home</label>
            <label class="switch"><input type="checkbox" name="isNew" ${product.isNew ? 'checked' : ''}><span class="switch__track"></span>Etichetta “Novità”</label>
            ${product.id ? html`<div class="divider"></div><div class="label stack-sm" style="gap:6px">
              <span>Creato ${relativeDate(product.createdAt)}</span>
              <span data-updated>Modificato ${relativeDate(product.updatedAt)}</span>
              ${product.publishedAt ? html`<span>Pubblicato la prima volta ${relativeDate(product.publishedAt)}</span>` : ''}
            </div>` : ''}
          </div>
        </section>

        <section class="panel" style="order:4">
          <header class="panel__hd"><h3>Prezzo e disponibilità</h3></header>
          <div class="stack">
            <div class="grid-2">
              <label class="field"><span class="label">Prezzo</span><span class="input-affix"><input class="input" name="price" inputmode="decimal" placeholder="—" value="${euros(product.price)}"><span class="input-affix__s mono">${curSym}</span></span></label>
              <label class="field"><span class="label">Prezzo pieno</span><span class="input-affix"><input class="input" name="comparePrice" inputmode="decimal" placeholder="—" value="${euros(product.comparePrice)}"><span class="input-affix__s mono">${curSym}</span></span></label>
            </div>
            <p class="hint">Il prezzo pieno appare barrato: usalo solo per gli oggetti in offerta.</p>
            <label class="switch"><input type="checkbox" name="priceOnRequest" ${product.priceOnRequest ? 'checked' : ''}><span class="switch__track"></span>Prezzo su richiesta</label>
            <label class="field"><span class="label">Disponibilità</span>
              <select class="select" name="availability">${Object.entries(AVAILABILITY).map(([k, v]) => html`<option value="${k}" ${product.availability === k ? 'selected' : ''}>${v}</option>`)}</select></label>
          </div>
        </section>

        <section class="panel" style="order:5">
          <header class="panel__hd"><h3>Categorie</h3><span class="label" data-cat-count></span></header>
          <div class="ctree" data-cats></div>
          <div class="row row--between" style="margin-top:12px">
            <span class="hint" style="max-width:24ch">Le categorie madri mostrano già gli oggetti delle sottocategorie.</span>
            <button class="btn btn--sm" type="button" data-cat-new>${icon('plus', 'i--sm')}Nuova</button>
          </div>
        </section>

        <section class="panel" style="order:9">
          <header class="panel__hd"><h3>Motori di ricerca</h3>${icon('globe', 'i--sm')}</header>
          <div class="stack">
            <div class="panel--inset" style="padding:14px" aria-hidden="true">
              <div class="mono" style="font-size:11px;color:var(--ink-3);text-transform:none;letter-spacing:.02em" data-seo-url></div>
              <div style="font-size:18px;line-height:1.25;margin:4px 0 2px;color:#2a3a6b" data-seo-title></div>
              <div style="font-size:13px;color:var(--ink-2)" data-seo-desc></div>
            </div>
            <label class="field"><span class="label">Titolo SEO <span class="count-hint" data-count="seoTitle" data-max="60"></span></span><input class="input" name="seoTitle" maxlength="160" placeholder="Usa il titolo dell’oggetto" value="${product.seoTitle}"></label>
            <label class="field"><span class="label">Descrizione SEO <span class="count-hint" data-count="seoDescription" data-max="155"></span></span><textarea class="textarea" name="seoDescription" rows="3" maxlength="320" style="min-height:84px" placeholder="Usa il sottotitolo o l’inizio della descrizione">${product.seoDescription}</textarea></label>
          </div>
        </section>

        <section class="panel panel--inset" style="order:10">
          <header class="panel__hd"><h3>Note interne</h3>${icon('eye-off', 'i--sm')}</header>
          <textarea class="textarea" name="notes" rows="4" maxlength="8000" placeholder="Fornitore, costo, riordino… Non compaiono sul sito." style="background:var(--paper)">${product.notes || ''}</textarea>
        </section>
      </aside>
    </form>
    ${Object.entries({ finish: sugg.finish, designer: sugg.designer, brand: sugg.brand, origin: sugg.origin }).map(([k, vals]) => html`<datalist id="dl-${k}">${vals.slice(0, 40).map((v) => html`<option value="${v}">`)}</datalist>`)}
  </div>`);

  const form = node.querySelector('form');
  const $ = (sel) => node.querySelector(sel);
  const imgsHost = $('[data-imgs]');

  /* ---------------- chips ---------------- */
  const materials = chipsInput($('[data-materials]'), { value: product.materials, suggestions: sugg.materials, placeholder: 'Es. Ceramica, Ottone…', onChange: changed });
  const tags = chipsInput($('[data-tags]'), { value: product.tags, suggestions: sugg.tags, placeholder: 'Es. Matrimonio, Casa nuova…', onChange: changed });

  /* ---------------- colours ---------------- */
  function renderColors() {
    $('[data-colors]').innerHTML = String(html`${colors.map((c, i) => html`<div class="color-row" data-ci="${i}">
      <input type="color" value="${c.hex || '#c8bfae'}" data-c="hex" aria-label="Tinta">
      <input class="input input--sm" value="${c.name}" data-c="name" placeholder="Nome del colore" maxlength="40" aria-label="Nome del colore">
      <input class="input input--sm is-mono" value="${c.hex}" data-c="hex-text" placeholder="#000000" maxlength="7" aria-label="Codice esadecimale">
      <button class="icon-btn icon-btn--bare icon-btn--sm" type="button" data-c-rm aria-label="Rimuovi colore">${icon('close', 'i--sm')}</button>
    </div>`)}`);
  }
  $('[data-colors]').addEventListener('input', (e) => {
    const row = e.target.closest('[data-ci]');
    if (!row) return;
    const c = colors[+row.dataset.ci];
    const kind = e.target.dataset.c;
    if (kind === 'name') c.name = e.target.value;
    if (kind === 'hex') { c.hex = e.target.value; row.querySelector('[data-c="hex-text"]').value = c.hex; }
    if (kind === 'hex-text' && /^#[0-9a-f]{6}$/i.test(e.target.value)) { c.hex = e.target.value.toLowerCase(); row.querySelector('[data-c="hex"]').value = c.hex; }
    changed();
  });
  $('[data-colors]').addEventListener('click', (e) => {
    const rm = e.target.closest('[data-c-rm]');
    if (!rm) return;
    colors.splice(+rm.closest('[data-ci]').dataset.ci, 1);
    renderColors();
    changed();
  });
  $('[data-color-add]').addEventListener('click', () => {
    colors.push({ name: '', hex: '#c8bfae' });
    renderColors();
    $('[data-colors]').lastElementChild?.querySelector('[data-c="name"]').focus();
    changed();
  });

  /* ---------------- categories ---------------- */
  function renderCats() {
    const rows = state.flat();
    $('[data-cats]').innerHTML = rows.length
      ? String(html`${rows.map(({ cat, depth }) => html`<label class="check d${Math.min(depth, 3)} ${cat.visible ? '' : 'is-hidden-cat'}" title="${cat.visible ? '' : 'Categoria nascosta sul sito'}">
          <input type="checkbox" value="${cat.id}" data-cat ${cats.has(cat.id) ? 'checked' : ''}><span class="check__box"></span>
          <span>${cat.name}</span>${cat.visible ? '' : icon('eye-off', 'i--sm')}<span class="num">${cat.count}</span></label>`)}`)
      : '<p class="hint">Nessuna categoria: creane una.</p>';
    $('[data-cat-count]').textContent = cats.size ? `${cats.size} scelt${cats.size === 1 ? 'a' : 'e'}` : 'Nessuna';
  }
  $('[data-cats]').addEventListener('change', (e) => {
    const c = e.target.closest('[data-cat]');
    if (!c) return;
    if (c.checked) cats.add(+c.value); else cats.delete(+c.value);
    $('[data-cat-count]').textContent = cats.size ? `${cats.size} scelt${cats.size === 1 ? 'a' : 'e'}` : 'Nessuna';
    changed();
  });
  $('[data-cat-new]').addEventListener('click', async () => {
    const body = el(html`<div class="stack">
      <label class="field"><span class="label">Nome</span><input class="input" name="name" maxlength="120" autofocus></label>
      <label class="field"><span class="label">Dentro a</span><select class="select" name="parentId"><option value="">— Nessuna (primo livello)</option>${state.flat().map(({ cat, depth }) => html`<option value="${cat.id}">${'  '.repeat(depth)}${cat.name}</option>`)}</select></label>
    </div>`);
    const footer = el(html`<div style="display:contents"><button class="btn btn--ghost" type="button" data-close>Annulla</button><button class="btn btn--ink" type="button" data-ok>Crea e seleziona</button></div>`);
    const d = layer({ title: 'Nuova categoria', body, footer });
    const submit = async () => {
      try {
        const { category } = await api.post('/categories', { name: body.querySelector('[name=name]').value, parentId: body.querySelector('[name=parentId]').value || null });
        await state.loadCategories();
        cats.add(category.id);
        renderCats();
        changed();
        d.close(true);
        toast(`Categoria “${category.name}” creata`);
      } catch (err) { fieldError(body, err.field || 'name', err.message); }
    };
    d.ft.querySelector('[data-ok]').onclick = submit;
    body.querySelector('[name=name]').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
  });

  /* ---------------- images ---------------- */
  function tileHtml(img) {
    return html`<div class="tile ${img.uploading ? 'is-uploading' : ''} ${img.error ? 'is-error' : ''}" data-id="${img.key}" data-key="${img.key}">
      <div class="thumb" style="background:${img.color || 'var(--paper-lo)'}">
        ${img.thumb || img.preview ? html`<img src="${img.thumb || img.preview}" alt="" decoding="async">` : ''}
        ${img.error ? html`<span class="tile__msg">${img.error}</span>` : ''}
        ${img.uploading ? html`<span class="tile__prog"><span style="width:${Math.round((img.progress || 0) * 100)}%"></span></span>` : ''}
        <span class="tile__cover mono">Copertina</span>
      </div>
      <div class="tile__bar">
        <button class="handle" type="button" data-handle aria-label="Trascina per riordinare">${icon('drag')}</button>
        <span class="row" style="gap:4px">
          <button class="icon-btn icon-btn--sm tile__x" type="button" data-cover title="Usa come copertina" aria-label="Usa come copertina">${icon('star', 'i--sm')}</button>
          <button class="icon-btn icon-btn--sm tile__x" type="button" data-img-rm title="Rimuovi" aria-label="Rimuovi immagine">${icon('trash', 'i--sm')}</button>
        </span>
      </div>
      <input class="input tile__alt" value="${img.alt || ''}" data-alt placeholder="Testo alternativo" maxlength="240" aria-label="Descrizione dell’immagine per chi non vede">
    </div>`;
  }
  function renderImages({ animateIt = false } = {}) {
    const draw = () => { imgsHost.innerHTML = String(html`${images.map(tileHtml)}`); };
    if (animateIt) flip(imgsHost, draw, { duration: 460 }); else draw();
    const n = images.filter((i) => i.id).length;
    $('[data-img-count]').textContent = n ? `${n} ${n === 1 ? 'immagine' : 'immagini'}` : 'Nessuna immagine';
    imgsHost.querySelectorAll('[data-cover]').forEach((b, i) => { b.hidden = i === 0; });
  }
  function updateTile(img) {
    const t = imgsHost.querySelector(`[data-key="${img.key}"]`);
    if (!t) return;
    const fresh = el(tileHtml(img));
    const alt = t.querySelector('[data-alt]');
    if (alt && document.activeElement === alt) { // don't steal focus while typing
      t.querySelector('.thumb').replaceWith(fresh.querySelector('.thumb'));
      t.className = fresh.className;
    } else t.replaceWith(fresh);
    imgsHost.querySelectorAll('[data-cover]').forEach((b, i) => { b.hidden = i === 0; });
  }
  cleanups.push(sortable(imgsHost, {
    items: '.tile',
    mode: 'grid',
    onSort: (keys) => {
      images = keys.map((k) => images.find((i) => i.key === k)).filter(Boolean);
      imgsHost.querySelectorAll('[data-cover]').forEach((b, i) => { b.hidden = i === 0; });
      changed();
    },
  }));
  imgsHost.addEventListener('input', (e) => {
    if (!e.target.matches('[data-alt]')) return;
    const img = images.find((i) => i.key === e.target.closest('.tile').dataset.key);
    if (img) { img.alt = e.target.value; changed(); }
  });
  imgsHost.addEventListener('click', (e) => {
    const tile = e.target.closest('.tile');
    if (!tile) return;
    const idx = images.findIndex((i) => i.key === tile.dataset.key);
    if (idx < 0) return;
    if (e.target.closest('[data-img-rm]')) {
      const [gone] = images.splice(idx, 1);
      renderImages({ animateIt: true });
      changed();
      if (gone.id) {
        toast('Immagine rimossa (verrà eliminata al salvataggio)', {
          action: { label: 'Annulla', run: () => { images.splice(idx, 0, gone); renderImages({ animateIt: true }); changed(); } },
          timeout: 5000,
        });
      }
    } else if (e.target.closest('[data-cover]')) {
      const [img] = images.splice(idx, 1);
      images.unshift(img);
      renderImages({ animateIt: true });
      changed();
    }
  });

  let queue = Promise.resolve();
  async function addFiles(files) {
    const list = Array.from(files || []).filter((f) => /^image\//.test(f.type) || /\.(jpe?g|png|webp|avif|heic|heif|gif)$/i.test(f.name));
    if (!list.length) { toast('Nessuna immagine riconosciuta.', { type: 'error' }); return; }
    const entries = list.map((file) => ({ key: `n${Math.random().toString(36).slice(2, 9)}`, file, uploading: true, progress: 0, alt: product.title || '' }));
    images.push(...entries);
    renderImages();
    changed();
    for (const entry of entries) {
      uploading++;
      queue = queue.then(() => uploadOne(entry)).finally(() => { uploading--; changed(); });
    }
  }
  async function uploadOne(entry) {
    try {
      const prepared = await prepareImage(entry.file);
      entry.preview = prepared.preview;
      entry.color = prepared.color;
      updateTile(entry);
      const image = await api.upload({ image: prepared.image, thumb: prepared.thumb, w: prepared.w, h: prepared.h, color: prepared.color, alt: entry.alt }, (p) => {
        entry.progress = p;
        const bar = imgsHost.querySelector(`[data-key="${entry.key}"] .tile__prog span`);
        if (bar) bar.style.width = `${Math.round(p * 100)}%`;
      });
      Object.assign(entry, image, { uploading: false, file: null });
      updateTile(entry);
      setTimeout(() => URL.revokeObjectURL(prepared.preview), 4000);
    } catch (err) {
      entry.uploading = false;
      entry.error = err.message || 'Caricamento non riuscito';
      updateTile(entry);
      setTimeout(() => {
        images = images.filter((i) => i !== entry);
        renderImages({ animateIt: true });
        changed();
      }, 4500);
    }
  }
  const drop = $('[data-drop]');
  $('[data-file]').addEventListener('change', (e) => { addFiles(e.target.files); e.target.value = ''; });
  const panel = $('[data-images-panel]');
  let dragDepth = 0;
  panel.addEventListener('dragenter', (e) => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); dragDepth++; drop.classList.add('is-over'); } });
  panel.addEventListener('dragover', (e) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
  panel.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; drop.classList.remove('is-over'); } });
  panel.addEventListener('drop', (e) => {
    if (!e.dataTransfer?.files.length) return;
    e.preventDefault();
    dragDepth = 0;
    drop.classList.remove('is-over');
    addFiles(e.dataTransfer.files);
  });
  const onPaste = (e) => {
    const files = Array.from(e.clipboardData?.files || []).filter((f) => f.type.startsWith('image/'));
    if (files.length) { e.preventDefault(); addFiles(files); }
  };
  document.addEventListener('paste', onPaste);
  cleanups.push(() => document.removeEventListener('paste', onPaste));

  /* ---------------- status ---------------- */
  let status = product.status;
  const statusHints = {
    draft: 'Bozza: visibile solo qui, non sul sito.',
    published: 'Pubblicato: visibile a tutti nel catalogo.',
    archived: 'Archiviato: nascosto dal sito, conservato qui.',
  };
  function renderStatus() {
    node.querySelectorAll('[data-status] [data-v]').forEach((b) => {
      const on = b.dataset.v === status;
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-checked', String(on));
    });
    $('[data-status-hint]').textContent = statusHints[status];
    const pill = $('[data-status-pill]');
    pill.className = `status status--${status}`;
    pill.textContent = STATUS[status];
  }
  $('[data-status]').addEventListener('click', (e) => {
    const b = e.target.closest('[data-v]');
    if (!b) return;
    status = b.dataset.v;
    renderStatus();
    changed();
  });

  /* ---------------- derived bits ---------------- */
  function updateCounts() {
    node.querySelectorAll('[data-count]').forEach((n) => {
      const f = form.elements[n.dataset.count];
      const len = f.value.length;
      const max = +n.dataset.max || 0;
      n.textContent = max ? `${len}/${max}` : len ? String(len) : '';
      n.classList.toggle('is-over', !!max && len > max);
    });
  }
  function updateSeo() {
    const site = state.settings?.siteName || 'Archivio';
    const t = form.seoTitle.value.trim() || `${form.title.value.trim() || 'Senza titolo'} — ${site}`;
    const d = form.seoDescription.value.trim() || form.subtitle.value.trim() || form.description.value.trim().slice(0, 155);
    $('[data-seo-url]').textContent = `${location.host}/oggetto/${form.slug.value.trim() || slugify(form.title.value) || '…'}`;
    $('[data-seo-title]').textContent = t;
    $('[data-seo-desc]').textContent = d || 'Aggiungi una descrizione per i risultati di ricerca.';
  }
  function updateBar() {
    $('[data-bar-title]').textContent = form.title.value.trim() || (product.id ? 'Senza titolo' : 'Nuovo oggetto');
    const st = $('[data-state]');
    const dirty = isDirty();
    st.classList.toggle('is-dirty', dirty || !product.id);
    st.lastElementChild.textContent = uploading ? 'Caricamento immagini…' : !product.id ? 'Nuovo · non ancora salvato' : dirty ? 'Modifiche non salvate' : 'Tutto salvato';
    const prev = $('[data-preview]');
    const live = product.id && product.status === 'published';
    prev.hidden = !live;
    if (live) prev.href = `/oggetto/${product.slug}`;
  }

  /* ---------------- model ---------------- */
  function collect() {
    const v = (n) => form.elements[n].value;
    const c = (n) => form.elements[n].checked;
    return {
      title: v('title').trim(), slug: v('slug').trim(), subtitle: v('subtitle').trim(), description: v('description').trim(),
      code: v('code').trim(), quantity: v('quantity').trim(), status,
      price: v('price').trim(), comparePrice: v('comparePrice').trim(), priceOnRequest: c('priceOnRequest'), availability: v('availability'),
      featured: c('featured'), isNew: c('isNew'),
      dimensions: { w: v('dim_w').trim(), d: v('dim_d').trim(), h: v('dim_h').trim(), diameter: v('dim_diameter').trim() },
      weight: v('weight').trim(), finish: v('finish').trim(), materials: materials.get(),
      colors: colors.filter((x) => x.name.trim() || x.hex).map((x) => ({ name: x.name.trim(), hex: x.hex })),
      designer: v('designer').trim(), brand: v('brand').trim(), origin: v('origin').trim(), year: v('year').trim(), edition: v('edition').trim(),
      giftWrap: c('giftWrap'), personalizable: c('personalizable'), tags: tags.get(), care: v('care').trim(),
      seoTitle: v('seoTitle').trim(), seoDescription: v('seoDescription').trim(), notes: v('notes').trim(),
      categories: [...cats].sort((a, b) => a - b),
      images: images.filter((i) => i.id).map((i) => ({ id: i.id, alt: (i.alt || '').trim() })),
    };
  }
  let baseline = JSON.stringify(collect());
  const isDirty = () => JSON.stringify(collect()) !== baseline || images.some((i) => i.uploading);
  function changed() {
    updateCounts();
    updateSeo();
    updateBar();
  }

  form.addEventListener('input', (e) => {
    if (e.target.name === 'title' && !slugTouched) form.slug.value = slugify(e.target.value);
    if (e.target.name === 'slug') slugTouched = true;
    if (e.target.closest('.field.has-error')) fieldError(form, null);
    changed();
  });
  form.addEventListener('change', changed);
  form.addEventListener('submit', (e) => { e.preventDefault(); save(); });
  $('[data-slug-auto]').addEventListener('click', () => {
    form.slug.value = slugify(form.title.value);
    slugTouched = false;
    changed();
  });

  /* ---------------- save / delete / duplicate ---------------- */
  async function save() {
    if (saving) return;
    if (uploading) { toast('Attendi la fine del caricamento delle immagini.'); return; }
    const data = collect();
    if (!data.title) { fieldError(form, 'title', 'Il titolo è obbligatorio.'); return; }
    if (data.status === 'published' && !data.images.length) {
      const ok = await confirmDialog({ title: 'Pubblicare senza immagini?', message: 'Nel catalogo apparirà un riquadro vuoto al posto della foto.', confirm: 'Pubblica lo stesso' });
      if (!ok) return;
    }
    saving = true;
    const btn = $('[data-save]');
    await busy(btn, async () => {
      try {
        const res = product.id ? await api.put(`/products/${product.id}`, data) : await api.post('/products', data);
        const wasNew = !product.id;
        product = res.product;
        images = product.images.map((i) => ({ ...i, key: images.find((x) => x.id === i.id)?.key || `i${i.id}` }));
        form.slug.value = product.slug;
        form.code.placeholder = `Automatico: ${product.code}`;
        slugTouched = product.slug !== slugify(product.title);
        baseline = JSON.stringify(collect());
        if (wasNew) replaceUrl(`/admin/oggetti/${product.id}`);
        const upd = $('[data-updated]');
        if (upd) upd.textContent = 'Modificato adesso';
        changed();
        toast(wasNew ? 'Oggetto creato' : 'Modifiche salvate');
        animate(btn, [{ transform: 'scale(1)' }, { transform: 'scale(0.96)' }, { transform: 'scale(1)' }], { duration: 300, easing: EASE.out });
        state.loadCategories();
      } catch (err) {
        if (err.field) fieldError(form, err.field, err.message);
        toast(err.message, { type: 'error' });
      }
    });
    saving = false;
  }
  $('[data-save]').addEventListener('click', save);
  const onKey = (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); }
  };
  document.addEventListener('keydown', onKey);
  cleanups.push(() => document.removeEventListener('keydown', onKey));

  $('[data-more]').addEventListener('click', (e) => {
    popMenu(e.currentTarget, [
      product.id && product.status === 'published' ? { label: 'Vedi sul sito', icon: 'external', run: () => window.open(`/oggetto/${product.slug}`, '_blank', 'noopener') } : null,
      product.id ? { label: 'Duplica', icon: 'copy', run: duplicate } : null,
      { label: 'Nuovo oggetto', icon: 'plus', run: () => navigate('/admin/oggetti/nuovo') },
      product.id ? 'sep' : null,
      product.id ? { label: 'Elimina…', icon: 'trash', danger: true, run: remove } : null,
    ]);
  });
  async function duplicate() {
    if (isDirty()) { toast('Salva prima le modifiche, poi duplica.'); return; }
    try {
      const { product: copy } = await api.post(`/products/${product.id}/duplicate`);
      toast(`Copia creata: “${copy.title}”`);
      navigate(`/admin/oggetti/${copy.id}`);
    } catch (err) { toast(err.message, { type: 'error' }); }
  }
  async function remove() {
    const ok = await confirmDialog({ title: `Eliminare “${product.title}”?`, message: 'L’oggetto e le sue immagini verranno eliminati definitivamente. Per toglierlo solo dal sito, archivialo.', confirm: 'Elimina', danger: true });
    if (!ok) return;
    try {
      await api.del(`/products/${product.id}`);
      toast('Oggetto eliminato');
      state.loadCategories();
      navigate('/admin/oggetti', { force: true });
    } catch (err) { toast(err.message, { type: 'error' }); }
  }

  renderColors();
  renderCats();
  renderImages();
  renderStatus();
  changed();
  cleanups.push(state.on((what) => { if (what === 'categories') renderCats(); }));

  return {
    el: node,
    title: product.id ? product.title : 'Nuovo oggetto',
    canLeave: () => !isDirty(),
    mounted() { if (!product.id) form.title.focus(); },
    destroy() { cleanups.forEach((fn) => fn()); },
  };
}

