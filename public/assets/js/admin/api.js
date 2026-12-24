// Admin API client. Every call carries the CSRF header the server requires.

export class ApiError extends Error {
  constructor(status, message, field) {
    super(message);
    this.status = status;
    this.field = field;
  }
}

const HEADERS = { 'X-Requested-With': 'archivio' };
let onUnauthorized = () => {};
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };

async function request(method, url, body) {
  const opts = { method, headers: { ...HEADERS }, credentials: 'same-origin' };
  if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(`/api/admin${url}`, opts);
  } catch {
    throw new ApiError(0, 'Connessione non riuscita. Controlla la rete e riprova.');
  }
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) {
    if (res.status === 401 && !url.startsWith('/login') && !url.startsWith('/me')) onUnauthorized();
    throw new ApiError(res.status, (data && data.error) || `Errore ${res.status}`, data && data.details && data.details.field);
  }
  return data;
}

export const api = {
  get: (url) => request('GET', url),
  post: (url, body = {}) => request('POST', url, body),
  put: (url, body = {}) => request('PUT', url, body),
  del: (url) => request('DELETE', url),

  /** multipart upload with progress (fetch has no upload progress) */
  upload(fields, onProgress) {
    return new Promise((resolve, reject) => {
      const fd = new FormData();
      for (const [k, v] of Object.entries(fields)) {
        if (v == null) continue;
        if (v instanceof Blob) fd.append(k, v, v.name || `${k}.${(v.type.split('/')[1] || 'bin')}`);
        else fd.append(k, String(v));
      }
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/admin/uploads');
      xhr.setRequestHeader('X-Requested-With', 'archivio');
      xhr.upload.onprogress = (e) => e.lengthComputable && onProgress && onProgress(e.loaded / e.total);
      xhr.onload = () => {
        let data = null;
        try { data = JSON.parse(xhr.responseText); } catch { /* noop */ }
        if (xhr.status >= 200 && xhr.status < 300) resolve(data.image);
        else {
          if (xhr.status === 401) onUnauthorized();
          reject(new ApiError(xhr.status, (data && data.error) || `Caricamento non riuscito (${xhr.status}).`));
        }
      };
      xhr.onerror = () => reject(new ApiError(0, 'Caricamento interrotto: connessione non riuscita.'));
      xhr.send(fd);
    });
  },
};
