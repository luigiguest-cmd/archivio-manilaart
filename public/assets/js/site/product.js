import { html, el, lockScroll, loadImage, nextFrame } from '../shared/dom.js';
import { icon } from '../shared/icons.js';
import { AVAILABILITY, dimensions, num, pad } from '../shared/format.js';
import { animate, morph, stagger, EASE, reduced } from '../shared/motion.js';
import { drag, rubber } from '../shared/gestures.js';
import { toast } from '../shared/toast.js';
import { store } from './store.js';
import { cardHtml, priceHtml, findMedia } from './card.js';
import { openInquiry } from './inquiry.js';
import { openLightbox } from './lightbox.js';
import { link } from './paths.js';

const mobile = () => window.matchMedia('(max-width: 900px)').matches;

/* ------------------------------------------------------------------ */
/* Markup                                                              */
/* ------------------------------------------------------------------ */

function slidesHtml(images, title) {
  if (!images.length) return html`<figure class="pd__slide"><figcaption class="label" style="position:absolute;inset:0;display:grid;place-items:center">Nessuna immagine</figcaption></figure>`;
  return images.map((im, i) => html`<figure class="pd__slide" style="--slide-bg:${im.color}" data-i="${i}">
    <img src="${im.thumb}" data-full="${im.src}" alt="${im.alt || title}" width="${im.w}" height="${im.h}" decoding="async" draggable="false">
  </figure>`);
}

function stageHtml(p, images) {
  const many = images.length > 1;
  return html`<div class="pd__track">${slidesHtml(images, p.title)}</div>
    ${many ? html`<div class="pd__thumbs" role="tablist" aria-label="Immagini">${images.map((im, i) => html`<button type="button" style="background-image:url('${im.thumb}')" data-go="${i}" aria-label="Immagine ${i + 1}" aria-current="${i === 0}"></button>`)}</div>` : ''}
    ${many ? html`<button class="pd__nav pd__nav--prev" type="button" data-step="-1" aria-label="Immagine precedente">${icon('arrow-left')}</button>
      <button class="pd__nav pd__nav--next" type="button" data-step="1" aria-label="Immagine successiva">${icon('arrow-right')}</button>` : ''}
    <div class="pd__bar">
      <span class="pd__counter mono" data-counter>${pad(1)} / ${pad(Math.max(1, images.length))}</span>
      ${many ? html`<div class="pd__ticks">${images.map((_, i) => html`<button type="button" data-go="${i}" aria-label="Immagine ${i + 1}" aria-current="${i === 0}"></button>`)}</div>` : ''}
      ${images.length ? html`<button class="icon-btn icon-btn--sm pd__zoom" type="button" data-zoom aria-label="Ingrandisci">${icon('expand', 'i--sm')}</button>` : ''}
    </div>`;
}

function paragraphs(text) {
  return String(text || '').split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean)
    .map((t) => html`<p>${t.split('\n').map((l, i) => html`${i ? html`<br>` : ''}${l}`)}</p>`);
}

function specsHtml(p) {
  const rows = [];
  const add = (k, v) => v && rows.push(html`<dt>${k}</dt><dd>${v}</dd>`);
  add('Codice', html`<span class="num">${p.code}</span>`);
  add('Dimensioni', dimensions(p.dimensions));
  add('Peso', p.weight != null ? `${num(p.weight)} kg` : '');
  add('Materiali', p.materials.join(', '));
  add('Finitura', p.finish);
  add('Colori', p.colors.length ? html`<span class="swatches">${p.colors.map((c) => html`<span>${c.hex ? html`<i class="swatch" style="--c:${c.hex}"></i>` : ''}${c.name || c.hex}</span>`)}</span>` : '');
  add('Design', p.designer);
  add('Marchio', p.brand);
  add('Origine', p.origin);
  add('Anno', p.year);
  add('Edizione', p.edition);
  add('Disponibilità', html`<span class="avail avail--${p.availability}">${AVAILABILITY[p.availability]}${p.quantity != null && p.quantity > 0 && p.availability !== 'unique' ? html` <span class="muted num">· ${p.quantity} pz</span>` : ''}</span>`);
  return html`<dl class="specs">${rows}</dl>`;
}

function infoHtml(p, ctx) {
  const cats = p.categories.map((id) => store.catById.get(id)).filter(Boolean);
  const fav = store.isFav(p.id);
  const perks = [];
  if (p.giftWrap) perks.push(html`<span>${icon('gift')} Confezione regalo</span>`);
  if (p.personalizable) perks.push(html`<span>${icon('edit')} Personalizzabile</span>`);
  if (p.edition && !perks.length) perks.push(html`<span>${icon('tag')} ${p.edition}</span>`);
  const { prev, next } = ctx;
  return html`<div class="pd__grab" aria-hidden="true"></div>
    <div class="pd__top mono" data-in>
      <span>N° ${p.code}</span>
      <span>${cats.slice(0, 2).map((c, i) => html`${i ? ' · ' : ''}<a href="${link(`/catalogo/${c.slug}`)}">${c.name}</a>`)}</span>
    </div>
    <h1 class="pd__title display" data-in>${p.title}</h1>
    ${p.subtitle ? html`<p class="pd__sub" data-in>${p.subtitle}</p>` : ''}
    <div class="pd__buy" data-in>
      <div class="pd__price num ${p.priceOnRequest || p.price == null || !store.settings.showPrices ? 'pd__price--req' : ''}">${priceHtml(p)}</div>
      <span class="mono avail avail--${p.availability}">${AVAILABILITY[p.availability]}</span>
    </div>
    <div class="pd__actions" data-in>
      <button class="btn btn--ink" type="button" data-inquire>${icon('mail')} Richiedi informazioni</button>
      <button class="icon-btn" type="button" data-fav-toggle aria-pressed="${fav}" aria-label="Preferiti">${icon('heart', fav ? 'i--fill' : '')}</button>
      <button class="icon-btn" type="button" data-share aria-label="Condividi">${icon('share')}</button>
    </div>
    ${perks.length ? html`<div class="pd__perks" data-in>${perks}</div>` : ''}
    <section class="pd__block" data-in data-desc-block>
      <span class="label">Descrizione</span>
      <div class="prose" data-desc><p class="pd-skel" style="width:92%"></p><p class="pd-skel" style="width:78%"></p><p class="pd-skel" style="width:64%"></p></div>
    </section>
    <section class="pd__block" data-in><span class="label">Scheda</span>${specsHtml(p)}</section>
    <section class="pd__block" data-care hidden><span class="label">Cura e manutenzione</span><div class="prose"></div></section>
    ${p.tags.length ? html`<div class="pd__tags">${p.tags.map((t) => html`<a class="chip" href="${link(`/catalogo?q=${encodeURIComponent(t)}`)}">${t}</a>`)}</div>` : ''}
    <section class="pd__block" data-related hidden><span class="label">Potrebbe interessarti</span><div class="rail rail--sm"></div></section>
    <nav class="pd__pager" aria-label="Altri oggetti">
      ${prev ? html`<a href="${link(`/oggetto/${prev.slug}`)}" data-pager><span class="label">← Precedente</span><span class="display">${prev.title}</span></a>` : html`<span></span>`}
      ${next ? html`<a href="${link(`/oggetto/${next.slug}`)}" data-pager><span class="label">Successivo →</span><span class="display">${next.title}</span></a>` : ''}
    </nav>`;
}

/* ------------------------------------------------------------------ */
/* Overlay controller                                                  */
/* ------------------------------------------------------------------ */

export function createProductOverlay({ onRequestClose, getContextList }) {
  let S = null; // current state

  const isOpen = () => !!S;
  const currentId = () => (S ? S.p.id : null);

  function neighbours(p) {
    const list = getContextList();
    const i = list.findIndex((x) => x.id === p.id);
    if (i < 0) return {};
    return { prev: list[i - 1] || null, next: list[i + 1] || null };
  }

  function setInert(v) {
    for (const id of ['view', 'hdr', 'ftr']) {
      const n = document.getElementById(id);
      if (n) n.inert = v;
    }
  }

  /* ---------------- build ---------------- */

  function build(p) {
    const images = p.images;
    const node = el(String(html`<div class="pd" role="dialog" aria-modal="true" aria-label="${p.title}">
      <div class="pd__backdrop"></div>
      <div class="pd__scroll">
        <div class="pd__stage" style="--bg:${images[0] ? images[0].color : 'var(--paper-lo)'}">${stageHtml(p, images)}</div>
        <aside class="pd__info textured textured--soft">${infoHtml(p, neighbours(p))}</aside>
      </div>
      <button class="icon-btn pd__close" type="button" data-close aria-label="Chiudi (Esc)">${icon('close')}</button>
    </div>`));
    return node;
  }

  function refs(node) {
    return {
      node,
      backdrop: node.querySelector('.pd__backdrop'),
      scroll: node.querySelector('.pd__scroll'),
      stage: node.querySelector('.pd__stage'),
      track: node.querySelector('.pd__track'),
      info: node.querySelector('.pd__info'),
      close: node.querySelector('.pd__close'),
    };
  }

  /* ---------------- carousel ---------------- */

  function slideImg(i = S.index) {
    const s = S.track.children[i];
    return s ? s.querySelector('img') : null;
  }

  function updateIndexUi() {
    const n = S.images.length;
    S.node.querySelectorAll('[data-go]').forEach((b) => b.setAttribute('aria-current', String(Number(b.dataset.go) === S.index)));
    const c = S.node.querySelector('[data-counter]');
    if (c) c.textContent = `${pad(S.index + 1)} / ${pad(Math.max(1, n))}`;
    const prev = S.node.querySelector('[data-step="-1"]');
    const next = S.node.querySelector('[data-step="1"]');
    if (prev) prev.disabled = S.index === 0;
    if (next) next.disabled = S.index >= n - 1;
    const im = S.images[S.index];
    if (im) S.stage.style.setProperty('--bg', im.color);
  }

  function goTo(i, { from } = {}) {
    if (!S) return;
    const n = S.images.length;
    i = Math.max(0, Math.min(n - 1, i));
    const w = S.stage.clientWidth;
    const start = from != null ? from : -S.index * w;
    S.index = i;
    const end = -i * w;
    S.track.style.transform = `translate3d(${end}px,0,0)`;
    animate(S.track, [{ transform: `translate3d(${start}px,0,0)` }, { transform: `translate3d(${end}px,0,0)` }], { duration: 620, easing: EASE.out, fill: 'none' });
    updateIndexUi();
    upgrade(i);
    upgrade(i + 1);
  }

  /** Swaps the thumbnail for the full-size image once it has loaded. */
  async function upgrade(i) {
    const img = slideImg(i);
    if (!img || !img.dataset.full || img.dataset.full === img.getAttribute('src')) return;
    const full = img.dataset.full;
    const loaded = await loadImage(full);
    if (loaded && img.isConnected) img.src = full;
  }

  /** cover when the crop would be small, contain otherwise (wide furniture on a tall stage). */
  function applyFits() {
    const im0 = S.images[0];
    if (im0 && im0.w && im0.h) S.stage.style.setProperty('--ar', (im0.w / im0.h).toFixed(4));
    const rw = S.stage.clientWidth, rh = S.stage.clientHeight;
    [...S.track.children].forEach((slide, i) => {
      const im = S.images[i];
      const img = slide.querySelector('img');
      if (!im || !img || !im.w || !im.h || !rw || !rh) return;
      const a = im.w / im.h, b = rw / rh;
      const crop = 1 - Math.min(a, b) / Math.max(a, b);
      const fit = crop <= 0.17 ? 'cover' : 'contain';
      img.style.objectFit = fit;
      img.dataset.fit = fit;
    });
  }

  function layoutTrack() {
    if (!S) return;
    applyFits();
    S.track.style.transform = `translate3d(${-S.index * S.stage.clientWidth}px,0,0)`;
  }

  /* ---------------- detail data ---------------- */

  async function loadDetail(p) {
    const token = S.token;
    try {
      const { product, related } = await store.detail(p.slug);
      if (!S || S.token !== token) return;
      S.detail = product;
      // full gallery
      if (product.images.length !== S.images.length) {
        S.images = product.images;
        const keep = S.index;
        S.track.innerHTML = String(slidesHtml(product.images, product.title));
        const stageExtras = el(`<div>${stageHtml(product, product.images)}</div>`);
        S.stage.querySelectorAll('.pd__thumbs, .pd__nav, .pd__bar').forEach((n) => n.remove());
        [...stageExtras.children].forEach((n) => { if (!n.classList.contains('pd__track')) S.stage.appendChild(n); });
        S.index = keep;
        layoutTrack();
        updateIndexUi();
        upgrade(S.index);
      }
      const desc = S.info.querySelector('[data-desc]');
      const paras = paragraphs(product.description);
      if (paras.length) desc.innerHTML = String(html`${paras}`);
      else S.info.querySelector('[data-desc-block]').remove();
      if (product.care) {
        const care = S.info.querySelector('[data-care]');
        care.querySelector('.prose').innerHTML = String(html`${paragraphs(product.care)}`);
        care.hidden = false;
      }
      if (related.length) {
        const box = S.info.querySelector('[data-related]');
        box.querySelector('.rail').innerHTML = related.map((r) => String(cardHtml(store.byId.get(r.id) || r, { showFav: false }))).join('');
        box.hidden = false;
      }
      if (desc.isConnected) animate(desc, [{ opacity: 0 }, { opacity: 1 }], { duration: 400 });
    } catch (e) {
      if (!S || S.token !== token) return;
      const desc = S.info.querySelector('[data-desc]');
      if (desc) desc.innerHTML = '<p class="muted">Descrizione non disponibile al momento.</p>';
    }
  }

  /* ---------------- interactions ---------------- */

  function bind() {
    const { node, stage } = S;
    const listen = (target, type, fn, opts) => {
      target.addEventListener(type, fn, opts);
      S.cleanups.push(() => target.removeEventListener(type, fn, opts));
    };
    listen(node, 'click', (e) => {
      const t = e.target;
      if (t.closest('[data-close]')) return onRequestClose();
      const go = t.closest('[data-go]');
      if (go) return goTo(Number(go.dataset.go));
      const step = t.closest('[data-step]');
      if (step) return goTo(S.index + Number(step.dataset.step));
      if (t.closest('[data-zoom]')) return zoom();
      if (t.closest('[data-inquire]')) return openInquiry([S.detail || S.p]);
      if (t.closest('[data-share]')) return share();
      const fav = t.closest('[data-fav-toggle]');
      if (fav) {
        const on = store.toggleFav(S.p.id);
        fav.setAttribute('aria-pressed', String(on));
        fav.querySelector('.i').classList.toggle('i--fill', on);
        fav.querySelector('.i').classList.remove('heart-pop');
        void fav.offsetWidth;
        fav.querySelector('.i').classList.add('heart-pop');
        toast(on ? 'Aggiunto ai preferiti' : 'Rimosso dai preferiti');
        return;
      }
      if (t.closest('.pd__slide') && !mobile()) zoom();
    });

    // horizontal swipe between images (+ mouse drag down to dismiss on desktop)
    S.cleanups.push(drag(stage, {
      axis: 'auto',
      filter: (e) => !e.target.closest('button'),
      allow: (dir, e) => dir === 'x' || e.pointerType === 'mouse',
      onStart: (s) => {
        S.dragBase = -S.index * stage.clientWidth;
        if (s.axis === 'y') dismissStart();
      },
      onMove: (s) => {
        if (s.axis === 'x') {
          const n = S.images.length;
          let dx = s.dx;
          if ((S.index === 0 && dx > 0) || (S.index === n - 1 && dx < 0)) dx = rubber(dx, 0.4, stage.clientWidth);
          S.track.style.transform = `translate3d(${S.dragBase + dx}px,0,0)`;
        } else {
          dismissMove(s.dy, s.dx);
        }
      },
      onEnd: (s) => {
        if (s.axis === 'x') {
          const w = stage.clientWidth;
          let i = S.index;
          if (s.dx < -w * 0.18 || s.vx < -0.45) i += 1;
          else if (s.dx > w * 0.18 || s.vx > 0.45) i -= 1;
          goTo(i, { from: S.dragBase + (Math.abs(s.dx) > 0 ? s.dx : 0) });
        } else {
          dismissEnd(s.dy, s.vy);
        }
      },
    }));

    // touch: pull down from the top to dismiss
    const sc = S.scroll;
    let t0 = null;
    const ts = (e) => {
      if (e.touches.length !== 1 || S.closing) { t0 = null; return; }
      if (e.target.closest('.rail')) { t0 = null; return; }
      t0 = { x: e.touches[0].clientX, y: e.touches[0].clientY, top: sc.scrollTop, mode: null, t: performance.now(), samples: [] };
    };
    const tm = (e) => {
      if (!t0) return;
      const x = e.touches[0].clientX, y = e.touches[0].clientY;
      const dx = x - t0.x, dy = y - t0.y;
      if (!t0.mode) {
        if (Math.hypot(dx, dy) < 8) return;
        t0.mode = Math.abs(dy) > Math.abs(dx) && dy > 0 && t0.top <= 0 && sc.scrollTop <= 0 ? 'dismiss' : 'none';
        if (t0.mode === 'dismiss') dismissStart();
      }
      if (t0.mode !== 'dismiss') return;
      e.preventDefault();
      t0.samples.push({ t: performance.now(), y });
      if (t0.samples.length > 6) t0.samples.shift();
      dismissMove(dy, dx);
    };
    const te = () => {
      if (!t0 || t0.mode !== 'dismiss') { t0 = null; return; }
      const sm = t0.samples;
      const vy = sm.length > 1 ? (sm[sm.length - 1].y - sm[0].y) / Math.max(1, sm[sm.length - 1].t - sm[0].t) : 0;
      const dy = (sm.length ? sm[sm.length - 1].y : t0.y) - t0.y;
      t0 = null;
      dismissEnd(dy, vy);
    };
    listen(sc, 'touchstart', ts, { passive: true });
    listen(sc, 'touchmove', tm, { passive: false });
    listen(sc, 'touchend', te);
    listen(sc, 'touchcancel', te);

    // mobile: the info sheet slides over the image; the image recedes a little
    const onScroll = () => {
      if (!S || S.dismissing) return;
      const h = stage.offsetHeight || 1;
      const p = Math.min(1, Math.max(0, sc.scrollTop / h));
      stage.style.transform = p ? `scale(${1 - p * 0.08})` : '';
      stage.style.opacity = p ? String(1 - p * 0.5) : '';
    };
    listen(sc, 'scroll', onScroll, { passive: true });

    const onKey = (e) => {
      if (!S || document.querySelector('.lb, .sheet')) return;
      if (e.key === 'Escape') onRequestClose();
      else if (e.key === 'ArrowRight') goTo(S.index + 1);
      else if (e.key === 'ArrowLeft') goTo(S.index - 1);
    };
    listen(document, 'keydown', onKey);
    listen(window, 'resize', () => layoutTrack());
  }

  /* ---------------- drag to dismiss ---------------- */

  function dismissStart() {
    S.dismissing = true;
    S.stage.style.transition = 'none';
    S.stage.style.transformOrigin = '50% 50%';
    S.stage.style.opacity = '';
  }
  function dismissMove(dy, dx = 0) {
    const d = Math.max(0, dy);
    const up = dy < 0 ? rubber(dy, 0.25, 300) : 0;
    const p = Math.min(1, d / (window.innerHeight * 0.6));
    S.stage.style.transform = `translate3d(${dx * 0.35}px, ${d * 0.9 + up}px, 0) scale(${1 - p * 0.28})`;
    S.backdrop.style.opacity = String(1 - p * 0.85);
    S.stage.style.backgroundColor = `color-mix(in srgb, var(--bg) ${Math.round((1 - p) * 100)}%, transparent)`;
    S.info.style.opacity = String(1 - p * 1.6);
    S.info.style.transform = mobile() ? `translateY(${d * 0.5}px)` : `translateX(${d * 0.25}px)`;
    S.close.style.opacity = String(1 - p * 2);
  }
  function dismissEnd(dy, vy) {
    if (dy > 120 || vy > 0.6) {
      onRequestClose();
      return;
    }
    S.dismissing = false;
    const props = ['transform', 'opacity'];
    for (const n of [S.stage, S.info]) {
      const from = {};
      for (const k of props) from[k] = n.style[k] || (k === 'opacity' ? '1' : 'none');
      n.style.transform = '';
      n.style.opacity = '';
      animate(n, [from, { transform: 'none', opacity: 1 }], { duration: 480, easing: EASE.spring, fill: 'none' });
    }
    S.stage.style.backgroundColor = '';
    animate(S.backdrop, [{ opacity: S.backdrop.style.opacity || 1 }, { opacity: 1 }], { duration: 300, fill: 'none' });
    S.backdrop.style.opacity = '';
    S.close.style.opacity = '';
  }

  /* ---------------- zoom & share ---------------- */

  function zoom() {
    if (!S || !S.images.length) return;
    const img = slideImg();
    openLightbox({
      images: S.images,
      index: S.index,
      from: img,
      onChange: (i) => { if (S && i !== S.index) { S.index = i; layoutTrack(); updateIndexUi(); upgrade(i); } },
      getTarget: (i) => slideImg(i),
    });
  }

  async function share() {
    const p = S.p;
    const url = location.origin + link(`/oggetto/${p.slug}`);
    if (navigator.share) {
      try { await navigator.share({ title: p.title, text: p.subtitle || p.title, url }); } catch { /* dismissed */ }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      toast('Link copiato negli appunti');
    } catch {
      prompt('Copia il link', url);
    }
  }

  /* ---------------- open ---------------- */

  async function open(p, { source } = {}) {
    const node = build(p);
    S = { ...refs(node), p, images: p.images.slice(), index: 0, token: Symbol('pd'), cleanups: [], detail: null };
    const st = S;
    document.body.appendChild(node);
    lockScroll(true);
    setInert(true);
    layoutTrack();
    updateIndexUi();
    bind();
    loadDetail(p);

    const infoItems = node.querySelectorAll('.pd__info [data-in]');
    const m = mobile();
    const infoFrom = m ? { opacity: 0, transform: 'translateY(40px)' } : { opacity: 0, transform: 'translateX(32px)' };

    const media = source && source.isConnected ? (source.classList.contains('card__media') ? source : source.querySelector('.card__media')) : null;
    const firstImg = slideImg(0);
    const im = p.images[0];

    if (media && im && !reduced()) {
      const fromRect = media.getBoundingClientRect();
      const card = media.closest('.card');
      S.stage.classList.add('is-hidden-img');
      S.stage.style.background = 'transparent';
      if (card) card.classList.add('is-hidden-src');
      const toRect = firstImg.parentElement.getBoundingClientRect();
      const mo = morph({
        src: media.dataset.img || im.thumb,
        iw: im.w, ih: im.h, color: im.color,
        from: { rect: fromRect, fit: 'cover' },
        to: { rect: toRect, fit: firstImg.dataset.fit || 'contain' },
        duration: 780,
        keep: true,
        z: 350,
      });
      const bgIn = animate(S.stage, [{ backgroundColor: 'transparent' }, { backgroundColor: im.color }], { delay: 360, duration: 420, fill: 'none' });
      animate(S.backdrop, [{ opacity: 0 }, { opacity: 1 }], { duration: 520, easing: EASE.out });
      animate(S.close, [{ opacity: 0, transform: 'scale(.8)' }, { opacity: 1, transform: 'none' }], { delay: 420, duration: 420, easing: EASE.spring });
      stagger(infoItems, [infoFrom, { opacity: 1, transform: 'none' }], { delay: 240, step: 55, duration: 760 });
      await Promise.all([mo.finished, bgIn, firstImg.decode ? firstImg.decode().catch(() => {}) : null]);
      if (S !== st) { mo.ghost.remove(); if (card) card.classList.remove('is-hidden-src'); return; }
      S.stage.style.background = '';
      S.stage.classList.remove('is-hidden-img');
      await nextFrame();
      mo.ghost.remove();
      if (card) card.classList.remove('is-hidden-src');
    } else {
      animate(S.backdrop, [{ opacity: 0 }, { opacity: 1 }], { duration: 420 });
      animate(S.stage, [{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0% 0)' }], { duration: 820, easing: EASE.out });
      if (firstImg) animate(firstImg, [{ transform: 'scale(1.12)' }, { transform: 'none' }], { duration: 1200, easing: EASE.out });
      animate(S.close, [{ opacity: 0 }, { opacity: 1 }], { delay: 300, duration: 400 });
      await stagger(infoItems, [infoFrom, { opacity: 1, transform: 'none' }], { delay: 200, step: 55, duration: 760 });
    }
    if (S === st) {
      upgrade(0);
      upgrade(1);
      S.close.focus({ preventScroll: true });
    }
  }

  /* ---------------- switch to another product while open ---------------- */

  async function update(p, { source } = {}) {
    if (!S) return open(p, { source });
    if (S.p.id === p.id) return;
    const old = S;
    old.token = Symbol('stale');
    old.cleanups.forEach((fn) => fn());

    // capture a morph source inside the overlay (related card) before replacing content
    let ghostFrom = null;
    const media = source && source.isConnected && source.closest('.pd') ? (source.classList.contains('card__media') ? source : source.querySelector('.card__media')) : null;
    if (media && p.images[0]) ghostFrom = { rect: media.getBoundingClientRect(), src: media.dataset.img || p.images[0].thumb };

    const outInfo = animate(old.info, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: mobile() ? 'translateY(20px)' : 'translateX(-16px)' }], { duration: 260, easing: EASE.in });
    const outStage = animate(old.track, [{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: EASE.in });
    await Promise.all([outInfo, outStage]);

    const node = build(p);
    const fresh = refs(node);
    old.stage.replaceWith(fresh.stage);
    old.info.replaceWith(fresh.info);
    old.node.setAttribute('aria-label', p.title);
    S = { ...refs(old.node), p, images: p.images.slice(), index: 0, token: Symbol('pd'), cleanups: [], detail: null };
    S.scroll.scrollTop = 0;
    S.info.scrollTop = 0;
    layoutTrack();
    updateIndexUi();
    bind();
    loadDetail(p);

    const items = S.info.querySelectorAll('[data-in]');
    const firstImg = slideImg(0);
    const st = S;
    stagger(items, [{ opacity: 0, transform: 'translateY(24px)' }, { opacity: 1, transform: 'none' }], { delay: 80, step: 50, duration: 700 });
    if (ghostFrom && firstImg && !reduced()) {
      const im = p.images[0];
      S.stage.classList.add('is-hidden-img');
      const mo = morph({
        src: ghostFrom.src, iw: im.w, ih: im.h, color: im.color,
        from: { rect: ghostFrom.rect, fit: 'cover' },
        to: { rect: firstImg.parentElement.getBoundingClientRect(), fit: firstImg.dataset.fit || 'contain' },
        duration: 760, keep: true, z: 350,
      });
      animate(S.stage, [{ backgroundColor: 'var(--paper)' }, { backgroundColor: im.color }], { duration: 600, fill: 'none' });
      await mo.finished;
      if (S === st) S.stage.classList.remove('is-hidden-img');
      await nextFrame();
      mo.ghost.remove();
    } else if (firstImg) {
      await animate(S.track, [{ opacity: 0, transform: 'translate3d(6%,0,0)' }, { opacity: 1, transform: 'translate3d(0,0,0)' }], { duration: 700, easing: EASE.out, fill: 'none' });
    }
    if (S === st) { upgrade(0); upgrade(1); }
  }

  /* ---------------- close ---------------- */

  async function close() {
    if (!S || S.closing) return;
    const st = S;
    st.closing = true;
    st.token = Symbol('closed');
    st.cleanups.forEach((fn) => fn());

    const img = slideImg();
    const im = st.images[st.index];
    // bring the destination card into view (the page is hidden behind the overlay)
    let target = findMedia(st.p.id);
    if (target) {
      const r = target.getBoundingClientRect();
      if (r.bottom < 80 || r.top > window.innerHeight - 40) {
        window.scrollTo(0, window.scrollY + r.top - (window.innerHeight - r.height) / 2);
        target = findMedia(st.p.id);
      }
    }
    const m = mobile();
    const anims = [];
    if (target && img && im && !reduced()) {
      const fromRect = img.parentElement.getBoundingClientRect();
      const toRect = target.getBoundingClientRect();
      const card = target.closest('.card');
      const sameImage = st.index === 0;
      if (sameImage && card) card.classList.add('is-hidden-src');
      st.stage.classList.add('is-hidden-img');
      st.stage.style.background = 'transparent';
      const mo = morph({
        src: img.currentSrc || img.src,
        iw: im.w, ih: im.h, color: im.color,
        from: { rect: fromRect, fit: img.dataset.fit || 'contain' },
        to: { rect: toRect, fit: 'cover' },
        duration: 680,
        easing: EASE.out,
        z: 350,
        fade: sameImage ? null : [1, 0],
      });
      anims.push(mo.finished.then(() => card && card.classList.remove('is-hidden-src')));
    } else {
      anims.push(animate(st.stage, [{ opacity: Number(st.stage.style.opacity || 1) }, { opacity: 0 }], { duration: 320 }));
    }
    anims.push(animate(st.backdrop, [{ opacity: Number(st.backdrop.style.opacity || 1) }, { opacity: 0 }], { duration: 480, easing: EASE.out }));
    anims.push(animate(st.info, [{ opacity: Number(st.info.style.opacity || 1), transform: st.info.style.transform || 'none' }, { opacity: 0, transform: m ? 'translateY(60px)' : 'translateX(48px)' }], { duration: 360, easing: EASE.in }));
    anims.push(animate(st.close, [{ opacity: 1 }, { opacity: 0 }], { duration: 200 }));
    S = null;
    setInert(false);
    await Promise.all(anims);
    st.node.remove();
    lockScroll(false);
  }

  return { open, update, close, isOpen, currentId };
}

