// Shared admin state: session user, categories (tree helpers), settings.

import { api } from './api.js';

const listeners = new Set();

export const state = {
  user: null,
  categories: [],
  settings: null,
  productCount: null,

  on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  emit(what) { listeners.forEach((fn) => fn(what)); },

  async loadCategories() {
    const { categories } = await api.get('/categories');
    this.categories = categories;
    this.emit('categories');
    return categories;
  },
  async loadSettings() {
    const { settings } = await api.get('/settings');
    this.settings = settings;
    return settings;
  },

  cat(id) { return this.categories.find((c) => c.id === +id) || null; },
  children(parentId) {
    return this.categories
      .filter((c) => (c.parentId || null) === (parentId || null))
      .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name, 'it'));
  },
  /** depth-first flattened tree: [{ cat, depth }] */
  flat(parentId = null, depth = 0, out = []) {
    for (const c of this.children(parentId)) {
      out.push({ cat: c, depth });
      this.flat(c.id, depth + 1, out);
    }
    return out;
  },
  path(id) {
    const out = [];
    let c = this.cat(id);
    const seen = new Set();
    while (c && !seen.has(c.id)) { seen.add(c.id); out.unshift(c); c = c.parentId ? this.cat(c.parentId) : null; }
    return out;
  },
  pathLabel(id) { return this.path(id).map((c) => c.name).join(' › '); },
  descendants(id) {
    const out = [];
    for (const c of this.children(id)) out.push(c.id, ...this.descendants(c.id));
    return out;
  },
};
