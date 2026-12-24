// Category tree: drag to reorder siblings, edit in a drawer (name, address,
// description, parent, visibility), add sub-categories, delete.

import { html, el } from '../../shared/dom.js';
import { icon } from '../../shared/icons.js';
import { pad } from '../../shared/format.js';
import { toast } from '../../shared/toast.js';
import { api } from '../api.js';
import { state } from '../state.js';
import { sortable } from '../sortable.js';
import { confirmDialog, fieldError, layer, popMenu } from '../ui.js';

export async function categoriesView({ navigate }) {
  await state.loadCategories();
  const cleanups = [];
  let sorters = [];

  const node = el(html`<div class="page">
    <header class="page__hd">
      <div>
        <div class="page__kicker label"><span data-total></span></div>
        <h1 class="page__title display">Categorie</h1>
      </div>
      <div class="page__actions"><button class="btn btn--ink" type="button" data-new>${icon('plus', 'i--sm')}Nuova categoria</button></div>
    </header>
    <div class="scope"><span class="scope__hint">${icon('drag', 'i--sm')}<span>Trascina per cambiare l’ordine nel menu del sito. Per spostare una categoria dentro un’altra, modificala e scegli “Dentro a”.</span></span></div>
    <div class="cats" data-tree></div>
  </div>`);
  const tree = node.querySelector('[data-tree]');

  const branchHtml = (parentId) => {
    const kids = state.children(parentId);
    if (!kids.length) return '';
    return html`<ul data-parent="${parentId || ''}">${kids.map((c) => html`<li data-id="${c.id}" data-key="${c.id}">
      <div class="crow ${c.visible ? '' : 'is-hidden-cat'}">
        <button class="handle" type="button" data-handle aria-label="Trascina per riordinare ${c.name}">${icon('drag')}</button>
        <button type="button" class="crow__name" data-edit="${c.id}" style="text-align:left">
          <strong>${c.name}</strong>
          <span class="mono">/catalogo/${c.slug}${c.visible ? '' : ' · nascosta'}</span>
        </button>
        <span class="crow__count num" title="${c.branchCount !== c.count ? `${c.count} assegnati direttamente, gli altri dalle sottocategorie` : ''}">${pad(c.branchCount)} oggetti · ${pad(c.branchPublished)} pubbl.</span>
        <span class="crow__act">
          <button class="icon-btn icon-btn--bare icon-btn--sm" type="button" data-toggle="${c.id}" title="${c.visible ? 'Nascondi dal sito' : 'Mostra sul sito'}" aria-label="${c.visible ? 'Nascondi dal sito' : 'Mostra sul sito'}">${icon(c.visible ? 'eye' : 'eye-off', 'i--sm')}</button>
          <a class="icon-btn icon-btn--bare icon-btn--sm" href="/admin/oggetti?cat=${c.id}" title="Riordina gli oggetti di questa pagina" aria-label="Riordina gli oggetti">${icon('sort', 'i--sm')}</a>
          <button class="icon-btn icon-btn--bare icon-btn--sm" type="button" data-cmore="${c.id}" aria-haspopup="menu" aria-label="Altre azioni">${icon('menu', 'i--sm')}</button>
        </span>
      </div>
      ${branchHtml(c.id)}
    </li>`)}</ul>`;
  };

  function render() {
    sorters.forEach((fn) => fn());
    sorters = [];
    const roots = state.children(null);
    node.querySelector('[data-total]').textContent = `${pad(state.categories.length)} categorie · ${pad(roots.length)} principali`;
    tree.innerHTML = roots.length
      ? String(branchHtml(null))
      : String(html`<div class="empty-state"><h3>Nessuna categoria</h3><p class="muted">Le categorie organizzano il catalogo e il menu del sito.</p><button class="btn btn--ink" type="button" data-new>${icon('plus', 'i--sm')}Crea la prima</button></div>`);
    tree.querySelectorAll('ul').forEach((ul) => {
      sorters.push(sortable(ul, {
        items: 'li[data-id]',
        onSort: async (ids) => {
          try {
            const { categories } = await api.put('/categories/order', { ids: ids.map(Number) });
            state.categories = categories;
            state.emit('categories');
            toast('Ordine salvato');
          } catch (err) { toast(err.message, { type: 'error' }); render(); }
        },
      }));
    });
  }

  function edit(cat, parentId = null) {
    const isNew = !cat;
    const c = cat || { name: '', slug: '', description: '', parentId, visible: true };
    const blocked = new Set(isNew ? [] : [c.id, ...state.descendants(c.id)]);
    const body = el(html`<form class="stack" novalidate>
      <label class="field"><span class="label">Nome</span><input class="input" name="name" maxlength="120" value="${c.name}" autofocus required></label>
      <label class="field"><span class="label">Indirizzo</span><span class="input-affix input-affix--pre" style="--pre:94px"><span class="input-affix__s mono" style="font-size:11px">/catalogo/</span><input class="input is-mono" name="slug" maxlength="120" value="${c.slug}" placeholder="dal nome" style="padding-left:92px"></span></label>
      <label class="field"><span class="label">Dentro a</span><select class="select" name="parentId">
        <option value="">— Nessuna (primo livello)</option>
        ${state.flat().map(({ cat: o, depth }) => html`<option value="${o.id}" ${o.id === c.parentId ? 'selected' : ''} ${blocked.has(o.id) ? 'disabled' : ''}>${'  '.repeat(depth)}${depth ? '└ ' : ''}${o.name}</option>`)}
      </select></label>
      <label class="field"><span class="label">Descrizione</span><textarea class="textarea" name="description" rows="4" maxlength="4000" placeholder="Una o due frasi: compaiono in testa alla pagina della categoria.">${c.description}</textarea></label>
      <label class="switch"><input type="checkbox" name="visible" ${c.visible ? 'checked' : ''}><span class="switch__track"></span>Visibile sul sito</label>
      ${isNew ? '' : html`<p class="hint">La pagina mostra ${c.branchCount} oggetti (${c.branchPublished} pubblicati)${c.branchCount !== c.count ? `, di cui ${c.count} assegnati direttamente` : ''}.</p>`}
    </form>`);
    const footer = el(html`<div style="display:contents">
      ${isNew ? '' : html`<button class="btn btn--ghost btn--danger" type="button" data-del style="margin-right:auto">${icon('trash', 'i--sm')}Elimina</button>`}
      <button class="btn btn--ghost" type="button" data-close>Annulla</button>
      <button class="btn btn--ink" type="button" data-ok>${isNew ? 'Crea' : 'Salva'}</button>
    </div>`);
    const d = layer({ kind: 'drawer', title: isNew ? 'Nuova categoria' : c.name, body, footer });
    const submit = async () => {
      const f = body;
      const data = { name: f.name.value, slug: f.slug.value, parentId: f.parentId.value || null, description: f.description.value, visible: f.visible.checked };
      try {
        if (isNew) await api.post('/categories', data); else await api.put(`/categories/${c.id}`, data);
        await state.loadCategories();
        render();
        d.close(true);
        toast(isNew ? `Categoria “${data.name.trim()}” creata` : 'Categoria aggiornata');
      } catch (err) { fieldError(body, err.field || 'name', err.message); }
    };
    d.ft.querySelector('[data-ok]').onclick = submit;
    body.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
    body.name.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
    const del = d.ft.querySelector('[data-del]');
    if (del) del.onclick = async () => { d.close(false); await remove(c); };
  }

  async function remove(c) {
    const kids = state.children(c.id).length;
    const ok = await confirmDialog({
      title: `Eliminare “${c.name}”?`,
      message: `${c.count ? `${c.count} oggetti verranno tolti da questa categoria, ma restano nel catalogo e nelle altre categorie. ` : ''}${kids ? `Le ${kids} sottocategorie saliranno di un livello.` : ''}`.trim() || 'La categoria è vuota.',
      confirm: 'Elimina categoria',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.del(`/categories/${c.id}`);
      await state.loadCategories();
      render();
      toast('Categoria eliminata');
    } catch (err) { toast(err.message, { type: 'error' }); }
  }

  async function toggle(c) {
    try {
      await api.put(`/categories/${c.id}`, { name: c.name, slug: c.slug, parentId: c.parentId, description: c.description, visible: !c.visible });
      await state.loadCategories();
      render();
      toast(c.visible ? `“${c.name}” nascosta dal sito` : `“${c.name}” di nuovo visibile`);
    } catch (err) { toast(err.message, { type: 'error' }); }
  }

  node.addEventListener('click', (e) => {
    const t = e.target;
    if (t.closest('[data-new]')) return edit(null);
    const ed = t.closest('[data-edit]');
    if (ed) return edit(state.cat(ed.dataset.edit));
    const tg = t.closest('[data-toggle]');
    if (tg) return toggle(state.cat(tg.dataset.toggle));
    const m = t.closest('[data-cmore]');
    if (m) {
      const c = state.cat(m.dataset.cmore);
      popMenu(m, [
        { label: 'Modifica', icon: 'edit', run: () => edit(c) },
        { label: 'Aggiungi sottocategoria', icon: 'plus', run: () => edit(null, c.id) },
        { label: 'Riordina gli oggetti', icon: 'sort', run: () => navigate(`/admin/oggetti?cat=${c.id}`) },
        c.visible ? { label: 'Vedi sul sito', icon: 'external', run: () => window.open(`/catalogo/${c.slug}`, '_blank', 'noopener') } : null,
        'sep',
        { label: 'Elimina…', icon: 'trash', danger: true, run: () => remove(c) },
      ]);
    }
  });

  render();
  return {
    el: node,
    title: 'Categorie',
    destroy() { sorters.forEach((fn) => fn()); cleanups.forEach((fn) => fn()); },
  };
}
