import { html, el } from '../../shared/dom.js';
import { icon } from '../../shared/icons.js';
import { pad } from '../../shared/format.js';
import { animate, stagger, revealText, EASE } from '../../shared/motion.js';
import { store } from '../store.js';
import { cardHtml, mediaHtml } from '../card.js';
import { bindRail, bindFavButtons } from './common.js';
import { link } from '../paths.js';

export function homeView({ openSearch }) {
  const s = store.settings;
  const featured = store.featured();
  const show = featured[0];
  const latest = store.latest(8);
  const roots = store.roots();
  const updated = store.products.reduce((m, p) => (String(p.updatedAt) > m ? String(p.updatedAt) : m), '');
  const updatedLabel = updated ? new Date(updated.replace(' ', 'T') + 'Z').toLocaleDateString('it-IT', { month: 'long', year: 'numeric' }) : '';

  const node = el(String(html`<div class="home">
    <section class="hero textured">
      <div class="hero__meta mono" data-fade>
        <span>N° ${pad(store.products.length, 3)} oggetti</span>
        <span>${pad(store.categories.length)} categorie</span>
        ${updatedLabel ? html`<span>Aggiornato a ${updatedLabel}</span>` : ''}
      </div>
      <div class="hero__body">
        <div class="hero__main">
          <h1 class="hero__title display" data-title>${s.siteKicker || s.siteName}</h1>
          <div class="hero__text">
            <p class="hero__tag" data-fade>${s.tagline}</p>
            <div data-fade>
              <p class="hero__intro prose">${s.intro}</p>
              <div class="hero__cta">
                <a class="btn btn--ink" href="${link('/catalogo')}">Esplora il catalogo ${icon('arrow-right', 'i--sm')}</a>
                <button class="btn" type="button" data-search>${icon('search', 'i--sm')} Cerca</button>
              </div>
            </div>
          </div>
        </div>
        ${show ? html`<article class="card hero__show" data-id="${show.id}" data-show>
          <a class="card__link" href="${link(`/oggetto/${show.slug}`)}">
            ${mediaHtml(show, { eager: true, alt: false })}
            <div class="hero__cap"><span class="mono muted">In vetrina · N° ${show.code}</span><span class="display">${show.title}</span></div>
          </a>
        </article>` : ''}
      </div>
    </section>

    ${featured.length > 1 ? html`<section class="sec" data-sec>
      <header class="sec__hd"><span class="sec__n mono">01</span><h2 class="sec__title display">In evidenza</h2>
        <div class="sec__tools">
          <button class="icon-btn" type="button" data-rail-prev aria-label="Indietro">${icon('arrow-left')}</button>
          <button class="icon-btn" type="button" data-rail-next aria-label="Avanti">${icon('arrow-right')}</button>
        </div>
      </header>
      <div class="rail" data-rail>${featured.map((p) => cardHtml(p))}</div>
      <div class="rail-progress"><span data-rail-progress></span></div>
    </section>` : ''}

    ${roots.length ? html`<section class="sec" data-sec>
      <header class="sec__hd"><span class="sec__n mono">02</span><h2 class="sec__title display">Indice</h2><span class="label" style="padding-bottom:8px">${pad(roots.length)} sezioni</span></header>
      <ol class="index">
        ${roots.map((c, i) => {
          const cover = store.coverOf(c.id);
          const kids = store.children(c.id);
          return html`<li><a class="index__row" href="${link(`/catalogo/${c.slug}`)}" data-cat="${c.id}">
            <span class="index__n mono">${pad(i + 1)}</span>
            ${cover && cover.images[0] ? html`<img class="index__thumb" src="${cover.images[0].thumb}" alt="" loading="lazy">` : html`<span class="index__thumb"></span>`}
            <span><span class="index__name display">${c.name}</span>${kids.length ? html`<span class="index__subs">${kids.map((k) => k.name).join(' · ')}</span>` : c.description ? html`<span class="index__subs">${c.description}</span>` : ''}</span>
            <span class="index__count num">${pad(store.branchCount(c.id))} oggetti</span>
            <span class="index__arrow">${icon('arrow-right')}</span>
          </a></li>`;
        })}
      </ol>
    </section>` : ''}

    <section class="sec" data-sec>
      <header class="sec__hd"><span class="sec__n mono">03</span><h2 class="sec__title display">Ultimi arrivi</h2><span></span></header>
      <div class="grid grid--home">${latest.map((p) => cardHtml(p))}</div>
      <div class="sec__more"><a class="btn btn--line" href="${link('/catalogo')}">Tutto il catalogo · ${pad(store.products.length)} ${icon('arrow-right', 'i--sm')}</a></div>
    </section>
  </div>`));

  const cleanups = [];
  // the giant title always fills its column, whatever word is configured
  const title = node.querySelector('[data-title]');
  const fitTitle = () => {
    const box = title.parentElement.clientWidth;
    if (!box) return;
    // measure the glyphs, not the box: the title is a stretched flex item
    title.style.fontSize = '100px';
    const range = document.createRange();
    range.selectNodeContents(title);
    const w = range.getBoundingClientRect().width || 1;
    const size = Math.min(380, Math.max(72, (100 * box) / (w + 4) * 0.96));
    title.style.fontSize = `${size}px`;
  };
  const ro = new ResizeObserver(fitTitle);
  ro.observe(title.parentElement);
  // the first measure can run on the fallback face: measure again once the web fonts are in
  if (document.fonts && document.fonts.status !== 'loaded') document.fonts.ready.then(() => { if (title.isConnected) fitTitle(); });
  cleanups.push(() => ro.disconnect());
  node.querySelector('[data-search]').addEventListener('click', () => openSearch());
  const rail = node.querySelector('[data-rail]');
  if (rail) cleanups.push(bindRail(rail, node));
  cleanups.push(bindFavButtons(node));
  cleanups.push(bindIndexPreview(node));

  // sections rise in as they enter the viewport
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      io.unobserve(e.target);
      const t = e.target;
      animate(t.querySelector('.sec__hd'), [{ opacity: 0, transform: 'translateY(24px)' }, { opacity: 1, transform: 'none' }], { duration: 800 });
      stagger(t.querySelectorAll('.card, .index li'), [{ opacity: 0, transform: 'translateY(36px)' }, { opacity: 1, transform: 'none' }], { delay: 120, step: 60, duration: 900, max: 8 });
    }
  }, { threshold: 0.12 });
  node.querySelectorAll('[data-sec]').forEach((s) => io.observe(s));
  cleanups.push(() => io.disconnect());

  return {
    name: 'home',
    node,
    title: `${s.siteName} — ${s.siteKicker}`,
    list: () => store.products,
    async enter() {
      revealText(node.querySelector('[data-title]'), { step: 70, duration: 1100 });
      stagger(node.querySelectorAll('[data-fade]'), [{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { delay: 250, step: 90, duration: 900 });
      const showEl = node.querySelector('[data-show] .card__media');
      if (showEl) {
        animate(showEl, [{ clipPath: 'inset(100% 0 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { delay: 200, duration: 1100, easing: EASE.out });
        animate(showEl.querySelector('img'), [{ transform: 'scale(1.18)' }, { transform: 'none' }], { delay: 200, duration: 1600, easing: EASE.out, fill: 'none' });
      }
    },
    leave: () => animate(node, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-14px)' }], { duration: 260, easing: EASE.in }),
    destroy: () => cleanups.forEach((fn) => fn && fn()),
  };
}

/** Desktop: a picture of the category follows the cursor over the index rows. */
function bindIndexPreview(root) {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return null;
  const list = root.querySelector('.index');
  if (!list) return null;
  const float = el('<div class="index-float" aria-hidden="true"></div>');
  document.body.appendChild(float);
  let x = 0, y = 0, cx = 0, cy = 0, visible = false, raf = 0, current = null;

  const loop = () => {
    cx += (x - cx) * 0.16;
    cy += (y - cy) * 0.16;
    const tilt = Math.max(-6, Math.min(6, (x - cx) * 0.08));
    float.style.transform = `translate3d(${cx + 28}px, ${cy - float.offsetHeight / 2}px, 0) rotate(${tilt}deg)`;
    raf = requestAnimationFrame(loop);
  };
  const show = (catId) => {
    const p = store.coverOf(catId);
    if (!p || !p.images[0]) return;
    if (current !== catId) {
      current = catId;
      const img = document.createElement('img');
      img.src = p.images[0].thumb;
      img.alt = '';
      float.appendChild(img);
      animate(img, [{ opacity: 0, transform: 'scale(1.1)' }, { opacity: 1, transform: 'none' }], { duration: 500 })
        .then(() => [...float.querySelectorAll('img')].forEach((i) => i !== img && i.remove()));
    }
    if (!visible) {
      visible = true;
      cx = x; cy = y;
      animate(float, [{ opacity: 0 }, { opacity: 1 }], { duration: 300, fill: 'forwards' });
      if (!raf) loop();
    }
  };
  const hide = () => {
    if (!visible) return;
    visible = false;
    animate(float, [{ opacity: 1 }, { opacity: 0 }], { duration: 240, fill: 'forwards' }).then(() => {
      if (!visible) { cancelAnimationFrame(raf); raf = 0; }
    });
  };
  const move = (e) => {
    x = e.clientX; y = e.clientY;
    const row = e.target.closest('[data-cat]');
    if (row) show(Number(row.dataset.cat)); else hide();
  };
  list.addEventListener('pointermove', move);
  list.addEventListener('pointerleave', hide);
  return () => { cancelAnimationFrame(raf); float.remove(); };
}
