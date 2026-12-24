// Formatting helpers (Italian locale).

export const AVAILABILITY = {
  available: 'Disponibile',
  low: 'Ultimi pezzi',
  order: 'Su ordinazione',
  unique: 'Pezzo unico',
  sold: 'Esaurito',
};

export const STATUS = { published: 'Pubblicato', draft: 'Bozza', archived: 'Archiviato' };

const nf = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 2 });
export const num = (n) => (n == null || n === '' ? '' : nf.format(n));

export function price(cents, currency = 'EUR') {
  if (cents == null) return '';
  const whole = cents % 100 === 0;
  return new Intl.NumberFormat('it-IT', {
    style: 'currency',
    currency,
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

/** "Ø 18 × h 32 cm", "60 × 44 × h 3,4 cm", "50 × 50 cm" */
export function dimensions(d) {
  if (!d) return '';
  const parts = [];
  if (d.diameter != null) parts.push(`Ø ${num(d.diameter)}`);
  if (d.w != null) parts.push(`${d.diameter != null ? 'l ' : ''}${num(d.w)}`);
  if (d.d != null) parts.push(num(d.d));
  if (d.h != null) parts.push(`h ${num(d.h)}`);
  return parts.length ? `${parts.join(' × ')} cm` : '';
}

export const pad = (n, l = 2) => String(n).padStart(l, '0');

export function relativeDate(iso) {
  if (!iso) return '';
  const d = new Date(iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z');
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return 'adesso';
  if (diff < 3600) return `${Math.floor(diff / 60)} min fa`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} h fa`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)} g fa`;
  return d.toLocaleDateString('it-IT', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}
