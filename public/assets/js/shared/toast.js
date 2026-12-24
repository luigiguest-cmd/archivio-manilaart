import { icon } from './icons.js';
import { esc } from './dom.js';
import { animate, EASE } from './motion.js';

let host;
export function toast(message, { type = 'info', timeout = 2600, action } = {}) {
  if (!host) {
    host = document.createElement('div');
    host.className = 'toasts';
    host.setAttribute('role', 'status');
    host.setAttribute('aria-live', 'polite');
    document.body.appendChild(host);
  }
  const t = document.createElement('div');
  t.className = `toast toast--${type}`;
  t.innerHTML = `${icon(type === 'error' ? 'alert' : 'check', 'i--sm')}<span style="flex:1">${esc(message)}</span>`;
  if (action) {
    const b = document.createElement('button');
    b.className = 'mono';
    b.style.cssText = 'color:inherit;text-decoration:underline;text-underline-offset:3px';
    b.textContent = action.label;
    b.onclick = () => { action.run(); close(); };
    t.appendChild(b);
  }
  host.appendChild(t);
  animate(t, [{ opacity: 0, transform: 'translateY(16px) scale(.98)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: EASE.out });
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    animate(t, [{ opacity: 1 }, { opacity: 0, transform: 'translateY(8px)' }], { duration: 240 }).then(() => t.remove());
  }
  setTimeout(close, timeout);
  return close;
}
