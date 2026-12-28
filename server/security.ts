import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import { isPrivateOrLoopbackIp } from './geoip.ts';

const FALLBACK_SESSION_SECRET = crypto.randomBytes(32).toString('hex');
let runtimeSessionSecret: string | null = null;

export const TOKEN_TTL_SEC = 7 * 24 * 60 * 60;
const TOKEN_TTL_MS = TOKEN_TTL_SEC * 1000;

export function setRuntimeSessionSecret(secret: string): void {
  const trimmed = (secret || '').trim();
  if (trimmed.length >= 32) {
    runtimeSessionSecret = trimmed;
  }
}

function getEffectiveSessionSecret(): string {
  const envSecret = (process.env.TDS_SESSION_SECRET || '').trim();
  if (envSecret.length > 0) return envSecret;
  if (runtimeSessionSecret) return runtimeSessionSecret;
  return FALLBACK_SESSION_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasswordHash(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, hexKey] = parts;
  if (!salt || !hexKey) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hexKey, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function verifyPlainPasswordTimingSafe(input: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(input).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

export function createSessionToken(): string {
  const secret = getEffectiveSessionSecret();
  const payload = Buffer.from(
    JSON.stringify({
      sub: 'admin',
      exp: Date.now() + TOKEN_TTL_MS,
      nonce: crypto.randomBytes(12).toString('hex'),
    }),
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  if (!payload || !sig) return false;
  const secret = getEffectiveSessionSecret();
  const expectedSig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length) return false;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return false;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sub?: string;
      exp?: number;
    };
    if (parsed.sub !== 'admin' || typeof parsed.exp !== 'number') return false;
    return parsed.exp > Date.now();
  } catch {
    return false;
  }
}

export function createSignedTicket<T extends Record<string, unknown>>(payloadObj: T): string {
  const secret = getEffectiveSessionSecret();
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySignedTicket<T extends Record<string, unknown>>(token: string | undefined): T | null {
  if (!token || typeof token !== 'string' || token.length > 4096) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;
  const secret = getEffectiveSessionSecret();
  const expectedSig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as unknown;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed as T;
  } catch {
    return null;
  }
}

export function isValidHttpUrl(raw: string): boolean {
  if (!raw || typeof raw !== 'string') return false;
  // Allow template macros temporarily by replacing {{...}} with safe placeholder before URL parsing
  const sanitized = raw.trim().replace(/\{\{[a-zA-Z0-9_-]+\}\}/g, 'macro');
  try {
    const parsed = new URL(sanitized);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isSafePublicUrlSync(raw: string): { ok: boolean; reason?: string; parsed?: URL } {
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return { ok: false, reason: 'Некорректный URL' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, reason: 'Разрешены только http:// и https://' };
  }
  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    return { ok: false, reason: 'Запрещённый локальный хост' };
  }
  if (net.isIP(host) && isPrivateOrLoopbackIp(host)) {
    return { ok: false, reason: 'Запрещённый приватный или loopback IP' };
  }
  return { ok: true, parsed };
}

export async function validateOutboundUrlForFetch(raw: string): Promise<{ ok: boolean; reason?: string; url?: URL }> {
  const basic = isSafePublicUrlSync(raw);
  if (!basic.ok || !basic.parsed) {
    return { ok: false, reason: basic.reason || 'Недопустимый URL' };
  }
  const host = basic.parsed.hostname.toLowerCase();
  if (net.isIP(host)) {
    return { ok: true, url: basic.parsed };
  }
  try {
    const records = await dns.lookup(host, { all: true, verbatim: true });
    if (records.length === 0) {
      return { ok: false, reason: 'DNS не вернул адрес' };
    }
    for (const r of records) {
      if (isPrivateOrLoopbackIp(r.address)) {
        return { ok: false, reason: 'Домен указывает на приватный/внутренний адрес' };
      }
    }
  } catch {
    return { ok: false, reason: 'Ошибка разрешения DNS' };
  }
  return { ok: true, url: basic.parsed };
}

/**
 * Safe ReDoS-free replacement for SimpleTDS PHP searchany($haystack, $needle).
 * Supports '*' wildcards:
 *   foo   -> exact match (case-insensitive)
 *   foo*  -> starts with
 *   *foo  -> ends with
 *   *foo* -> contains
 *   a*b   -> starts with a and ends with b (wildcard parts matched sequentially)
 */
export function matchWildcard(haystack: string, rawNeedle: string): boolean {
  const needle = rawNeedle.slice(0, 256).toLowerCase();
  const hay = (haystack || '').toLowerCase();
  if (!needle) return false;
  if (needle === '*') return true;

  const anchorStart = !needle.startsWith('*');
  const anchorEnd = !needle.endsWith('*');
  const parts = needle.split('*').filter((p) => p.length > 0);
  if (parts.length === 0) return true;

  let pos = 0;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (i === 0 && anchorStart) {
      if (!hay.startsWith(part)) return false;
      pos = part.length;
    } else if (i === parts.length - 1 && anchorEnd) {
      const idx = hay.lastIndexOf(part);
      if (idx < pos || idx + part.length !== hay.length) return false;
      pos = hay.length;
    } else {
      const idx = hay.indexOf(part, pos);
      if (idx === -1) return false;
      pos = idx + part.length;
    }
  }
  return true;
}

export function escapeHtml(str: string): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeCsvCell(value: unknown): string {
  let s = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(s)) {
    s = "'" + s;
  }
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function sanitizeHeaderValue(value: string): string {
  return String(value ?? '').replace(/[\r\n]+/g, ' ').slice(0, 2048);
}

export function stripSqlXssNoise(value: string): string {
  const cleaned = String(value ?? '').replace(/<[^>]*>/g, '').slice(0, 512);
  if (/(union\s+select|<script|javascript:|vbscript:|onload=|onerror=)/i.test(cleaned)) {
    return '';
  }
  return cleaned;
}

export function getClientIp(req: { headers: Record<string, string | string[] | undefined>; socket?: { remoteAddress?: string } }): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  if (Array.isArray(xff) && xff[0]) {
    return xff[0].split(',')[0].trim();
  }
  const realIp = req.headers['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) {
    return realIp.trim();
  }
  return (req.socket?.remoteAddress || '127.0.0.1').replace(/^::ffff:/, '');
}
