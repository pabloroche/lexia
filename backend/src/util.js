import crypto from 'node:crypto';

export const uuid = () => crypto.randomUUID();
export const nowIso = () => new Date().toISOString();

/** Fecha YYYY-MM-DD desplazada n días desde hoy (hora local del servidor). */
export function dateOffset(days, base = new Date()) {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
  return toDateStr(d);
}
export function toDateStr(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function parseDateStr(s) {
  const [y, m, d] = String(s).slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
export const addDaysUtc = (d, n) => new Date(d.getTime() + n * 86400000);
export const fmtDateEs = (s) => {
  if (!s) return '—';
  const d = parseDateStr(s);
  return d.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
};
export const eur = (n) =>
  Number(n || 0).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });

export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

export function initials(name = '') {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || 'LX';
}

/** Normaliza para buscar sin acentos ni mayúsculas. */
export const norm = (s = '') =>
  String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
