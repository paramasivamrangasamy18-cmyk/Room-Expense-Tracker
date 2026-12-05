/// <reference types="node" />
// Password hashing (bcryptjs) and login tokens (HS256 JWT built on Node's crypto,
// so the API has no ESM-only dependencies and loads on Vercel's CommonJS runtime).
import { createHmac, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';

const TOKEN_DAYS = 60;

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 10);
}

export async function checkPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}

const b64url = (buf: Buffer | string) => Buffer.from(buf).toString('base64url');
const sign = (data: string, secret: string) => createHmac('sha256', secret).update(data).digest('base64url');

export async function signToken(userId: string, secret: string, now = Date.now()) {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const iat = Math.floor(now / 1000);
  const payload = b64url(JSON.stringify({ sub: userId, iat, exp: iat + TOKEN_DAYS * 86400 }));
  return `${header}.${payload}.${sign(`${header}.${payload}`, secret)}`;
}

export async function verifyToken(token: string, secret: string, now = Date.now()): Promise<string | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, payload, signature] = parts;
  const expected = Buffer.from(sign(`${header}.${payload}`, secret));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const h = JSON.parse(Buffer.from(header, 'base64url').toString());
    if (h.alg !== 'HS256') return null;
    const p = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (typeof p.sub !== 'string' || typeof p.exp !== 'number' || p.exp * 1000 < now) return null;
    return p.sub;
  } catch {
    return null;
  }
}
