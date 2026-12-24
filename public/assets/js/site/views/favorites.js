import { html, el } from '../../shared/dom.js';
import { icon } from '../../shared/icons.js';
import { pad } from '../../shared/format.js';
import { animate, flip, stagger, revealText, EASE } from '../../shared/motion.js';
import { store } from '../store.js';
import { cardHtml } from '../card.js';
import { openInquiry } from '../inquiry.js';
import { bindFavButtons } from './common.js';
import { link } from '../paths.js';

export function favoritesView() {
  const node = el(`<div class="favs">
    <section class="cat-head">
      <nav class="crumbs mono"><a href="${link('/')}">Home</a><span aria-hidden="true">/</span><span>Preferiti</span></nav>
      <h1 class="cat-head__title display" data-title>Preferiti</h1>
      <div class="cat-head__side"><p class="cat-head__desc">Una lista personale, salvata su questo dispositivo. Inviala in un’unica richiesta.</p><span class="cat-head__count num" data-count></span></div>
    </section>
    <div class="fav-cta" data-cta>
      <span class="label" data-total></span>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn btn--sm" type="button" data-clear>${icon('trash', 'i--sm')} Svuota</button>
        <button class="btn btn--sm btn--ink" type="button" data-ask>${icon('mail', 'i--sm')} Richiedi informazioni</button>
      </div>
    </div>
    <div class="grid" data-grid style="--cols:4"></div>
    <div class="empty" data-empty hidden>
      <h2 class="display">Ancora niente</h2>
      <p>Tocca ${icon('heart', 'i--sm')} su un oggetto per aggiungerlo a questa lista.</p>
      <a class="btn btn--ink" href="${link('/catalogo')}">Sfoglia il catalogo ${icon('arrow-right', 'i--sm')}</a>
    </div>
  </div>`);
  const grid = node.querySelector('[data-grid]');
  const setCols = () => {
    const n = matchMedia('(max-width: 720px)').matches ? 2 : matchMedia('(max-width: 1080px)').matches ? 3 : 4;
    grid.style.setProperty('--cols', n);
    grid.dataset.cols = n;
  };
  setCols();

  async function render(animateIt) {
    const list = store.favProducts();
    node.querySelector('[data-count]').textContent = `${pad(list.length)} ${list.length === 1 ? 'oggetto' : 'oggetti'}`;
    node.querySelector('[data-total]').textContent = list.length ? `${pad(list.length)} selezionati` : '';
    node.querySelector('[data-cta]').hidden = !list.length;
    const keep = new Set(list.map((p) => String(p.id)));
    const gone = [...grid.children].filter((c) => !keep.has(c.dataset.key));
    const mutate = () => {
      gone.forEach((c) => c.remove());
      const have = new Set([...grid.children].map((c) => c.dataset.key));
      for (const p of list) if (!have.has(String(p.id))) grid.appendChild(el(String(cardHtml(p))));
      node.querySelector('[data-empty]').hidden = !!list.length;
    };
    if (!animateIt) return mutate();
    await Promise.all(gone.map((c) => animate(c, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.92)' }], { duration: 260, easing: EASE.in })));
    await flip(grid, mutate);
  }

  render(false);

  const cleanups = [
    bindFavButtons(node),
    store.on((type) => { if (type === 'favorites') render(true); }),
  ];
  node.querySelector('[data-ask]').addEventListener('click', () => openInquiry(store.favProducts()));
  node.querySelector('[data-clear]').addEventListener('click', async () => {
    if (!confirm('Svuotare la lista dei preferiti?')) return;
    store.clearFavs();
  });
  window.addEventListener('resize', setCols);
  cleanups.push(() => window.removeEventListener('resize', setCols));

  return {
    name: 'favorites',
    node,
    title: `Preferiti — ${store.settings.siteName}`,
    list: () => store.favProducts(),
    enter() {
      revealText(node.querySelector('[data-title]'), { step: 60, duration: 1000 });
      stagger(grid.children, [{ opacity: 0, transform: 'translateY(32px)' }, { opacity: 1, transform: 'none' }], { delay: 200, step: 55, duration: 900 });
    },
    leave: () => animate(node, [{ opacity: 1 }, { opacity: 0, transform: 'translateY(-14px)' }], { duration: 260, easing: EASE.in }),
    destroy: () => cleanups.forEach((fn) => fn && fn()),
  };
}

export function notFoundView() {
  const node = el(String(html`<section class="nf">
    <span class="label">Errore 404</span>
    <h1 class="display">Non trovato</h1>
    <p class="prose">L’oggetto o la pagina che cerchi non è (più) in archivio.</p>
    <a class="btn btn--ink" href="${link('/catalogo')}">Torna al catalogo ${icon('arrow-right', 'i--sm')}</a>
  </section>`));
  return {
    name: 'notfound',
    node,
    title: `Non trovato — ${store.settings.siteName}`,
    list: () => store.products,
    enter: () => animate(node, [{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 700 }),
    leave: () => animate(node, [{ opacity: 1 }, { opacity: 0 }], { duration: 200 }),
    destroy() {},
  };
}
