// Cliente API de Lexia. El token y la clave de Gemini (BYOK) viven solo en
// el navegador del usuario: la clave nunca se guarda en el servidor.
const TOKEN_KEY = 'lexia_token';
const GEMINI_KEY = 'lexia_gemini_key';
const ANON_KEY = 'lexia_anonymize';

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));
export const getGeminiKey = () => localStorage.getItem(GEMINI_KEY) || '';
export const setGeminiKey = (k) => (k ? localStorage.setItem(GEMINI_KEY, k) : localStorage.removeItem(GEMINI_KEY));
export const getAnonymize = () => localStorage.getItem(ANON_KEY) !== '0';
export const setAnonymize = (v) => localStorage.setItem(ANON_KEY, v ? '1' : '0');

async function handle(res) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) {
      setToken(null);
      window.dispatchEvent(new Event('lexia:unauthorized'));
    }
    throw new Error(data.error || `Error ${res.status}`);
  }
  return data;
}

export async function api(method, path, body, extraHeaders = {}) {
  const headers = { ...extraHeaders };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  return handle(await fetch(`/api${path}`, { method, headers, body: payload }));
}

export const get = (path) => api('GET', path);
export const post = (path, body, headers) => api('POST', path, body, headers);
export const put = (path, body) => api('PUT', path, body);
export const del = (path) => api('DELETE', path);

export async function uploadDocument(formData) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  return handle(await fetch('/api/documents', { method: 'POST', headers, body: formData }));
}

export async function download(path, filename) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`/api${path}`, { headers });
  if (!res.ok) throw new Error('No se pudo descargar el fichero');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename || 'documento';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function aiHeaders() {
  const key = getGeminiKey();
  return key ? { 'x-gemini-key': key } : {};
}
