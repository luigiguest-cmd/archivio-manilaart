// Admin UI primitives: modal dialogs, drawers, confirm, chips input, helpers.

import { html, el, esc, lockScroll } from '../shared/dom.js';
import { icon } from '../shared/icons.js';
import { animate, settle, EASE, reduced } from '../shared/motion.js';
import { drag } from '../shared/gestures.js';
import { state } from './state.js';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const stack = [];

function trap(root, e) {
  if (e.key !== 'Tab') return;
  const f = Array.from(root.querySelectorAll(FOCUSABLE)).filter((n) => n.offsetParent !== null);
  if (!f.length) return;
  const first = f[0], last = f[f.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

document.addEventListener('keydown', (e) => {
  const top = stack[stack.length - 1];
  if (!top) return;
  if (e.key === 'Escape') { e.preventDefault(); top.dismiss(); }
  else trap(top.el, e);
});

/**
 * Generic layer. kind = 'dialog' (centred card) | 'drawer' (side panel / bottom sheet on phones)
 * Returns { el, bd (body), ft (footer), close(result), result: Promise }
 */
export function layer({ kind = 'dialog', title, body = '', footer = '', wide = false, onDismiss } = {}) {
  const isDrawer = kind === 'drawer';
  const root = el(html`<div class="${isDrawer ? 'drw-root' : 'dlg-root'}" role="presentation">
    <div class="dlg-bd" data-close></div>
    <section class="${isDrawer ? 'drw' : `dlg${wide ? ' dlg--wide' : ''}`}" role="dialog" aria-modal="true" aria-label="${title || ''}">
      <header class="dlg__hd"><h2>${title || ''}</h2><button class="icon-btn icon-btn--bare icon-btn--sm" type="button" data-close aria-label="Chiudi">${icon('close')}</button></header>
      <div class="dlg__bd"></div>
      <footer class="dlg__ft"></footer>
    </section>
  </div>`);
  const panel = root.querySelector('section');
  const bd = root.querySelector('.dlg__bd');
  const ft = root.querySelector('.dlg__ft');
  if (body instanceof Node) bd.append(body); else bd.innerHTML = String(body);
  if (footer instanceof Node) ft.append(footer); else if (footer) ft.innerHTML = String(footer); else ft.remove();
  document.body.append(root);
  lockScroll(true);
  const prevFocus = document.activeElement;
  const mobile = window.matchMedia('(max-width: 640px)').matches;

  let resolve;
  const result = new Promise((r) => { resolve = r; });
  let closed = false;
  const entry = { el: root, dismiss: () => (onDismiss ? onDismiss() : close(null)) };
  stack.push(entry);

  const enterFrom = isDrawer ? (mobile ? 'translateY(100%)' : 'translateX(100%)') : (mobile ? 'translateY(100%)' : 'translateY(18px) scale(.985)');
  animate(root.querySelector('.dlg-bd'), [{ opacity: 0 }, { opacity: 1 }], { duration: 320 });
  // settle: a lingering fill would override the inline transform used while dragging
  animate(panel, [{ transform: enterFrom, opacity: isDrawer || mobile ? 1 : 0 }, { transform: 'none', opacity: 1 }], { duration: isDrawer || mobile ? 560 : 420, easing: EASE.out }).then(settle);

  async function close(value) {
    if (closed) return;
    closed = true;
    stack.splice(stack.indexOf(entry), 1);
    const exitTo = isDrawer ? (mobile ? 'translateY(100%)' : 'translateX(100%)') : (mobile ? 'translateY(100%)' : 'translateY(10px) scale(.99)');
    const cur = getComputedStyle(panel).transform;
    await Promise.all([
      animate(root.querySelector('.dlg-bd'), [{ opacity: 1 }, { opacity: 0 }], { duration: 260 }),
      animate(panel, [{ transform: cur === 'none' ? 'none' : cur, opacity: 1 }, { transform: exitTo, opacity: isDrawer || mobile ? 1 : 0 }], { duration: 300, easing: EASE.in }),
    ]);
    root.remove();
    lockScroll(false);
    if (prevFocus && prevFocus.focus && document.contains(prevFocus)) prevFocus.focus({ preventScroll: true });
    resolve(value);
  }

  root.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) entry.dismiss(); });

  // drag the header down to dismiss on phones
  if (mobile) {
    drag(root.querySelector('.dlg__hd'), {
      axis: 'y',
      onMove: (s) => { panel.style.transform = `translateY(${Math.max(0, s.dy)}px)`; },
      onEnd: (s) => {
        if (s.dy > 110 || s.vy > 0.6) entry.dismiss();
        if (!closed) {
          const from = panel.style.transform || 'none';
          panel.style.transform = '';
          animate(panel, [{ transform: from }, { transform: 'none' }], { duration: 380, easing: EASE.out }).then(settle);
        }
      },
    });
  }

  requestAnimationFrame(() => {
    const auto = bd.querySelector('[autofocus]') || bd.querySelector('input:not([type=checkbox]):not([type=radio]), textarea, select') || panel.querySelector('.dlg__ft .btn--ink');
    (auto || panel.querySelector('[data-close]')).focus({ preventScroll: true });
  });

  return { el: root, panel, bd, ft, close, result };
}

export function confirmDialog({ title = 'Sei sicuro?', message = '', confirm = 'Conferma', cancel = 'Annulla', danger = false } = {}) {
  const footer = el(html`<div style="display:contents">
    <button class="btn btn--ghost" type="button" data-no>${cancel}</button>
    <button class="btn ${danger ? 'btn--ink btn--danger-ink' : 'btn--ink'}" type="button" data-yes>${confirm}</button>
  </div>`);
  const d = layer({ title, body: html`<p class="dlg__msg">${message}</p>`, footer });
  d.ft.querySelector('[data-no]').onclick = () => d.close(false);
  d.ft.querySelector('[data-yes]').onclick = () => d.close(true);
  requestAnimationFrame(() => d.ft.querySelector('[data-yes]').focus());
  return d.result.then((v) => !!v);
}

/** Pick one category from the tree. Resolves to an id or null. */
export function pickCategory({ title = 'Scegli una categoria', confirm = 'Applica', only } = {}) {
  const rows = state.flat().filter(({ cat }) => !only || only.includes(cat.id));
  const body = el(html`<div class="ctree" role="radiogroup">${rows.map(({ cat, depth }) => html`
    <label class="check d${Math.min(depth, 3)} ${cat.visible ? '' : 'is-hidden-cat'}">
      <input type="radio" name="pick" value="${cat.id}"><span class="check__box"></span>
      <span>${cat.name}</span><span class="num">${cat.count}</span>
    </label>`)}</div>`);
  const footer = el(html`<div style="display:contents"><button class="btn btn--ghost" type="button" data-close>Annulla</button><button class="btn btn--ink" type="button" data-ok disabled>${confirm}</button></div>`);
  const d = layer({ title, body, footer });
  const ok = d.ft.querySelector('[data-ok]');
  body.addEventListener('change', () => { ok.disabled = false; });
  body.addEventListener('dblclick', (e) => { const r = e.target.closest('label')?.querySelector('input'); if (r) d.close(+r.value); });
  ok.onclick = () => { const r = body.querySelector('input:checked'); d.close(r ? +r.value : null); };
  return d.result;
}

/**
 * chipsInput(host, { value, suggestions, placeholder, onChange }) → { get(), set(list) }
 * Enter / comma adds, Backspace on empty removes the last chip.
 */
export function chipsInput(host, { value = [], suggestions = [], placeholder = 'Aggiungi…', onChange } = {}) {
  let list = [...value];
  host.innerHTML = '';
  const box = el(html`<div class="chips"><input type="text" placeholder="${placeholder}" enterkeyhint="done" autocomplete="off"></div>`);
  const sugg = el('<div class="chips__sugg"></div>');
  host.append(box, sugg);
  const input = box.querySelector('input');

  const render = () => {
    box.querySelectorAll('.chips__item').forEach((n) => n.remove());
    for (const v of list) {
      input.before(el(html`<span class="chips__item">${v}<button type="button" data-rm="${v}" aria-label="Rimuovi ${v}">${icon('close')}</button></span>`));
    }
    const lower = new Set(list.map((v) => v.toLowerCase()));
    const q = input.value.trim().toLowerCase();
    const pool = suggestions.filter((s) => !lower.has(s.toLowerCase()) && (!q || s.toLowerCase().includes(q))).slice(0, q ? 12 : 8);
    sugg.innerHTML = pool.length ? `<span class="label" style="align-self:center">${q ? 'Suggeriti' : 'Usati di recente'}</span>${pool.map((s) => `<button type="button" data-add="${esc(s)}">${esc(s)}</button>`).join('')}` : '';
  };
  const commit = () => { render(); onChange && onChange(list); };
  const add = (raw) => {
    const parts = String(raw).split(',').map((s) => s.trim()).filter(Boolean);
    let changed = false;
    for (const p of parts) {
      if (!list.some((v) => v.toLowerCase() === p.toLowerCase())) { list.push(p); changed = true; }
    }
    input.value = '';
    if (changed) commit(); else render();
  };

  box.addEventListener('click', (e) => {
    const rm = e.target.closest('[data-rm]');
    if (rm) { list = list.filter((v) => v !== rm.dataset.rm); commit(); input.focus(); return; }
    input.focus();
  });
  sugg.addEventListener('click', (e) => { const b = e.target.closest('[data-add]'); if (b) { add(b.dataset.add); input.focus(); } });
  input.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ',') && input.value.trim()) { e.preventDefault(); add(input.value); }
    else if (e.key === 'Enter') e.preventDefault();
    else if (e.key === 'Backspace' && !input.value && list.length) { list.pop(); commit(); }
  });
  input.addEventListener('input', () => { if (input.value.includes(',')) add(input.value); else render(); });
  input.addEventListener('blur', () => { if (input.value.trim()) add(input.value); });
  render();
  return { get: () => [...list], set: (v) => { list = [...v]; render(); } };
}

/** Busy state on a button while a promise runs. */
export async function busy(btn, fn) {
  if (!btn) return fn();
  const prev = btn.disabled;
  btn.disabled = true;
  btn.setAttribute('aria-busy', 'true');
  try { return await fn(); } finally { btn.disabled = prev; btn.removeAttribute('aria-busy'); }
}

/** Page enter animation */
export function enter(node) {
  if (reduced()) return;
  animate(node, [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 520, easing: EASE.out })
    .then((a) => a && a.cancel());
}

/** Shows a field error under the input with data-field="name". */
export function fieldError(root, field, message) {
  root.querySelectorAll('.field.has-error').forEach((f) => f.classList.remove('has-error'));
  root.querySelectorAll('.field-error').forEach((n) => n.remove());
  if (!field) return null;
  const input = root.querySelector(`[name="${field}"]`);
  const wrap = input && input.closest('.field');
  if (!wrap) return null;
  wrap.classList.add('has-error');
  wrap.append(el(html`<span class="field-error">${message}</span>`));
  input.focus({ preventScroll: true });
  wrap.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'center' });
  return wrap;
}

/**
 * Small action menu anchored to a button. items: [{ label, icon, run, danger }] or 'sep'.
 */
let openMenu = null;
export function popMenu(anchor, items) {
  if (openMenu) { const same = openMenu.anchor === anchor; openMenu.close(); if (same) return; }
  const menu = el(html`<div class="pmenu" role="menu">${items.filter(Boolean).map((it, i) => (it === 'sep'
    ? html`<span class="pmenu__sep"></span>`
    : html`<button type="button" role="menuitem" data-i="${i}" class="${it.danger ? 'is-danger' : ''}">${it.icon ? icon(it.icon, 'i--sm') : ''}<span>${it.label}</span></button>`))}</div>`);
  const list = items.filter(Boolean);
  document.body.append(menu);
  const r = anchor.getBoundingClientRect();
  const mw = menu.offsetWidth, mh = menu.offsetHeight;
  let left = Math.min(window.innerWidth - mw - 10, Math.max(10, r.right - mw));
  let top = r.bottom + 6;
  if (top + mh > window.innerHeight - 10) top = Math.max(10, r.top - mh - 6);
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
  anchor.setAttribute('aria-expanded', 'true');
  animate(menu, [{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 220 });
  const close = () => {
    if (!openMenu || openMenu.menu !== menu) return;
    openMenu = null;
    anchor.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', outside, true);
    document.removeEventListener('keydown', keys, true);
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('resize', close);
    animate(menu, [{ opacity: 1 }, { opacity: 0 }], { duration: 140 }).then(() => menu.remove());
  };
  const outside = (e) => { if (!menu.contains(e.target) && !anchor.contains(e.target)) close(); };
  const keys = (e) => {
    const btns = Array.from(menu.querySelectorAll('button'));
    const i = btns.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); anchor.focus(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); btns[(i + 1) % btns.length].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); btns[(i - 1 + btns.length) % btns.length].focus(); }
  };
  menu.addEventListener('click', (e) => {
    const b = e.target.closest('[data-i]');
    if (!b) return;
    close();
    const it = items.filter(Boolean)[+b.dataset.i];
    it && it.run && it.run();
  });
  document.addEventListener('pointerdown', outside, true);
  document.addEventListener('keydown', keys, true);
  // close once the page has really moved (a scroll still settling when the menu opens must not close it)
  const y0 = window.scrollY;
  const onScroll = () => { if (Math.abs(window.scrollY - y0) > 48) close(); };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', close);
  openMenu = { menu, anchor, close };
  requestAnimationFrame(() => menu.querySelector('button')?.focus({ preventScroll: true }));
  return close;
}
