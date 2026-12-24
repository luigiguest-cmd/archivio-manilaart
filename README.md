# Archivio — Manila Art

Catalogo online per oggettistica, complementi d'arredo e articoli da regalo, con area riservata per gestire oggetti, immagini e categorie.

- **Sito pubblico**: home con oggetti in evidenza e indice delle categorie, catalogo con filtri, schede prodotto a tutto schermo, lightbox, preferiti, ricerca e richiesta informazioni (email, WhatsApp o telefono).
- **Area riservata** (`/admin`): panoramica, elenco oggetti con riordino a trascinamento, editor dettagliato, albero delle categorie e impostazioni del sito.

Stile: brutalista senza angoli arrotondati, bianco guscio d'uovo con ombre neumorfiche leggere e una texture discreta sui pannelli grandi. Caratteri da Google Fonts: Instrument Serif per i titoli, Noto Serif condensato per il testo, IBM Plex Mono per le etichette.

## Avvio

Serve **Node.js 22** o successivo.

```bash
npm install
```

```bash
npm start
```

Il sito è su <http://localhost:3000>, l'area riservata su <http://localhost:3000/admin>.

Al primo avvio vengono creati il database e l'account amministratore, e il catalogo viene popolato con 24 oggetti dimostrativi (si possono cancellare dall'admin o evitare con `SEED_DEMO=0`).

Se `ADMIN_PASSWORD` non è impostata, la password viene generata, stampata nel terminale e salvata in `data/credenziali-iniziali.txt`. Cambiala da **Impostazioni → Account** ed elimina il file.

Durante lo sviluppo, `npm run dev` riavvia il server a ogni modifica.

## Variabili d'ambiente

| Variabile | Predefinito | Uso |
| --- | --- | --- |
| `PORT` | `3000` | Porta del server |
| `DATA_DIR` | `./data` | Cartella di database e immagini |
| `ADMIN_USER` | `admin` | Nome dell'amministratore creato al primo avvio |
| `ADMIN_PASSWORD` | generata | Password iniziale (minimo 10 caratteri). Vale solo al primo avvio. |
| `SEED_DEMO` | attivo | `0` per partire con il catalogo vuoto |
| `TRUST_PROXY` | — | `true` (o il numero di proxy) dietro nginx, Caddy o simili, così il cookie di sessione diventa `Secure` su HTTPS |

## Comandi

Per esportare il sito pubblico in una cartella, vedi [Pubblicare su GitHub Pages](#pubblicare-su-github-pages).

```bash
npm run seed
```

Aggiunge il catalogo dimostrativo se il catalogo è vuoto.

```bash
npm run seed -- --reset
```

**Cancella tutti** gli oggetti, le categorie e le immagini, poi ricarica il catalogo dimostrativo.

```bash
npm run reset-password -- nuova-password-lunga
```

Reimposta la password del primo amministratore e chiude tutte le sessioni aperte. Si può indicare l'utente come secondo argomento.

## Area riservata

- **Oggetti**
  - Ricerca, filtri per stato (pubblicato, bozza, archivio), vista a elenco o a griglia.
  - Ordinamento manuale a trascinamento, anche da tastiera: maniglia + frecce.
  - Il selettore **Pagina** sceglie quale ordine si modifica: quello generale del catalogo e della home, oppure quello di una singola categoria. Ogni categoria, comprese le categorie madri come «Arredamento», ha un ordine proprio, indipendente dalle altre.
  - Azioni multiple sulla selezione: pubblica, bozza, archivia, in evidenza, aggiungi o togli una categoria, elimina.
- **Editor**
  - Immagini: trascina, scegli o incolla. Vengono ridimensionate (max 2200 px) e convertite in WebP nel browser prima dell'invio, con miniatura e colore medio per il caricamento progressivo. Il primo elemento è la copertina.
  - Testi, codice articolo, misure (L × P × H, diametro, peso), materiali, colori, provenienza, opzioni regalo, cura, prezzo, disponibilità, più categorie, SEO e note interne.
  - Le modifiche non salvate sono segnalate e protette all'uscita. <kbd>⌘S</kbd> / <kbd>Ctrl S</kbd> salva.
- **Categorie**: albero con sottocategorie, riordino a trascinamento, visibilità sul sito, link diretto all'ordinamento degli oggetti di ciascuna categoria.
- **Impostazioni**: nome e testi del sito, valuta, prezzi visibili o nascosti, contatti per le richieste, cambio password, backup.

Scorciatoie: <kbd>N</kbd> nuovo oggetto, <kbd>/</kbd> cerca.

## Pubblicare su GitHub Pages

GitHub Pages pubblica solo file statici, quindi l'area riservata resta sul tuo computer. Il sito pubblico, invece, si esporta in una cartella con un solo comando:

```bash
npm run export
```

Il comando crea (o riscrive) la cartella `docs/` con tutto il necessario:

- una pagina per la home, il catalogo, ogni categoria, ogni oggetto e i preferiti, ciascuna con titolo, descrizione e immagine per i social;
- i dati in file JSON;
- le sole immagini degli oggetti pubblicati;
- `404.html` e `sitemap.xml`.

Le bozze, gli oggetti archiviati, le note interne e l'area riservata non vengono copiati.

**La prima volta**, su GitHub: *Settings → Pages → Build and deployment → Deploy from a branch*, branch `main`, cartella `/docs`.

**Ogni volta che aggiorni il catalogo:**

1. avvia `npm start` e modifica gli oggetti da `/admin`;
2. esporta:

   ```bash
   npm run export
   ```

3. pubblica la cartella:

   ```bash
   git add docs
   ```

   ```bash
   git commit -m "Aggiorna il sito"
   ```

   ```bash
   git push
   ```

Dopo un paio di minuti il sito è online su `https://<utente>.github.io/<repository>/`.

Per controllare il risultato prima di pubblicarlo:

```bash
npm run anteprima
```

Il comando esporta e apre la cartella su <http://localhost:4000/>, con gli stessi indirizzi che avrà su GitHub Pages.

**Indirizzo del sito.** Il comando lo ricava dal repository GitHub. Con un dominio personalizzato impostato in *Settings → Pages*, GitHub aggiunge il file `docs/CNAME`; il comando lo conserva e usa quel dominio. Per indicarlo a mano:

```bash
npm run export -- --url https://www.esempio.it/
```

**Altre opzioni.** `--out cartella` esporta altrove, per esempio per un altro hosting statico. `--porta 4100` cambia la porta dell'anteprima. Per sicurezza il comando non cancella mai una cartella che contiene file non suoi.

## Dati e backup

Tutto si trova in `data/` (o in `DATA_DIR`):

- `archivio.sqlite` è il database;
- `uploads/` contiene le immagini.

Per un backup completo copia l'intera cartella a server fermo. In alternativa scarica il file JSON da **Impostazioni → Backup**; contiene oggetti, categorie e ordinamenti, ma non le immagini.

## Struttura

```
server/
  index.js          avvio del server
  app.js            applicazione Express: API, pagine e file statici
  db.js             schema SQLite, migrazioni, ordinamenti per categoria
  auth.js           password (scrypt), sessioni, protezione CSRF, limiti di accesso
  routes/public.js  API del sito  (/api/…)
  routes/admin.js   API riservate (/api/admin/…)
  seed/             catalogo dimostrativo con immagini generate
  cli/              export (sito statico) e reset-password
public/
  index.html        sito pubblico
  admin.html        area riservata
  assets/css/       base.css (token e componenti comuni), site.css, admin.css
  assets/js/shared/ icone, animazioni, gesti, notifiche
  assets/js/site/   router, viste e scheda prodotto del sito (paths.js adatta gli indirizzi alla cartella di pubblicazione)
  assets/js/admin/  router, viste, riordino, elaborazione immagini
```

Nessun passaggio di build: il frontend è JavaScript nativo con moduli ES.
