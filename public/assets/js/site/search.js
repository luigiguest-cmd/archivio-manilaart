import { html, el, lockScroll, debounce } from '../shared/dom.js';
import { icon } from '../shared/icons.js';
import { animate, stagger, EASE } from '../shared/motion.js';
import { store } from './store.js';
import { mediaHtml, priceHtml } from './card.js';
import { link } from './paths.js';

function topTags(n = 8) {
  const count = new Map();
  for (const p of store.products) for (const t of [...p.tags, ...p.materials]) count.set(t, (count.get(t) || 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([t]) => t);
}

export function createSearch() {
  let node = null;
  let active = -1;

  function rows(list, q) {
    if (!q) return '';
    if (!list.length) return String(html`<p class="srch__none">Nessun oggetto per “${q}”. Prova con un materiale, un colore o una categoria.</p>`);
    return String(html`<ol class="srch__res">${list.slice(0, 30).map((p, i) => {
      const cat = store.catById.get(p.categories[0]);
      return html`<li><a href="${link(`/oggetto/${p.slug}`)}" data-i="${i}">
        ${mediaHtml(p, { alt: false })}
        <span class="mono code">N° ${p.code}</span>
        <span><span class="display">${p.title}</span><small>${[cat && cat.name, p.materials.join(', ')].filter(Boolean).join(' · ')}</small></span>
        <span class="num" style="font-size:13px">${priceHtml(p)}</span>
      </a></li>`;
    })}</ol>`);
  }

  function render(q) {
    // Esc in a search field clears it and fires a last (debounced) input after closing
    if (!node) return;
    const res = node.querySelector('[data-results]');
    const list = store.search(q);
    res.innerHTML = rows(list, q.trim());
    node.querySelector('[data-hint]').hidden = !!q.trim();
    active = -1;
    stagger(res.querySelectorAll('li'), [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { step: 22, duration: 420, max: 10 });
  }

  function setActive(i) {
    const links = [...node.querySelectorAll('.srch__res a')];
    if (!links.length) return;
    active = (i + links.length) % links.length;
    links.forEach((a, j) => a.classList.toggle('is-active', j === active));
    links[active].scrollIntoView({ block: 'nearest' });
  }

  function open(initial = '') {
    if (node) return;
    node = el(String(html`<div class="srch textured textured--soft" role="dialog" aria-modal="true" aria-label="Cerca">
      <div class="srch__bar">
        ${icon('search')}
        <input class="srch__input display" type="search" placeholder="Cerca nell’archivio" aria-label="Cerca" autocomplete="off" spellcheck="false">
        <button class="icon-btn icon-btn--bare" type="button" data-close aria-label="Chiudi">${icon('close')}</button>
      </div>
      <div class="srch__bd">
        <div class="srch__hint" data-hint>
          <span class="label">Prova</span>
          ${topTags().map((t) => html`<button class="chip" type="button" data-q="${t}">${t}</button>`)}
          ${store.roots().map((c) => html`<a class="chip" href="${link(`/catalogo/${c.slug}`)}">${c.name}</a>`)}
        </div>
        <div data-results></div>
      </div>
    </div>`));
    document.body.appendChild(node);
    lockScroll(true);
    const input = node.querySelector('input');
    input.value = initial;
    animate(node, [{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 560, easing: EASE.out });
    animate(node.querySelector('.srch__bar'), [{ opacity: 0, transform: 'translateY(-12px)' }, { opacity: 1, transform: 'none' }], { delay: 120, duration: 520 });
    requestAnimationFrame(() => input.focus());
    if (initial) render(initial);

    const run = debounce(() => render(input.value), 70);
    input.addEventListener('input', run);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); setActive(active + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(active - 1); }
      else if (e.key === 'Enter') {
        const links = node.querySelectorAll('.srch__res a');
        const a = links[active >= 0 ? active : 0];
        if (a) { e.preventDefault(); a.click(); }
      }
    });
    node.addEventListener('click', (e) => {
      if (e.target.closest('[data-close]')) return close();
      const q = e.target.closest('[data-q]');
      if (q) { input.value = q.dataset.q; render(input.value); input.focus(); }
    });
    node.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  }

  async function close({ instant = false } = {}) {
    if (!node) return;
    const n = node;
    node = null;
    if (!instant) await animate(n, [{ opacity: 1 }, { opacity: 0, transform: 'translateY(-10px)' }], { duration: 260, easing: EASE.in });
    n.remove();
    lockScroll(false);
  }

  return { open, close, get isOpen() { return !!node; } };
}
