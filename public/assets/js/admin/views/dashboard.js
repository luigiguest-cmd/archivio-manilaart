import { html, el } from '../../shared/dom.js';
import { icon } from '../../shared/icons.js';
import { AVAILABILITY, STATUS, pad, relativeDate } from '../../shared/format.js';
import { animate, stagger } from '../../shared/motion.js';
import { api } from '../api.js';
import { state } from '../state.js';

export async function dashboardView() {
  const s = await api.get('/stats');
  const total = s.products.published + s.products.draft + s.products.archived;
  state.productCount = total;
  state.emit('count');
  const name = state.user.username;
  const hour = new Date().getHours();
  const greet = hour < 13 ? 'Buongiorno' : hour < 18 ? 'Buon pomeriggio' : 'Buonasera';
  const avTotal = Object.values(s.availability).reduce((a, b) => a + b, 0) || 1;

  const node = el(html`<div class="page">
    <header class="page__hd">
      <div>
        <div class="page__kicker label"><span>${greet}, ${name}</span><span>/</span><span>${new Date().toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })}</span></div>
        <h1 class="page__title display">Panoramica</h1>
      </div>
      <div class="page__actions">
        <a class="btn" href="/" target="_blank" rel="noopener" data-native>${icon('external', 'i--sm')}Vedi il sito</a>
        <a class="btn btn--ink" href="/admin/oggetti/nuovo" data-hide-m>${icon('plus', 'i--sm')}Nuovo oggetto</a>
      </div>
    </header>

    <section class="stats">
      <a class="stat" href="/admin/oggetti?stato=published"><span class="stat__v">${pad(s.products.published)}</span><span class="stat__l label"><span>Pubblicati</span>${icon('eye', 'i--sm')}</span></a>
      <a class="stat" href="/admin/oggetti?stato=draft"><span class="stat__v">${pad(s.products.draft)}</span><span class="stat__l label"><span>Bozze</span>${icon('edit', 'i--sm')}</span></a>
      <a class="stat" href="/admin/oggetti?stato=archived"><span class="stat__v">${pad(s.products.archived)}</span><span class="stat__l label"><span>Archiviati</span>${icon('box', 'i--sm')}</span></a>
      <a class="stat" href="/admin/categorie"><span class="stat__v">${pad(s.categories)}</span><span class="stat__l label"><span>Categorie</span>${icon('folder', 'i--sm')}</span></a>
      <div class="stat"><span class="stat__v">${pad(s.images)}</span><span class="stat__l label"><span>Immagini</span>${icon('image', 'i--sm')}</span></div>
    </section>

    <div class="dash">
      <section class="panel textured textured--soft">
        <header class="panel__hd"><h2><span class="panel__n mono">01</span>Modificati di recente</h2><a class="label link-u" href="/admin/oggetti">Tutti</a></header>
        ${s.recent.length ? html`<div class="recent">${s.recent.map((p) => html`<a href="/admin/oggetti/${p.id}">
          ${p.images[0] ? html`<span class="thumb"><img src="${p.images[0].thumb}" alt="" loading="lazy"></span>` : html`<span class="thumb thumb--empty">${icon('image')}</span>`}
          <span style="min-width:0"><span class="recent__t">${p.title}</span><br><span class="label">N° ${p.code} · ${relativeDate(p.updatedAt)}</span></span>
          <span class="status status--${p.status}">${STATUS[p.status]}</span>
        </a>`)}</div>` : html`<div class="empty-state"><h3>Ancora nessun oggetto</h3><a class="btn btn--ink" href="/admin/oggetti/nuovo">${icon('plus', 'i--sm')}Inserisci il primo</a></div>`}
      </section>

      <div class="stack">
        <section class="panel">
          <header class="panel__hd"><h2><span class="panel__n mono">02</span>Da sistemare</h2></header>
          <div class="alerts">
            ${s.withoutImages ? html`<div class="alert-row">${icon('alert', 'i--sm')}<span>${s.withoutImages} ${s.withoutImages === 1 ? 'oggetto senza immagini' : 'oggetti senza immagini'}</span><a href="/admin/oggetti?problemi=immagini">Vedi</a></div>` : ''}
            ${s.withoutCategory ? html`<div class="alert-row">${icon('alert', 'i--sm')}<span>${s.withoutCategory} ${s.withoutCategory === 1 ? 'oggetto senza categoria' : 'oggetti senza categoria'}</span><a href="/admin/oggetti?problemi=categoria">Vedi</a></div>` : ''}
            ${s.products.draft ? html`<div class="alert-row">${icon('edit', 'i--sm')}<span>${s.products.draft} ${s.products.draft === 1 ? 'bozza da pubblicare' : 'bozze da pubblicare'}</span><a href="/admin/oggetti?stato=draft">Vedi</a></div>` : ''}
            ${!s.withoutImages && !s.withoutCategory && !s.products.draft ? html`<div class="alert-row alert-row--ok">${icon('check', 'i--sm')}<span>Tutto in ordine.</span></div>` : ''}
          </div>
        </section>
        <section class="panel">
          <header class="panel__hd"><h2><span class="panel__n mono">03</span>Disponibilità</h2><span class="label">Solo pubblicati</span></header>
          <div class="bars">${Object.entries(AVAILABILITY).map(([k, label]) => html`<div class="bar">
            <span class="avail avail--${k}">${label}</span>
            <span class="bar__track"><span class="bar__fill" style="width:${(s.availability[k] || 0) / avTotal * 100}%"></span></span>
            <span class="num">${pad(s.availability[k] || 0)}</span>
          </div>`)}</div>
        </section>
      </div>
    </div>
  </div>`);

  return {
    el: node,
    title: 'Panoramica',
    mounted() {
      stagger(node.querySelectorAll('.stat'), [{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'none' }], { step: 50, duration: 700 });
      node.querySelectorAll('.bar__fill').forEach((b, i) => animate(b, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: 900, delay: 200 + i * 60 }));
    },
  };
}
