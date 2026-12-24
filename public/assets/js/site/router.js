// History-API router with link interception and per-entry scroll memory.
// Routes work on site paths ('/oggetto/x'); paths.js maps them to and from the browser address.

import { link, sitePath } from './paths.js';

const ROUTES = [
  { name: 'home', re: /^\/$/ },
  { name: 'catalog', re: /^\/catalogo(?:\/([\w-]+))?\/?$/, keys: ['slug'] },
  { name: 'favorites', re: /^\/preferiti\/?$/ },
  { name: 'product', re: /^\/oggetto\/([\w-]+)\/?$/, keys: ['slug'] },
];

/** Route for a site path such as '/catalogo/vasi?q=vetro'. */
export function match(url) {
  const u = new URL(url, location.origin);
  const path = u.pathname.length > 1 ? u.pathname.replace(/\/+$/, '') : u.pathname;
  for (const r of ROUTES) {
    const m = path.match(r.re);
    if (m) {
      const params = {};
      (r.keys || []).forEach((k, i) => { params[k] = m[i + 1] ? decodeURIComponent(m[i + 1]) : null; });
      return { name: r.name, params, query: u.searchParams, path, url: path + u.search };
    }
  }
  return { name: 'notfound', params: {}, query: u.searchParams, path, url: path + u.search };
}

/** Site path + query of the page the browser is showing. */
const here = () => (sitePath(location.pathname) ?? location.pathname) + location.search;

/** Route of the page the browser is showing. */
export const current = () => match(here());

let seq = 0;
const newKey = () => `${Date.now().toString(36)}-${++seq}`;

export function createRouter(handler, { stateFor } = {}) {
  history.scrollRestoration = 'manual';
  const scrolls = new Map();
  let key = (history.state && history.state.key) || newKey();
  if (!history.state || !history.state.key) history.replaceState({ ...(history.state || {}), key }, '');

  const saveScroll = () => scrolls.set(key, window.scrollY);

  async function go(url, { replace = false, state = {}, ...ctx } = {}) {
    const route = match(url);
    if (route.url === here() && !replace && !ctx.force) return;
    saveScroll();
    state = { ...(stateFor ? stateFor(route, { replace }) : {}), ...state };
    if (replace) {
      history.replaceState({ ...state, key }, '', link(url));
    } else {
      key = newKey();
      history.pushState({ ...state, key }, '', link(url));
    }
    await handler(route, { ...ctx, nav: replace ? 'replace' : 'push' });
  }

  window.addEventListener('popstate', (e) => {
    saveScroll();
    key = (e.state && e.state.key) || newKey();
    handler(current(), { nav: 'pop', scroll: scrolls.get(key), state: e.state || {} });
  });

  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest('a[href]');
    if (!a || a.target === '_blank' || a.hasAttribute('download') || a.dataset.native != null) return;
    const u = new URL(a.href, location.href);
    if (u.origin !== location.origin) return;
    // same page, different #anchor: let the browser jump to it
    if (u.hash && u.pathname === location.pathname && u.search === location.search) return;
    const path = sitePath(u.pathname);
    if (path == null || /^\/(admin|uploads|api)(\/|$)/.test(path)) return;
    e.preventDefault();
    const source = a.querySelector('.card__media') || a.closest('[data-morph]') || null;
    go(path + u.search + u.hash, { source, trigger: a });
  });

  return {
    go,
    replaceQuery(params) {
      const u = new URL(location.href);
      for (const [k, v] of Object.entries(params)) {
        if (v == null || v === '' || (Array.isArray(v) && !v.length)) u.searchParams.delete(k);
        else u.searchParams.set(k, Array.isArray(v) ? v.join(',') : v);
      }
      history.replaceState(history.state, '', u.pathname + u.search);
    },
    get key() { return key; },
    scrollFor: (k) => scrolls.get(k),
  };
}
