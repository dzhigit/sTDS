import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  OutApiSyncConfig,
  TdsFilter,
  TdsKeywordEntry,
  TdsOut,
  TdsRefererEntry,
  TdsSchema,
  TdsSettings,
  TdsStatEntry,
  UptimeRunSummary,
} from '../src/types/tds.ts';
import { isPostgresEnabled, pgBulkSeedTraffic, pgGetOrCreateSessionSecret, pgLoadFullDb } from './postgres.ts';
import { setRuntimeSessionSecret } from './security.ts';

export interface TdsDatabase {
  adminPasswordHash: string | null;
  nextSchemaId: number;
  nextOutId: number;
  nextFilterId: number;
  nextStatId: number;
  schemas: TdsSchema[];
  outs: TdsOut[];
  filters: TdsFilter[];
  stats: TdsStatEntry[];
  keywords: Record<string, TdsKeywordEntry>;
  referers: Record<string, TdsRefererEntry>;
  settings: TdsSettings;
  lastUptimeRun: UptimeRunSummary | null;
  outApiSync?: OutApiSyncConfig | null;
}

const MAX_STATS_ROWS = 5000;
const MAX_AGG_KEYS = 2000;

let storeFilePath = '';
let cachedDb: TdsDatabase | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let ppcKeysFileCount = 0;
let defaultRootDir = '';

function readPpcKeysFile(rootDir: string): string[] {
  const filePath = path.join(rootDir, 'PHP', 'ppc_keys.txt');
  if (!fs.existsSync(filePath)) return [];
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    return raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && l.length <= 120)
      .slice(0, 500);
  } catch {
    return [];
  }
}

export function getPpcKeysFileCount(): number {
  return ppcKeysFileCount;
}

function createInitialDb(rootDir: string): TdsDatabase {
  const legacyKeys = readPpcKeysFile(rootDir);
  ppcKeysFileCount = legacyKeys.length;
  const now = new Date().toISOString();

  return {
    adminPasswordHash: null,
    nextSchemaId: 3,
    nextOutId: 6,
    nextFilterId: 4,
    nextStatId: 1,
    schemas: [
      { id: 1, name: 'Основной трафик (RU/СНГ + Мир)', createdAt: now },
      { id: 2, name: 'Поисковый поток (Google / Yandex)', createdAt: now },
    ],
    outs: [
      {
        id: 1,
        schemaId: 1,
        url: 'https://example.com/ru-offer?q={{key}}',
        active: true,
        upbotDisabled: false,
        geo: 'RU, BY, KZ, UA',
        isParam: true,
        emptyRef: '',
        reserved: false,
        redirType: 'location',
        exitOut: false,
        weight: 70,
        changeRef: false,
        isSale: false,
        saleLimit: 0,
        hits: 0,
        unics: 0,
        filterIds: [3],
        note: 'Основной русскоязычный аут',
      },
      {
        id: 2,
        schemaId: 1,
        url: 'https://example.com/global-offer?kw={{tds-key}}',
        active: true,
        upbotDisabled: false,
        geo: 'ALL, !CN',
        isParam: true,
        emptyRef: '',
        reserved: false,
        redirType: 'location',
        exitOut: false,
        weight: 30,
        changeRef: false,
        isSale: false,
        saleLimit: 0,
        hits: 0,
        unics: 0,
        filterIds: [3],
        note: 'Остальной мир, кроме Китая',
      },
      {
        id: 3,
        schemaId: 1,
        url: 'https://example.com/exit-back',
        active: true,
        upbotDisabled: false,
        geo: 'ALL',
        isParam: false,
        emptyRef: '',
        reserved: false,
        redirType: 'JavaScript',
        exitOut: true,
        weight: 100,
        changeRef: true,
        isSale: false,
        saleLimit: 0,
        hits: 0,
        unics: 0,
        filterIds: [],
        note: 'Exit-аут для повторных кликов',
      },
      {
        id: 4,
        schemaId: 1,
        url: 'https://example.com/fallback',
        active: true,
        upbotDisabled: false,
        geo: 'ALL',
        isParam: false,
        emptyRef: '',
        reserved: true,
        redirType: 'location',
        exitOut: false,
        weight: 100,
        changeRef: false,
        isSale: false,
        saleLimit: 0,
        hits: 0,
        unics: 0,
        filterIds: [],
        note: 'Резервный аут схемы',
      },
      {
        id: 5,
        schemaId: 2,
        url: 'https://example.com/search-landing?q={{key}}',
        active: true,
        upbotDisabled: false,
        geo: 'ALL',
        isParam: true,
        emptyRef: '',
        reserved: false,
        redirType: 'META',
        exitOut: false,
        weight: 100,
        changeRef: false,
        isSale: true,
        saleLimit: 1000,
        hits: 0,
        unics: 0,
        filterIds: [1, 2],
        note: 'Только с реферером, лимит 1000 уников',
      },
    ],
    filters: [
      {
        id: 1,
        name: 'Только с реферером',
        type: 'ref_pres',
        cond: '',
        act: 'allow',
        active: true,
      },
      {
        id: 2,
        name: 'Из поисковых систем',
        type: 'ref_cont',
        cond: '*google.*',
        act: 'allow',
        active: false,
      },
      {
        id: 3,
        name: 'Блок ботов по User-Agent',
        type: 'ua_cont',
        cond: '*bot*',
        act: 'block',
        active: true,
      },
    ],
    stats: [],
    keywords: {},
    referers: {},
    settings: {
      reservedUrl: 'https://example.com/',
      reservedSendParam: true,
      noGeoIp: 'allow',
      geoIpMode: 'auto',
      userUnicTime: 86400,
      noCookiesBot: false,
      noCookiesBotUrl: 'https://example.com/',
      botIsStats: true,
      timeOffset: 3,
      statsRowsPerPage: 50,
      ppcKeys: legacyKeys,
    },
    lastUptimeRun: null,
    outApiSync: null,
  };
}

export function initStore(rootDir: string): TdsDatabase {
  defaultRootDir = rootDir;
  const seedFilePath = path.join(rootDir, 'data', 'tds-store.json');
  const isVercel = Boolean(process.env.VERCEL);
  const pgActive = isPostgresEnabled();
  ppcKeysFileCount = readPpcKeysFile(rootDir).length;

  if (pgActive) {
    // Load initial seed snapshot in memory synchronously; real data syncs lazily on first request.
    if (fs.existsSync(seedFilePath)) {
      try {
        const raw = fs.readFileSync(seedFilePath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<TdsDatabase>;
        const fallback = createInitialDb(rootDir);
        cachedDb = {
          ...fallback,
          ...parsed,
          adminPasswordHash: null,
          settings: { ...fallback.settings, ...(parsed.settings || {}) },
          schemas: Array.isArray(parsed.schemas) ? parsed.schemas : fallback.schemas,
          outs: Array.isArray(parsed.outs) ? parsed.outs : fallback.outs,
          filters: Array.isArray(parsed.filters) ? parsed.filters : fallback.filters,
          stats: [],
          keywords: {},
          referers: {},
        };
        return cachedDb;
      } catch {
        // Fall through to clean defaults
      }
    }
    cachedDb = createInitialDb(rootDir);
    return cachedDb;
  }

  const dataDir = isVercel ? path.join(os.tmpdir(), 'simpletds-data') : path.join(rootDir, 'data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  storeFilePath = path.join(dataDir, 'tds-store.json');

  const sourcePath = fs.existsSync(storeFilePath)
    ? storeFilePath
    : isVercel && fs.existsSync(seedFilePath)
      ? seedFilePath
      : null;

  if (sourcePath) {
    try {
      const raw = fs.readFileSync(sourcePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<TdsDatabase>;
      const fallback = createInitialDb(rootDir);
      cachedDb = {
        ...fallback,
        ...parsed,
        settings: {
          ...fallback.settings,
          ...(parsed.settings || {}),
        },
        schemas: Array.isArray(parsed.schemas) ? parsed.schemas : fallback.schemas,
        outs: Array.isArray(parsed.outs) ? parsed.outs : fallback.outs,
        filters: Array.isArray(parsed.filters) ? parsed.filters : fallback.filters,
        stats: Array.isArray(parsed.stats) ? parsed.stats : [],
        keywords: parsed.keywords && typeof parsed.keywords === 'object' ? parsed.keywords : {},
        referers: parsed.referers && typeof parsed.referers === 'object' ? parsed.referers : {},
        outApiSync: parsed.outApiSync && typeof parsed.outApiSync === 'object' ? parsed.outApiSync : null,
      };
      if (sourcePath !== storeFilePath) {
        saveStoreNow();
      }
      return cachedDb;
    } catch {
      cachedDb = createInitialDb(rootDir);
      saveStoreNow();
      return cachedDb;
    }
  }

  cachedDb = createInitialDb(rootDir);
  saveStoreNow();
  return cachedDb;
}

let sessionSecretSynced = false;

export async function syncStoreIfPostgres(): Promise<void> {
  if (!isPostgresEnabled()) return;
  const seed = cachedDb || createInitialDb(defaultRootDir || process.cwd());
  cachedDb = await pgLoadFullDb(seed);
  if (!sessionSecretSynced && !(process.env.TDS_SESSION_SECRET || '').trim()) {
    const sharedSecret = await pgGetOrCreateSessionSecret();
    setRuntimeSessionSecret(sharedSecret);
    sessionSecretSynced = true;
  }
}

export function getDb(): TdsDatabase {
  if (!cachedDb) {
    throw new Error('Store not initialized');
  }
  return cachedDb;
}

export function saveStoreNow(): void {
  if (isPostgresEnabled()) return;
  if (!cachedDb || !storeFilePath) return;
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  const tmpPath = `${storeFilePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(cachedDb, null, 2), 'utf8');
  fs.renameSync(tmpPath, storeFilePath);
}

export function scheduleSave(): void {
  if (isPostgresEnabled()) return;
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      saveStoreNow();
    } catch {
      // Keep running in memory if transient disk write fails
    }
  }, 400);
}

export function recordStatEntry(entry: Omit<TdsStatEntry, 'id'>): TdsStatEntry {
  const db = getDb();
  const item: TdsStatEntry = {
    ...entry,
    id: db.nextStatId++,
  };
  db.stats.push(item);
  if (db.stats.length > MAX_STATS_ROWS) {
    db.stats.splice(0, db.stats.length - MAX_STATS_ROWS);
  }

  if (entry.keyword) {
    const key = entry.keyword.toLowerCase().slice(0, 120);
    const existing = db.keywords[key];
    if (existing) {
      existing.count += 1;
      existing.lastSeen = entry.dt;
    } else if (Object.keys(db.keywords).length < MAX_AGG_KEYS) {
      db.keywords[key] = { keyword: entry.keyword.slice(0, 120), count: 1, lastSeen: entry.dt };
    }
  }

  if (entry.ref) {
    const refKey = entry.ref.slice(0, 200);
    const existing = db.referers[refKey];
    if (existing) {
      existing.count += 1;
      existing.lastSeen = entry.dt;
    } else if (Object.keys(db.referers).length < MAX_AGG_KEYS) {
      db.referers[refKey] = { referer: refKey, count: 1, lastSeen: entry.dt };
    }
  }

  scheduleSave();
  return item;
}

export async function seedDemoTrafficAsync(): Promise<number> {
  const db = getDb();
  const sampleCountries = ['RU', 'RU', 'RU', 'DE', 'US', 'UA', 'KZ', 'BY', 'GB', 'NL', 'PL'];
  const sampleRefs = [
    'https://www.google.com/search?q=analytics+traffic',
    'https://yandex.ru/search/?text=%D0%B0%D0%BD%D0%B0%D0%BB%D0%B8%D1%82%D0%B8%D0%BA%D0%B0+%D1%82%D1%80%D0%B0%D1%84%D0%B8%D0%BA%D0%B0',
    'https://www.google.com/search?q=tds+routing+rules',
    'https://www.bing.com/search?q=geo+redirect+script',
    'https://t.me/channel_demo',
    '',
  ];
  const sampleUas = [
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36',
    'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
  ];
  const sampleIps: Record<string, string> = {
    RU: '95.165.12.',
    DE: '185.12.44.',
    US: '198.51.100.',
    UA: '91.202.128.',
    KZ: '89.218.23.',
    BY: '178.124.15.',
    GB: '81.149.22.',
    NL: '145.131.8.',
    PL: '83.24.11.',
  };

  const activeOuts = db.outs.filter((o) => !o.exitOut && !o.reserved);
  const fallbackSchemaId = db.schemas[0]?.id || 1;
  const entries: Array<Omit<TdsStatEntry, 'id'>> = [];
  const outIncrements = new Map<number, { hits: number; unics: number }>();

  for (let daysAgo = 13; daysAgo >= 0; daysAgo--) {
    const countForDay = 12 + Math.floor(Math.random() * 18);
    for (let i = 0; i < countForDay; i++) {
      const d = new Date(Date.now() - daysAgo * 86400000 - Math.floor(Math.random() * 82000000));
      const country = sampleCountries[Math.floor(Math.random() * sampleCountries.length)];
      const ref = sampleRefs[Math.floor(Math.random() * sampleRefs.length)];
      const ua = sampleUas[Math.random() < 0.08 ? 3 : Math.floor(Math.random() * 3)];
      const isBot = /bot/i.test(ua);
      const isUnic = !isBot && Math.random() < 0.72;
      const out = activeOuts.length > 0 ? activeOuts[Math.floor(Math.random() * activeOuts.length)] : null;
      const sid = out ? out.schemaId : fallbackSchemaId;
      const oid = out ? out.id : 0;

      let se = '';
      let keyword = '';
      if (ref.includes('google.com')) {
        se = 'Google';
        const m = /[?&]q=([^&]+)/.exec(ref);
        keyword = m ? decodeURIComponent(m[1]).replace(/\+/g, ' ') : '';
      } else if (ref.includes('yandex.ru')) {
        se = 'Yandex';
        const m = /[?&]text=([^&]+)/.exec(ref);
        keyword = m ? decodeURIComponent(m[1]).replace(/\+/g, ' ') : '';
      } else if (ref.includes('bing.com')) {
        se = 'Bing';
        const m = /[?&]q=([^&]+)/.exec(ref);
        keyword = m ? decodeURIComponent(m[1]).replace(/\+/g, ' ') : '';
      }

      const ipPrefix = sampleIps[country] || '203.0.113.';
      const ip = `${ipPrefix}${10 + Math.floor(Math.random() * 230)}`;

      if (out && !isBot) {
        out.hits += 1;
        if (isUnic) out.unics += 1;
        const inc = outIncrements.get(out.id) || { hits: 0, unics: 0 };
        inc.hits += 1;
        if (isUnic) inc.unics += 1;
        outIncrements.set(out.id, inc);
      }

      const entry: Omit<TdsStatEntry, 'id'> = {
        dt: d.toISOString(),
        sid,
        oid,
        country,
        ip,
        ref,
        refref: ref,
        ua,
        se,
        keyword,
        outUrl: out ? out.url.replace(/\{\{key\}\}/g, encodeURIComponent(keyword)) : db.settings.reservedUrl,
        isUnic,
        isBot,
        redirType: out ? out.redirType : 'location',
      };
      entries.push(entry);
      if (!isPostgresEnabled()) {
        recordStatEntry(entry);
      }
    }
  }

  if (isPostgresEnabled()) {
    await pgBulkSeedTraffic(entries, outIncrements);
  } else {
    saveStoreNow();
  }
  return entries.length;
}
