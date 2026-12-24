// Where the site lives: '/' on the Node server, '/<repository>/' on GitHub Pages.
// Read from this module's own address, so the same files work in both places.

export const BASE = new URL('../../../', import.meta.url).pathname;

/** True in the static copy made by `npm run export` (no server, no admin). */
export const STATIC = document.documentElement.hasAttribute('data-static');

/**
 * Site path ('/oggetto/x') → address in the browser ('/<base>/oggetto/x').
 * In the static copy every page is a folder, so its address ends with '/'
 * (GitHub Pages would otherwise redirect there).
 */
export function link(path) {
  const [, file, rest] = String(path).replace(/^\/+/, '').match(/^([^?#]*)(.*)$/);
  const folder = STATIC && file && !file.endsWith('/') && !/\.[a-z0-9]+$/i.test(file);
  return BASE + file + (folder ? '/' : '') + rest;
}

/** Address in the browser → site path ('/oggetto/x'), or null when outside the site. */
export function sitePath(pathname) {
  if (pathname + '/' === BASE) return '/';
  if (!pathname.startsWith(BASE)) return null;
  const p = '/' + pathname.slice(BASE.length);
  return p.length > 1 ? p.replace(/\/+$/, '') : p;
}

/** Data address: the API on the server, a JSON file in the static copy. */
export const api = (path) => link(STATIC ? `/api${path}.json` : `/api${path}`);
