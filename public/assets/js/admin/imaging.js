// Client-side image preparation: decode (EXIF orientation applied), resize to a
// large image and a thumbnail, re-encode (strips metadata such as GPS) and
// pick an average colour used as the placeholder while the image loads.

const PAPER = '#f2eee6';
let webp = null;
function supportsWebp() {
  if (webp == null) {
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    webp = c.toDataURL('image/webp').startsWith('data:image/webp');
  }
  return webp;
}

async function decode(file) {
  if ('createImageBitmap' in window) {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { /* fall back */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

function render(src, w, h, opaque) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (opaque) { ctx.fillStyle = PAPER; ctx.fillRect(0, 0, w, h); }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, w, h);
  return c;
}

/** Halves repeatedly before the final step: much sharper than one big downscale. */
function resize(src, sw, sh, w, h, opaque) {
  let cur = src, cw = sw, ch = sh;
  while (cw / 2 >= w * 1.2) {
    cw = Math.round(cw / 2);
    ch = Math.round(ch / 2);
    cur = render(cur, cw, ch, opaque);
  }
  return render(cur, w, h, opaque);
}

const toBlob = (canvas, type, q) => new Promise((resolve, reject) => {
  canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode'))), type, q);
});

function averageColor(src) {
  const c = render(src, 12, 12, true);
  const d = c.getContext('2d').getImageData(0, 0, 12, 12).data;
  let r = 0, g = 0, b = 0;
  for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
  const n = d.length / 4;
  const hex = (v) => Math.round(v / n).toString(16).padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

export const ACCEPT = 'image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif,image/gif';

/**
 * prepareImage(file) → { image: File, thumb: File, w, h, color, preview: objectURL }
 * Throws a readable Error when the format cannot be decoded by this browser.
 */
export async function prepareImage(file, { max = 2200, thumbMax = 820 } = {}) {
  let src;
  try {
    src = await decode(file);
  } catch {
    throw new Error(/hei[cf]/i.test(file.type || file.name) ? 'Formato HEIC non leggibile da questo browser: esporta la foto in JPG.' : 'Immagine non leggibile.');
  }
  const sw = src.width || src.naturalWidth;
  const sh = src.height || src.naturalHeight;
  if (!sw || !sh) throw new Error('Immagine non leggibile.');
  const fit = (m) => {
    const s = Math.min(1, m / Math.max(sw, sh));
    return [Math.max(1, Math.round(sw * s)), Math.max(1, Math.round(sh * s))];
  };
  const type = supportsWebp() ? 'image/webp' : 'image/jpeg';
  const ext = type === 'image/webp' ? 'webp' : 'jpg';
  const opaque = type === 'image/jpeg';
  const [w, h] = fit(max);
  const [tw, th] = fit(thumbMax);
  const big = resize(src, sw, sh, w, h, opaque);
  const small = resize(big, w, h, tw, th, opaque);
  const [bigBlob, smallBlob] = await Promise.all([toBlob(big, type, 0.86), toBlob(small, type, 0.8)]);
  const color = averageColor(small);
  if (src.close) src.close();
  const base = (file.name || 'immagine').replace(/\.[^.]+$/, '').slice(0, 60) || 'immagine';
  return {
    image: new File([bigBlob], `${base}.${ext}`, { type }),
    thumb: new File([smallBlob], `${base}-t.${ext}`, { type }),
    w,
    h,
    color,
    preview: URL.createObjectURL(smallBlob),
  };
}
