import fs from 'node:fs';
import path from 'node:path';
import type { GeoIpMode, GeoIpSource } from '../src/types/tds.ts';


interface GeoIndex {
  starts: Uint32Array;
  ends: Uint32Array;
  codes: string[];
  names: string[];
  count: number;
  loaded: boolean;
}

let geoIndex: GeoIndex = {
  starts: new Uint32Array(0),
  ends: new Uint32Array(0),
  codes: [],
  names: [],
  count: 0,
  loaded: false,
};

export function ipv4ToUint32(ip: string): number | null {
  const cleaned = ip.trim().replace(/^::ffff:/i, '');
  const parts = cleaned.split('.');
  if (parts.length !== 4) return null;
  let num = 0;
  for (let i = 0; i < 4; i++) {
    const p = parts[i];
    if (!/^\d{1,3}$/.test(p)) return null;
    const n = Number(p);
    if (n < 0 || n > 255) return null;
    num = (num * 256 + n) >>> 0;
  }
  return num >>> 0;
}

export function isPrivateOrLoopbackIp(ip: string): boolean {
  const cleaned = ip.trim().toLowerCase().replace(/^::ffff:/, '');
  if (cleaned === 'localhost' || cleaned === '::1' || cleaned === '::' || cleaned === '0.0.0.0') {
    return true;
  }
  const num = ipv4ToUint32(cleaned);
  if (num === null) {
    // Check IPv6 link-local / unique-local
    if (cleaned.startsWith('fc') || cleaned.startsWith('fd') || cleaned.startsWith('fe80:')) {
      return true;
    }
    return false;
  }
  const a = (num >>> 24) & 255;
  const b = (num >>> 16) & 255;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a >= 224) return true;
  return false;
}

export function loadWorldIpDatabase(rootDir: string): { loaded: boolean; count: number } {
  const filePath = path.join(rootDir, 'PHP', 'worldip', 'worldip.en.txt');
  if (!fs.existsSync(filePath)) {
    return { loaded: false, count: 0 };
  }

  const raw = fs.readFileSync(filePath, 'utf8');
  const lines = raw.split(/\r?\n/);

  const entries: Array<{ s: number; e: number; c: string; n: string }> = [];
  const lineRe = /^"[^"]*","[^"]*","(\d+)","(\d+)","([^"]+)","([^"]*)"/;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const match = lineRe.exec(line);
    if (!match) continue;
    const s = Number(match[1]) >>> 0;
    const e = Number(match[2]) >>> 0;
    if (e < s) continue;
    entries.push({ s, e, c: match[3].toUpperCase(), n: match[4] || match[3].toUpperCase() });
  }

  entries.sort((a, b) => a.s - b.s);

  const count = entries.length;
  const starts = new Uint32Array(count);
  const ends = new Uint32Array(count);
  const codes = new Array<string>(count);
  const names = new Array<string>(count);

  for (let i = 0; i < count; i++) {
    starts[i] = entries[i].s;
    ends[i] = entries[i].e;
    codes[i] = entries[i].c;
    names[i] = entries[i].n;
  }

  geoIndex = { starts, ends, codes, names, count, loaded: count > 0 };
  return { loaded: geoIndex.loaded, count };
}

export function lookupGeoIp(ip: string): { code: string; name: string } {
  if (!ip) return { code: 'XX', name: 'Unknown' };
  const cleaned = ip.trim().replace(/^::ffff:/i, '');
  if (isPrivateOrLoopbackIp(cleaned)) {
    return { code: 'LOCAL', name: 'Local / Private' };
  }
  const num = ipv4ToUint32(cleaned);
  if (num === null || !geoIndex.loaded) {
    return { code: 'XX', name: 'Unknown' };
  }

  let lo = 0;
  let hi = geoIndex.count - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const start = geoIndex.starts[mid];
    if (num < start) {
      hi = mid - 1;
    } else if (num > geoIndex.ends[mid]) {
      lo = mid + 1;
    } else {
      return { code: geoIndex.codes[mid], name: geoIndex.names[mid] };
    }
  }
  return { code: 'XX', name: 'Unknown' };
}

export function normalizeCountryHeader(raw: string | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const code = raw.trim().toUpperCase();
  if (!/^[A-Z0-9]{2}$/.test(code) || code === 'XX') return null;
  if (!/^[A-Z]{2}$/.test(code) && code !== 'T1') return null;
  return code;
}

export function resolveGeoIp(
  ip: string,
  headers: { cf?: string; vercel?: string } | undefined,
  mode: GeoIpMode = 'auto',
): { code: string; name: string; source: GeoIpSource } {
  const cfCode = normalizeCountryHeader(headers?.cf);
  const vercelCode = normalizeCountryHeader(headers?.vercel);

  const fromCf = cfCode ? { code: cfCode, name: getCountryNameFallback(cfCode), source: 'cloudflare' as const } : null;
  const fromVercel = vercelCode
    ? { code: vercelCode, name: getCountryNameFallback(vercelCode), source: 'vercel' as const }
    : null;
  const fromFile = () => {
    const res = lookupGeoIp(ip);
    if (res.code === 'LOCAL') return { ...res, source: 'local' as const };
    if (res.code === 'XX') return { ...res, source: 'none' as const };
    return { ...res, source: 'worldip' as const };
  };

  if (mode === 'cloudflare') {
    return fromCf || { code: 'XX', name: 'Unknown', source: 'none' };
  }
  if (mode === 'vercel') {
    return fromVercel || { code: 'XX', name: 'Unknown', source: 'none' };
  }
  if (mode === 'worldip') {
    return fromFile();
  }

  // auto priority: Cloudflare CF-IPCountry -> Vercel x-vercel-ip-country -> legacy worldip.en.txt
  if (fromCf) return fromCf;
  if (fromVercel) return fromVercel;
  return fromFile();
}

export function getCountryNameFallback(code: string): string {
  const map: Record<string, string> = {
    RU: 'Russia',
    US: 'United States',
    DE: 'Germany',
    UA: 'Ukraine',
    BY: 'Belarus',
    KZ: 'Kazakhstan',
    GB: 'United Kingdom',
    FR: 'France',
    PL: 'Poland',
    NL: 'Netherlands',
    CA: 'Canada',
    AU: 'Australia',
    BR: 'Brazil',
    IN: 'India',
    CN: 'China',
    JP: 'Japan',
    KR: 'South Korea',
    IT: 'Italy',
    ES: 'Spain',
    TR: 'Turkey',
    SE: 'Sweden',
    FI: 'Finland',
    CH: 'Switzerland',
    AT: 'Austria',
    CZ: 'Czechia',
    RO: 'Romania',
    MY: 'Malaysia',
    SG: 'Singapore',
    ID: 'Indonesia',
    T1: 'Tor Network',
    LOCAL: 'Local / Private',
    XX: 'Unknown',
  };
  return map[code.toUpperCase()] || code.toUpperCase();
}

export function getGeoIndexStats(rootDir: string): {
  worldIpLoaded: boolean;
  worldIpRanges: number;
  geoIpDatExists: boolean;
} {
  return {
    worldIpLoaded: geoIndex.loaded,
    worldIpRanges: geoIndex.count,
    geoIpDatExists: fs.existsSync(path.join(rootDir, 'PHP', 'geoip', 'GeoIP.dat')),
  };
}
