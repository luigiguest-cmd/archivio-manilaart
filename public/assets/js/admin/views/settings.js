// Site settings, account (username / password) and backup.

import { html, el } from '../../shared/dom.js';
import { icon } from '../../shared/icons.js';
import { toast } from '../../shared/toast.js';
import { api } from '../api.js';
import { state } from '../state.js';
import { busy, fieldError } from '../ui.js';

const KEYS = ['siteName', 'siteKicker', 'tagline', 'intro', 'footerNote', 'contactEmail', 'contactPhone', 'whatsapp', 'address', 'instagram', 'currency', 'showPrices', 'giftNote'];

export async function settingsView() {
  const s = await state.loadSettings();

  const node = el(html`<div class="page">
    <header class="page__hd">
      <div><div class="page__kicker label"><span>Sito, contatti, account</span></div><h1 class="page__title display">Impostazioni</h1></div>
    </header>

    <form class="settings" data-site novalidate>
      <div class="stack">
        <section class="panel textured textured--soft">
          <header class="panel__hd"><h2><span class="panel__n mono">01</span>Identità</h2></header>
          <div class="stack">
            <div class="grid-2">
              <label class="field"><span class="label">Nome del sito</span><input class="input" name="siteName" maxlength="80" value="${s.siteName}" required></label>
              <label class="field"><span class="label">Sottotitolo del marchio</span><input class="input" name="siteKicker" maxlength="40" value="${s.siteKicker}" placeholder="Es. Archivio"></label>
            </div>
            <label class="field"><span class="label">Frase d’apertura</span><input class="input" name="tagline" maxlength="200" value="${s.tagline}"></label>
            <label class="field"><span class="label">Introduzione in home</span><textarea class="textarea" name="intro" rows="4" maxlength="1200">${s.intro}</textarea></label>
            <label class="field"><span class="label">Nota a piè di pagina</span><input class="input" name="footerNote" maxlength="240" value="${s.footerNote}" placeholder="Es. P. IVA, orari, una frase"></label>
          </div>
        </section>
        <section class="panel">
          <header class="panel__hd"><h2><span class="panel__n mono">02</span>Catalogo</h2></header>
          <div class="stack">
            <div class="grid-2">
              <label class="field"><span class="label">Valuta</span><select class="select" name="currency">${['EUR', 'CHF', 'GBP', 'USD'].map((c) => html`<option ${s.currency === c ? 'selected' : ''}>${c}</option>`)}</select></label>
              <div class="field"><span class="label">Prezzi</span><label class="switch" style="min-height:44px"><input type="checkbox" name="showPrices" ${s.showPrices ? 'checked' : ''}><span class="switch__track"></span>Mostra i prezzi sul sito</label></div>
            </div>
            <label class="field"><span class="label">Nota sulle confezioni regalo</span><input class="input" name="giftNote" maxlength="240" value="${s.giftNote}"></label>
          </div>
        </section>
      </div>
      <div class="stack">
        <section class="panel">
          <header class="panel__hd"><h2><span class="panel__n mono">03</span>Contatti</h2><span class="label">Per le richieste dal sito</span></header>
          <div class="stack">
            <label class="field"><span class="label">Email</span><input class="input" type="email" name="contactEmail" maxlength="160" value="${s.contactEmail}" placeholder="info@…"></label>
            <div class="grid-2">
              <label class="field"><span class="label">Telefono</span><input class="input" type="tel" name="contactPhone" maxlength="40" value="${s.contactPhone}"></label>
              <label class="field"><span class="label">WhatsApp</span><input class="input" type="tel" name="whatsapp" maxlength="40" value="${s.whatsapp}" placeholder="+39 …"></label>
            </div>
            <label class="field"><span class="label">Indirizzo</span><input class="input" name="address" maxlength="240" value="${s.address}"></label>
            <label class="field"><span class="label">Instagram</span><span class="input-affix input-affix--pre"><span class="input-affix__s mono">@</span><input class="input" name="instagram" maxlength="60" value="${s.instagram}"></span></label>
            <p class="hint">Il pulsante “Richiedi informazioni” sul sito usa email, WhatsApp e telefono che inserisci qui.</p>
          </div>
        </section>
        <div class="save-bar"><button class="btn btn--ink" type="submit" data-save-site>${icon('check', 'i--sm')}Salva impostazioni</button></div>
      </div>
    </form>

    <div class="settings" style="margin-top:18px">
      <form class="panel" data-account novalidate>
        <header class="panel__hd"><h2><span class="panel__n mono">04</span>Accesso</h2>${icon('settings', 'i--sm')}</header>
        <div class="stack">
          <label class="field"><span class="label">Nome utente</span><input class="input" name="username" autocomplete="username" maxlength="80" value="${state.user.username}"></label>
          <label class="field"><span class="label">Password attuale</span><input class="input" type="password" name="current" autocomplete="current-password"></label>
          <label class="field"><span class="label">Nuova password <span class="count-hint">min. 10 caratteri</span></span><input class="input" type="password" name="next" autocomplete="new-password" minlength="10"></label>
          <p class="hint">Cambiando la password, gli altri dispositivi collegati vengono disconnessi.</p>
          <button class="btn" type="submit" style="justify-self:start">Aggiorna accesso</button>
        </div>
      </form>
      <section class="panel panel--inset">
        <header class="panel__hd"><h2><span class="panel__n mono">05</span>Backup</h2>${icon('download', 'i--sm')}</header>
        <div class="stack">
          <p class="muted">Scarica in un file l’intero catalogo: oggetti, categorie, ordinamenti e impostazioni. Le immagini restano nella cartella <span class="mono">data/uploads</span> del server: per un backup completo copia l’intera cartella <span class="mono">data</span>.</p>
          <a class="btn" href="/api/admin/export" download data-native style="justify-self:start">${icon('download', 'i--sm')}Scarica il catalogo (JSON)</a>
        </div>
      </section>
    </div>
  </div>`);

  const site = node.querySelector('[data-site]');
  const snapshot = () => JSON.stringify(KEYS.map((k) => (site[k].type === 'checkbox' ? site[k].checked : site[k].value)));
  let baseline = snapshot();

  site.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = {};
    for (const k of KEYS) data[k] = site[k].type === 'checkbox' ? site[k].checked : site[k].value.trim();
    data.instagram = data.instagram.replace(/^@/, '');
    await busy(node.querySelector('[data-save-site]'), async () => {
      try {
        const { settings } = await api.put('/settings', data);
        state.settings = settings;
        baseline = snapshot();
        document.querySelectorAll('.side__brand .display, .topbar .display').forEach((n) => { n.textContent = settings.siteName; });
        toast('Impostazioni salvate');
      } catch (err) {
        if (err.field) fieldError(site, err.field, err.message);
        toast(err.message, { type: 'error' });
      }
    });
  });

  const acc = node.querySelector('[data-account]');
  acc.addEventListener('submit', async (e) => {
    e.preventDefault();
    fieldError(acc, null);
    if (acc.next.value.length < 10) { fieldError(acc, 'next', 'Almeno 10 caratteri.'); return; }
    await busy(acc.querySelector('[type=submit]'), async () => {
      try {
        const { username } = await api.put('/password', { current: acc.current.value, next: acc.next.value, username: acc.username.value.trim() });
        state.user.username = username;
        document.querySelectorAll('.side__user').forEach((n) => { n.textContent = username; });
        acc.current.value = '';
        acc.next.value = '';
        toast('Accesso aggiornato');
      } catch (err) {
        if (err.field) fieldError(acc, err.field, err.message);
        toast(err.message, { type: 'error' });
      }
    });
  });

  return {
    el: node,
    title: 'Impostazioni',
    canLeave: () => snapshot() === baseline,
  };
}
