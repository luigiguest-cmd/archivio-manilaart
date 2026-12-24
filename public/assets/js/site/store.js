// Catalogue state: settings, category tree, products, favourites.

import { api } from './paths.js';

const FAV_KEY = 'archivio:preferiti';
const DENSITY_KEY = 'archivio:densita';

async function getJSON(url) {
  const r = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!r.ok) {
    const err = new Error((await r.json().catch(() => ({}))).error || r.statusText);
    err.status = r.status;
    throw err;
  }
  return r.json();
}

export const store = {
  settings: {},
  categories: [],
  products: [],
  bySlug: new Map(),
  byId: new Map(),
  catById: new Map(),
  catBySlug: new Map(),
  details: new Map(),
  favorites: new Set(),
  listeners: new Set(),

  async load() {
    const [site, list] = await Promise.all([getJSON(api('/site')), getJSON(api('/products'))]);
    this.settings = site.settings;
    this.categories = site.categories;
    this.products = list.products;
    this.index();
    try { this.favorites = new Set(JSON.parse(localStorage.getItem(FAV_KEY) || '[]')); } catch { this.favorites = new Set(); }
    // forget favourites that no longer exist
    for (const id of this.favorites) if (!this.byId.has(id)) this.favorites.delete(id);
  },

  index() {
    this.bySlug = new Map(this.products.map((p) => [p.slug, p]));
    this.byId = new Map(this.products.map((p) => [p.id, p]));
    this.catById = new Map(this.categories.map((c) => [c.id, c]));
    this.catBySlug = new Map(this.categories.map((c) => [c.slug, c]));
  },

  /* ---------------- categories ---------------- */

  roots() {
    return this.categories.filter((c) => !c.parentId || !this.catById.has(c.parentId));
  },
  children(id) {
    return this.categories.filter((c) => c.parentId === id);
  },
  /** id + all descendant ids */
  branch(id) {
    const out = [id];
    for (const c of this.children(id)) out.push(...this.branch(c.id));
    return out;
  },
  ancestors(id) {
    const out = [];
    let c = this.catById.get(id);
    while (c && c.parentId && this.catById.has(c.parentId)) {
      c = this.catById.get(c.parentId);
      out.unshift(c);
    }
    return out;
  },
  /** Count of published products in the category or any sub-category. */
  branchCount(id) {
    const ids = new Set(this.branch(id));
    return this.products.filter((p) => p.categories.some((c) => ids.has(c))).length;
  },
  coverOf(categoryId) {
    const list = this.inCategory(categoryId);
    return list.find((p) => p.images.length) || null;
  },

  /* ---------------- products ---------------- */

  /** Products in a category branch, in the curated order of that category. */
  inCategory(categoryId) {
    if (!categoryId) return this.products.slice();
    const ids = new Set(this.branch(categoryId));
    const list = this.products.filter((p) => p.categories.some((c) => ids.has(c)));
    const own = (p) => (p.catOrder && p.catOrder[categoryId] != null ? p.catOrder[categoryId] : null);
    return list
      .map((p, i) => ({ p, i }))
      .sort((a, b) => {
        const oa = own(a.p), ob = own(b.p);
        if (oa != null && ob != null) return oa - ob;
        if (oa != null) return -1;
        if (ob != null) return 1;
        return a.i - b.i;
      })
      .map((x) => x.p);
  },

  featured() {
    const f = this.products.filter((p) => p.featured);
    return f.length ? f : this.products.slice(0, 6);
  },

  latest(n = 8) {
    return this.products
      .slice()
      .sort((a, b) => String(b.publishedAt || b.createdAt).localeCompare(String(a.publishedAt || a.createdAt)))
      .slice(0, n);
  },

  search(q) {
    const terms = q.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').split(/\s+/).filter(Boolean);
    if (!terms.length) return [];
    const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
    const scored = [];
    for (const p of this.products) {
      const title = norm(p.title);
      const hay = norm([p.title, p.subtitle, p.code, p.materials.join(' '), p.tags.join(' '), p.designer, p.brand, p.finish,
        p.colors.map((c) => c.name).join(' '), p.categories.map((c) => (this.catById.get(c) || {}).name).join(' ')].join(' '));
      let score = 0;
      let ok = true;
      for (const t of terms) {
        if (!hay.includes(t)) { ok = false; break; }
        score += title.startsWith(t) ? 6 : title.includes(t) ? 3 : 1;
      }
      if (ok) scored.push({ p, score });
    }
    return scored.sort((a, b) => b.score - a.score).map((s) => s.p);
  },

  async detail(slug) {
    if (this.details.has(slug)) return this.details.get(slug);
    const promise = getJSON(api(`/products/${encodeURIComponent(slug)}`)).catch((e) => {
      this.details.delete(slug);
      throw e;
    });
    this.details.set(slug, promise);
    return promise;
  },

  /* ---------------- favourites ---------------- */

  isFav(id) { return this.favorites.has(id); },
  toggleFav(id) {
    if (this.favorites.has(id)) this.favorites.delete(id);
    else this.favorites.add(id);
    localStorage.setItem(FAV_KEY, JSON.stringify([...this.favorites]));
    this.emit('favorites', id);
    return this.favorites.has(id);
  },
  clearFavs() {
    this.favorites.clear();
    localStorage.setItem(FAV_KEY, '[]');
    this.emit('favorites', null);
  },
  favProducts() {
    return [...this.favorites].map((id) => this.byId.get(id)).filter(Boolean);
  },

  get density() {
    const v = Number(localStorage.getItem(DENSITY_KEY));
    return v >= 1 && v <= 5 ? v : null;
  },
  set density(v) { localStorage.setItem(DENSITY_KEY, String(v)); },

  /* ---------------- events ---------------- */

  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); },
  emit(type, data) { for (const fn of this.listeners) fn(type, data); },
};
