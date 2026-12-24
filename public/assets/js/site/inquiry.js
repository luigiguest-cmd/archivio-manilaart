import { html } from '../shared/dom.js';
import { icon } from '../shared/icons.js';
import { toast } from '../shared/toast.js';
import { store } from './store.js';
import { priceLabel } from './card.js';
import { openSheet } from './sheet.js';
import { link } from './paths.js';

function message(products) {
  const lines = products.map((p) => `• ${p.title} (N° ${p.code}) — ${priceLabel(p, { short: true })}\n  ${location.origin}${link(`/oggetto/${p.slug}`)}`);
  const intro = products.length === 1
    ? `Buongiorno, vorrei ricevere informazioni su questo oggetto:`
    : `Buongiorno, vorrei ricevere informazioni su questi ${products.length} oggetti:`;
  return `${intro}\n\n${lines.join('\n')}\n\nGrazie.`;
}

/** Contact options sheet: e-mail, WhatsApp, phone, copy text. */
export function openInquiry(products) {
  const s = store.settings;
  const text = message(products);
  const subject = products.length === 1 ? `Richiesta: ${products[0].title} (N° ${products[0].code})` : `Richiesta per ${products.length} oggetti`;
  const wa = String(s.whatsapp || '').replace(/[^\d]/g, '');
  const opts = [];
  if (s.contactEmail) opts.push(html`<a href="mailto:${s.contactEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}" data-native>${icon('mail')}<span><strong>E-mail</strong><small>${s.contactEmail}</small></span>${icon('arrow-up-right', 'i--sm')}</a>`);
  if (wa) opts.push(html`<a href="https://wa.me/${wa}?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">${icon('chat')}<span><strong>WhatsApp</strong><small>Risposta rapida in chat</small></span>${icon('arrow-up-right', 'i--sm')}</a>`);
  if (s.contactPhone) opts.push(html`<a href="tel:${s.contactPhone.replace(/\s+/g, '')}" data-native>${icon('phone')}<span><strong>Telefono</strong><small>${s.contactPhone}</small></span>${icon('arrow-up-right', 'i--sm')}</a>`);
  opts.push(html`<button type="button" data-copy>${icon('copy')}<span><strong>Copia la richiesta</strong><small>Da incollare dove preferisci</small></span>${icon('check', 'i--sm')}</button>`);

  const body = String(html`
    <p class="hint" style="padding:14px 0 6px">${products.length === 1 ? products[0].title : `${products.length} oggetti selezionati`} · scegli come contattarci.</p>
    <div class="inq">${opts}</div>
    ${s.giftNote ? html`<p class="hint" style="display:flex;gap:10px;align-items:center;padding-top:18px">${icon('gift', 'i--sm')} ${s.giftNote}</p>` : ''}
  `);
  const sh = openSheet({ title: 'Richiedi informazioni', body });
  sh.bd.addEventListener('click', async (e) => {
    if (e.target.closest('[data-copy]')) {
      try { await navigator.clipboard.writeText(text); toast('Testo copiato'); } catch { prompt('Copia il testo', text); }
    } else if (e.target.closest('a')) setTimeout(sh.close, 300);
  });
}
