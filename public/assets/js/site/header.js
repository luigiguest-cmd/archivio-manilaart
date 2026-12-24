import { html, el, lockScroll } from '../shared/dom.js';
import { icon } from '../shared/icons.js';
import { pad } from '../shared/format.js';
import { animate, stagger, EASE } from '../shared/motion.js';
import { store } from './store.js';
import { link } from './paths.js';

export function renderHeader(root, { onSearch }) {
  const s = store.settings;
  root.innerHTML = String(html`<div class="hdr__in">
    <a class="brand" href="${link('/')}" aria-label="${s.siteName} — home">
      <span class="brand__name display">${s.siteName}</span>
      <span class="brand__kicker mono">${s.siteKicker}</span>
    </a>
    <nav class="nav" aria-label="Principale">
      <a class="nav__a" href="${link('/catalogo')}" data-nav="catalog">Catalogo</a>
      <button class="nav__a" type="button" data-menu aria-expanded="false" aria-controls="menu">Categorie ${icon('chevron-down')}</button>
      <a class="nav__a" href="${link('/preferiti')}" data-nav="favorites">Preferiti <span class="nav__count num" data-fav-count></span></a>
    </nav>
    <div class="hdr__tools">
      <button class="icon-btn icon-btn--bare" type="button" data-search aria-label="Cerca (tasto /)">${icon('search')}</button>
      <a class="icon-btn icon-btn--bare hdr__fav" href="${link('/preferiti')}" aria-label="Preferiti">${icon('heart')}<span class="badge" data-fav-badge></span></a>
      <button class="icon-btn icon-btn--bare hdr__menu" type="button" data-menu aria-expanded="false" aria-controls="menu" aria-label="Menu">${icon('menu')}</button>
    </div>
  </div>`);

  const menu = createMenu(root);
  root.querySelectorAll('[data-menu]').forEach((b) => b.addEventListener('click', () => menu.toggle()));
  root.querySelector('[data-search]').addEventListener('click', () => { menu.close(); onSearch(); });

  /* favourites counter */
  const updateFavs = (bump) => {
    const n = store.favorites.size;
    root.querySelectorAll('[data-fav-count]').forEach((e) => { e.textContent = n ? pad(n) : ''; });
    const b = root.querySelector('[data-fav-badge]');
    b.textContent = n;
    b.classList.toggle('is-on', n > 0);
    if (bump && n) animate(b, [{ transform: 'scale(1)' }, { transform: 'scale(1.5)' }, { transform: 'scale(1)' }], { duration: 480, easing: EASE.spring, fill: 'none' });
  };
  updateFavs(false);
  store.on((type) => type === 'favorites' && updateFavs(true));

  /* hide on scroll down, show on scroll up */
  let lastY = window.scrollY;
  let ticking = false;
  window.addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      const y = window.scrollY;
      const hide = y > 240 && y > lastY + 4 && !menu.isOpen && !document.documentElement.classList.contains('is-locked');
      if (hide) root.classList.add('is-hidden');
      else if (y < lastY - 4 || y < 240) root.classList.remove('is-hidden');
      lastY = y;
      ticking = false;
    });
  }, { passive: true });

  return {
    menu,
    setCurrent(name) {
      root.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('is-current', a.dataset.nav === name));
      root.classList.remove('is-hidden');
    },
  };
}

/* ------------------------------------------------------------------ */
/* Category menu                                                       */
/* ------------------------------------------------------------------ */

function createMenu(header) {
  let node = null;
  let open = false;
  let busy = false;

  function build() {
    const s = store.settings;
    const roots = store.roots();
    const first = store.featured()[0];
    const contacts = [
      s.contactEmail && html`<a href="mailto:${s.contactEmail}" data-native>${s.contactEmail} ${icon('mail')}</a>`,
      s.contactPhone && html`<a href="tel:${s.contactPhone.replace(/\s+/g, '')}" data-native>${s.contactPhone} ${icon('phone')}</a>`,
    ].filter(Boolean);
    return el(String(html`<div class="menu textured textured--soft" id="menu" role="dialog" aria-label="Categorie">
      <div class="menu__in">
        <div>
          <div class="menu__cols">
            ${roots.map((r) => html`<div class="menu__col">
              <a class="menu__root" href="${link(`/catalogo/${r.slug}`)}" data-cat="${r.id}"><span class="display">${r.name}</span><span class="num">${pad(store.branchCount(r.id))}</span></a>
              <ul class="menu__list">
                ${store.children(r.id).map((c) => html`<li><a href="${link(`/catalogo/${c.slug}`)}" data-cat="${c.id}"><span>${c.name}</span><span class="num">${pad(store.branchCount(c.id))}</span></a></li>`)}
              </ul>
            </div>`)}
          </div>
          <div class="menu__all">
            <a class="btn btn--line btn--sm" href="${link('/catalogo')}">Tutto il catalogo <span class="num">${pad(store.products.length)}</span> ${icon('arrow-right', 'i--sm')}</a>
            <span class="label">Esc per chiudere</span>
          </div>
          <div class="menu__extra">
            <a href="${link('/preferiti')}">Preferiti ${icon('heart')}</a>
            <a href="#" data-menu-search>Cerca ${icon('search')}</a>
            ${contacts}
          </div>
        </div>
        <figure class="menu__preview">
          ${first && first.images[0] ? html`<img src="${first.images[0].thumb}" alt="">` : ''}
          <figcaption class="mono"><span data-prev-name>${first ? first.title : ''}</span><span data-prev-count></span></figcaption>
        </figure>
      </div>
    </div>`));
  }

  function setPreview(catId) {
    const p = store.coverOf(catId);
    const fig = node && node.querySelector('.menu__preview');
    if (!p || !fig || !p.images[0]) return;
    const cat = store.catById.get(catId);
    const cur = fig.querySelector('img:last-of-type');
    if (cur && cur.getAttribute('src') === p.images[0].thumb) return;
    const img = document.createElement('img');
    img.src = p.images[0].thumb;
    img.alt = '';
    fig.insertBefore(img, fig.querySelector('figcaption'));
    animate(img, [{ opacity: 0, transform: 'scale(1.06)' }, { opacity: 1, transform: 'none' }], { duration: 600, easing: EASE.out })
      .then(() => { fig.querySelectorAll('img').forEach((i) => i !== img && i.remove()); });
    fig.querySelector('[data-prev-name]').textContent = cat ? cat.name : '';
    fig.querySelector('[data-prev-count]').textContent = cat ? `${pad(store.branchCount(catId))} oggetti` : '';
  }

  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const onDoc = (e) => { if (open && !e.target.closest('.menu, [data-menu]')) close(); };

  async function show() {
    if (open || busy) return;
    busy = true;
    open = true;
    node = build();
    document.body.appendChild(node);
    header.querySelectorAll('[data-menu]').forEach((b) => b.setAttribute('aria-expanded', 'true'));
    header.classList.remove('is-hidden');
    node.addEventListener('pointerover', (e) => {
      const a = e.target.closest('[data-cat]');
      if (a) setPreview(Number(a.dataset.cat));
    });
    node.addEventListener('click', (e) => {
      if (e.target.closest('[data-menu-search]')) {
        e.preventDefault();
        close();
        header.querySelector('[data-search]').click();
        return;
      }
      if (e.target.closest('a[href]')) close();
    });
    if (window.matchMedia('(max-width: 860px)').matches) { lockScroll(true); node.dataset.locked = '1'; }
    document.addEventListener('keydown', onKey);
    setTimeout(() => document.addEventListener('pointerdown', onDoc), 0);
    const anims = [
      animate(node, [{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 620, easing: EASE.out }),
      stagger(node.querySelectorAll('.menu__col, .menu__extra > a, .menu__all'), [
        { opacity: 0, transform: 'translateY(18px)' },
        { opacity: 1, transform: 'none' },
      ], { delay: 120, step: 45, duration: 620 }),
    ];
    const fig = node.querySelector('.menu__preview');
    if (fig) anims.push(animate(fig, [{ clipPath: 'inset(100% 0 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { delay: 160, duration: 820, easing: EASE.out }));
    await Promise.all(anims);
    busy = false;
  }

  async function close() {
    if (!open || !node) return;
    open = false;
    const n = node;
    node = null;
    header.querySelectorAll('[data-menu]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('pointerdown', onDoc);
    await animate(n, [{ clipPath: 'inset(0 0 0 0)', opacity: 1 }, { clipPath: 'inset(0 0 100% 0)', opacity: 1 }], { duration: 380, easing: EASE.inOut });
    if (n.dataset.locked) lockScroll(false);
    n.remove();
    busy = false;
  }

  return {
    toggle: () => (open ? close() : show()),
    close,
    get isOpen() { return open; },
  };
}

