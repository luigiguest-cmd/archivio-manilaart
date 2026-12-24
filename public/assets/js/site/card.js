import { html, raw } from '../shared/dom.js';
import { icon } from '../shared/icons.js';
import { price, AVAILABILITY } from '../shared/format.js';
import { store } from './store.js';
import { link } from './paths.js';

export function priceLabel(p, { short = false } = {}) {
  const s = store.settings;
  if (!s.showPrices || p.priceOnRequest || p.price == null) return short ? 'Su richiesta' : 'Prezzo su richiesta';
  return price(p.price, s.currency);
}

export function priceHtml(p) {
  const s = store.settings;
  if (!s.showPrices || p.priceOnRequest || p.price == null) return html`<span class="muted">Su richiesta</span>`;
  return html`${p.comparePrice && p.comparePrice > p.price ? html`<s>${price(p.comparePrice, s.currency)}</s>` : ''}${price(p.price, s.currency)}`;
}

export function mediaHtml(p, { alt = true, eager = false } = {}) {
  const a = p.images[0];
  const b = alt && p.images[1];
  if (!a) return html`<div class="card__media" style="--bg: var(--paper-lo)"><span class="card__flags"><span class="flag">Senza immagine</span></span></div>`;
  return html`<div class="card__media" style="--bg:${a.color}" data-img="${a.thumb}" data-w="${a.w}" data-h="${a.h}">
    <img class="card__img" src="${a.thumb}" alt="${a.alt || p.title}" width="${a.w || 800}" height="${a.h || 1000}" ${raw(eager ? 'fetchpriority="high"' : 'loading="lazy"')} decoding="async">
    ${b ? html`<img class="card__img card__img--alt" src="${b.thumb}" alt="" loading="lazy" decoding="async" aria-hidden="true">` : ''}
  </div>`;
}

function flags(p) {
  const out = [];
  if (p.isNew) out.push(html`<span class="flag flag--ink">Novità</span>`);
  if (p.comparePrice && p.price != null && p.comparePrice > p.price) out.push(html`<span class="flag">Offerta</span>`);
  if (p.availability === 'unique') out.push(html`<span class="flag">Pezzo unico</span>`);
  return out.length ? html`<span class="card__flags">${out}</span>` : '';
}

export function cardHtml(p, { eager = false, showFav = true } = {}) {
  const fav = store.isFav(p.id);
  const sub = p.materials.length ? p.materials.join(', ') : p.subtitle;
  return html`<article class="card ${p.availability === 'sold' ? 'is-sold' : ''}" data-key="${p.id}" data-id="${p.id}">
    <a class="card__link" href="${link(`/oggetto/${p.slug}`)}" aria-label="${p.title}">
      ${mediaHtml(p, { eager })}
      ${flags(p)}
      <div class="card__meta">
        <div class="card__row mono"><span>N° ${p.code}</span><span class="avail avail--${p.availability}">${AVAILABILITY[p.availability] || ''}</span></div>
        <h3 class="card__title display">${p.title}</h3>
        <div class="card__row"><span class="card__sub">${sub}</span><span class="card__price num">${priceHtml(p)}</span></div>
      </div>
    </a>
    ${showFav ? html`<button class="card__fav" type="button" data-fav="${p.id}" aria-pressed="${fav}" aria-label="${fav ? 'Rimuovi dai preferiti' : 'Aggiungi ai preferiti'}">${icon('heart')}</button>` : ''}
  </article>`;
}

/** Finds the visible card media for a product id inside root (used for return morphs). */
export function findMedia(id, root = document) {
  const cards = root.querySelectorAll(`.card[data-id="${id}"] .card__media, [data-morph-id="${id}"]`);
  let best = null;
  let bestScore = -Infinity;
  const vh = window.innerHeight;
  for (const m of cards) {
    if (m.closest('.pd, .srch, .menu')) continue;
    const r = m.getBoundingClientRect();
    if (!r.width) continue;
    const visible = Math.min(r.bottom, vh) - Math.max(r.top, 0);
    const score = visible > 0 ? visible : -Math.abs(r.top);
    if (score > bestScore) { best = m; bestScore = score; }
  }
  return best;
}
