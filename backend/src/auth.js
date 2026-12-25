import crypto from 'node:crypto';
import { initials, HttpError } from './util.js';

const SECRET = process.env.JWT_SECRET || 'lexia-secreto-de-desarrollo-no-usar-en-produccion';
if (!process.env.JWT_SECRET) {
  console.warn('[lexia] AVISO: JWT_SECRET no definido; usando secreto de desarrollo. Defínelo en producción.');
}
const EXP_SECONDS = 7 * 24 * 3600;

const b64url = (buf) => Buffer.from(buf).toString('base64url');
const sign = (data) => crypto.createHmac('sha256', SECRET).update(data).digest('base64url');

export function signToken(user) {
  const payload = b64url(JSON.stringify({
    sub: user.id, email: user.email, name: user.name, role: user.role,
    exp: Math.floor(Date.now() / 1000) + EXP_SECONDS,
  }));
  return `${payload}.${sign(payload)}`;
}

export function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return null;
  const expected = sign(payload);
  const a = Buffer.from(signature), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data.exp || data.exp < Math.floor(Date.now() / 1000)) return null;
    return data;
  } catch { return null; }
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${hash}`;
}

export function checkPassword(password, stored) {
  try {
    const [, salt, hash] = String(stored).split(':');
    const candidate = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(hash, 'hex');
    return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
  } catch { return false; }
}

export const publicUser = (u) => ({
  id: u.id, email: u.email, name: u.name, role: u.role, initials: initials(u.name),
});

export function requireAuth(req, _res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  const payload = verifyToken(token);
  if (!payload) return next(new HttpError(401, 'Sesión no válida o caducada. Vuelve a iniciar sesión.'));
  req.user = { id: payload.sub, email: payload.email, name: payload.name, role: payload.role };
  next();
}
