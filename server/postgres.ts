import crypto from 'node:crypto';
import pg from 'pg';
import type {
  FilterAction,
  FilterType,
  OutApiSyncConfig,
  RedirectType,
  TdsFilter,
  TdsKeywordEntry,
  TdsOut,
  TdsRefererEntry,
  TdsSchema,
  TdsSettings,
  TdsStatEntry,
  UptimeRunSummary,
} from '../src/types/tds.ts';
import type { TdsDatabase } from './store.ts';

const { Pool } = pg;

const MAX_STATS_ROWS = 5000;
const MAX_AGG_KEYS = 2000;

let pool: pg.Pool | null = null;
let schemaReadyPromise: Promise<void> | null = null;
let warnedUnsupportedScheme = false;

export function getPostgresUrl(): string | null {
  const candidates = [
    process.env.DATABASE_URL_POOLED,
    process.env.DATABASE_URL,
    process.env.POSTGRES_URL,
    process.env.POSTGRES_PRISMA_URL,
    process.env.DATABASE_URL_UNPOOLED,
    process.env.POSTGRES_URL_NON_POOLING,
  ];
  for (const raw of candidates) {
    const trimmed = (raw || '').trim();
    if (!trimmed) continue;
    if (/^postgres(ql)?:\/\//i.test(trimmed)) {
      return trimmed;
    }
    if (!warnedUnsupportedScheme && /^prisma\+postgres:\/\//i.test(trimmed)) {
      warnedUnsupportedScheme = true;
      console.warn(
        '[SimpleTDS] Ignoring prisma+postgres:// URL; connect a standard PostgreSQL URL (e.g., Neon DATABASE_URL).',
      );
    }
  }
  return null;
}

function getDirectPostgresUrl(): string | null {
  const candidates = [
    process.env.DATABASE_URL_UNPOOLED,
    process.env.POSTGRES_URL_NON_POOLING,
    process.env.DATABASE_URL,
    process.env.POSTGRES_URL,
    process.env.DATABASE_URL_POOLED,
    process.env.POSTGRES_PRISMA_URL,
  ];
  for (const raw of candidates) {
    const trimmed = (raw || '').trim();
    if (trimmed && /^postgres(ql)?:\/\//i.test(trimmed)) {
      return trimmed;
    }
  }
  return null;
}

export function isPostgresEnabled(): boolean {
  return getPostgresUrl() !== null;
}

function buildClientSslConfig(connectionString: string): { ssl?: { rejectUnauthorized: boolean } } {
  const isLocal = /@(localhost|127\.0\.0\.1)(:|\/|$)/i.test(connectionString);
  const hasExplicitSslMode = /[?&]sslmode=/i.test(connectionString);
  if (isLocal || hasExplicitSslMode) return {};
  return { ssl: { rejectUnauthorized: true } };
}

function getPool(): pg.Pool {
  if (pool) return pool;
  const connectionString = getPostgresUrl();
  if (!connectionString) {
    throw new Error('PostgreSQL connection URL is not configured');
  }

  pool = new Pool({
    connectionString,
    max: process.env.VERCEL ? 3 : 10,
    idleTimeoutMillis: 15000,
    connectionTimeoutMillis: 15000,
    ...buildClientSslConfig(connectionString),
  });
  // Prevent unhandled error crashes when serverless Postgres drops an idle connection during scale-to-zero
  pool.on('error', (err) => {
    console.error('[SimpleTDS][DB] Idle pool error:', err instanceof Error ? err.message : String(err));
  });
  return pool;
}

function wrapDbError(context: string, err: unknown): Error {
  const code = err && typeof err === 'object' && 'code' in err ? String((err as { code: unknown }).code) : '';
  const msg = err instanceof Error ? err.message : String(err);
  console.error(`[SimpleTDS][DB] ${context}${code ? ` [${code}]` : ''}:`, msg);
  return new Error('Ошибка базы данных. Попробуйте позже.', { cause: err });
}

const SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS tds_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS tds_schemas (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS tds_filters (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    type TEXT NOT NULL,
    cond TEXT NOT NULL DEFAULT '',
    act TEXT NOT NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE
  )`,
  `CREATE TABLE IF NOT EXISTS tds_outs (
    id SERIAL PRIMARY KEY,
    schema_id INTEGER NOT NULL REFERENCES tds_schemas(id) ON DELETE CASCADE,
    url TEXT NOT NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    upbot_disabled BOOLEAN NOT NULL DEFAULT FALSE,
    geo TEXT NOT NULL DEFAULT 'ALL',
    is_param BOOLEAN NOT NULL DEFAULT TRUE,
    empty_ref TEXT NOT NULL DEFAULT '',
    reserved BOOLEAN NOT NULL DEFAULT FALSE,
    redir_type TEXT NOT NULL DEFAULT 'location',
    exit_out BOOLEAN NOT NULL DEFAULT FALSE,
    weight INTEGER NOT NULL DEFAULT 100,
    change_ref BOOLEAN NOT NULL DEFAULT FALSE,
    is_sale BOOLEAN NOT NULL DEFAULT FALSE,
    sale_limit INTEGER NOT NULL DEFAULT 0,
    hits INTEGER NOT NULL DEFAULT 0,
    unics INTEGER NOT NULL DEFAULT 0,
    filter_ids INTEGER[] NOT NULL DEFAULT '{}',
    note TEXT NOT NULL DEFAULT '',
    last_check_status INTEGER,
    last_check_latency_ms INTEGER,
    last_check_at TIMESTAMPTZ,
    last_check_error TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS tds_stats (
    id SERIAL PRIMARY KEY,
    dt TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    sid INTEGER NOT NULL,
    oid INTEGER NOT NULL,
    country TEXT NOT NULL DEFAULT 'XX',
    ip TEXT NOT NULL DEFAULT '',
    ref TEXT NOT NULL DEFAULT '',
    refref TEXT NOT NULL DEFAULT '',
    ua TEXT NOT NULL DEFAULT '',
    se TEXT NOT NULL DEFAULT '',
    keyword TEXT NOT NULL DEFAULT '',
    out_url TEXT NOT NULL DEFAULT '',
    is_unic BOOLEAN NOT NULL DEFAULT FALSE,
    is_bot BOOLEAN NOT NULL DEFAULT FALSE,
    redir_type TEXT NOT NULL DEFAULT 'location'
  )`,
  `CREATE INDEX IF NOT EXISTS idx_tds_stats_dt ON tds_stats(dt DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_tds_stats_sid ON tds_stats(sid)`,
  `CREATE TABLE IF NOT EXISTS tds_keywords (
    key TEXT PRIMARY KEY,
    keyword TEXT NOT NULL,
    count INTEGER NOT NULL DEFAULT 1,
    last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS tds_referers (
    key TEXT PRIMARY KEY,
    referer TEXT NOT NULL,
    count INTEGER NOT NULL DEFAULT 1,
    last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
];

async function syncSerialSequence(client: pg.ClientBase, table: string): Promise<void> {
  const allowed = new Set(['tds_schemas', 'tds_filters', 'tds_outs', 'tds_stats']);
  if (!allowed.has(table)) return;
  await client.query(
    `SELECT setval(pg_get_serial_sequence($1, 'id'), COALESCE((SELECT MAX(id) FROM ${table}), 1), (SELECT COUNT(*) > 0 FROM ${table}))`,
    [table],
  );
}

export async function ensurePostgresSchema(getSeedDb: () => TdsDatabase): Promise<void> {
  if (schemaReadyPromise) return schemaReadyPromise;

  schemaReadyPromise = (async () => {
    const directUrl = getDirectPostgresUrl();
    const pooledUrl = getPostgresUrl();
    const useDedicatedDirect = Boolean(directUrl && directUrl !== pooledUrl);

    let directClient: pg.Client | null = null;
    let pooledClient: pg.PoolClient | null = null;
    let client: pg.ClientBase;

    try {
      if (useDedicatedDirect && directUrl) {
        directClient = new pg.Client({
          connectionString: directUrl,
          connectionTimeoutMillis: 15000,
          ...buildClientSslConfig(directUrl),
        });
        await directClient.connect();
        client = directClient;
      } else {
        pooledClient = await getPool().connect();
        client = pooledClient;
      }

      // Execute DDL statements individually for compatibility with PgBouncer / Prisma Postgres poolers
      for (const stmt of SCHEMA_STATEMENTS) {
        await client.query(stmt);
      }

      const seededRes = await client.query<{ value: string }>(
        `SELECT value FROM tds_meta WHERE key = $1`,
        ['seeded'],
      );
      if (seededRes.rows.length === 0) {
        const seed = getSeedDb();
        await client.query('BEGIN');
        try {
          for (const sc of seed.schemas) {
            await client.query(
              `INSERT INTO tds_schemas (id, name, created_at) VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING`,
              [sc.id, sc.name, sc.createdAt],
            );
          }
          for (const f of seed.filters) {
            await client.query(
              `INSERT INTO tds_filters (id, name, type, cond, act, active) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (id) DO NOTHING`,
              [f.id, f.name, f.type, f.cond, f.act, f.active],
            );
          }
          for (const o of seed.outs) {
            await client.query(
              `INSERT INTO tds_outs (
                id, schema_id, url, active, upbot_disabled, geo, is_param, empty_ref,
                reserved, redir_type, exit_out, weight, change_ref, is_sale, sale_limit,
                hits, unics, filter_ids, note
              ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
              ON CONFLICT (id) DO NOTHING`,
              [
                o.id,
                o.schemaId,
                o.url,
                o.active,
                o.upbotDisabled,
                o.geo,
                o.isParam,
                o.emptyRef,
                o.reserved,
                o.redirType,
                o.exitOut,
                o.weight,
                o.changeRef,
                o.isSale,
                o.saleLimit,
                o.hits,
                o.unics,
                o.filterIds,
                o.note,
              ],
            );
          }
          await client.query(
            `INSERT INTO tds_meta (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
            ['settings', JSON.stringify(seed.settings)],
          );
          await client.query(
            `INSERT INTO tds_meta (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING`,
            ['seeded', 'true'],
          );
          await syncSerialSequence(client, 'tds_schemas');
          await syncSerialSequence(client, 'tds_filters');
          await syncSerialSequence(client, 'tds_outs');
          await syncSerialSequence(client, 'tds_stats');
          await client.query('COMMIT');
        } catch (err) {
          await client.query('ROLLBACK');
          throw err;
        }
      }
    } catch (err) {
      schemaReadyPromise = null;
      throw wrapDbError('ensurePostgresSchema', err);
    } finally {
      if (directClient) {
        await directClient.end().catch(() => {});
      }
      if (pooledClient) {
        pooledClient.release();
      }
    }
  })();

  return schemaReadyPromise;
}

function mapOutRow(r: Record<string, unknown>): TdsOut {
  return {
    id: Number(r.id),
    schemaId: Number(r.schema_id),
    url: String(r.url),
    active: Boolean(r.active),
    upbotDisabled: Boolean(r.upbot_disabled),
    geo: String(r.geo || 'ALL'),
    isParam: Boolean(r.is_param),
    emptyRef: String(r.empty_ref || ''),
    reserved: Boolean(r.reserved),
    redirType: String(r.redir_type || 'location') as RedirectType,
    exitOut: Boolean(r.exit_out),
    weight: Number(r.weight) || 100,
    changeRef: Boolean(r.change_ref),
    isSale: Boolean(r.is_sale),
    saleLimit: Number(r.sale_limit) || 0,
    hits: Number(r.hits) || 0,
    unics: Number(r.unics) || 0,
    filterIds: Array.isArray(r.filter_ids) ? r.filter_ids.map((x) => Number(x)).filter((n) => Number.isFinite(n)) : [],
    note: String(r.note || ''),
    ...(r.last_check_status !== null && r.last_check_status !== undefined
      ? { lastCheckStatus: Number(r.last_check_status) }
      : { lastCheckStatus: null }),
    ...(r.last_check_latency_ms !== null && r.last_check_latency_ms !== undefined
      ? { lastCheckLatencyMs: Number(r.last_check_latency_ms) }
      : { lastCheckLatencyMs: null }),
    ...(r.last_check_at ? { lastCheckAt: new Date(String(r.last_check_at)).toISOString() } : {}),
    ...(r.last_check_error !== undefined
      ? { lastCheckError: r.last_check_error === null ? null : String(r.last_check_error) }
      : {}),
  };
}

export async function pgLoadFullDb(defaultDb: TdsDatabase): Promise<TdsDatabase> {
  let client: pg.PoolClient | null = null;
  try {
    await ensurePostgresSchema(() => defaultDb);
    client = await getPool().connect();

    const metaRes = await client.query<{ key: string; value: string }>(`SELECT key, value FROM tds_meta`);
    const schemasRes = await client.query<{ id: number; name: string; created_at: Date }>(
      `SELECT id, name, created_at FROM tds_schemas ORDER BY id ASC`,
    );
    const outsRes = await client.query<Record<string, unknown>>(`SELECT * FROM tds_outs ORDER BY id ASC`);
    const filtersRes = await client.query<Record<string, unknown>>(
      `SELECT id, name, type, cond, act, active FROM tds_filters ORDER BY id ASC`,
    );
    const statsRes = await client.query<Record<string, unknown>>(
      `SELECT * FROM (SELECT * FROM tds_stats ORDER BY id DESC LIMIT $1) sub ORDER BY id ASC`,
      [MAX_STATS_ROWS],
    );
    const kwRes = await client.query<{ key: string; keyword: string; count: number; last_seen: Date }>(
      `SELECT key, keyword, count, last_seen FROM tds_keywords ORDER BY count DESC LIMIT $1`,
      [MAX_AGG_KEYS],
    );
    const refRes = await client.query<{ key: string; referer: string; count: number; last_seen: Date }>(
      `SELECT key, referer, count, last_seen FROM tds_referers ORDER BY count DESC LIMIT $1`,
      [MAX_AGG_KEYS],
    );

    const meta = new Map(metaRes.rows.map((r) => [r.key, r.value]));
    let settings: TdsSettings = { ...defaultDb.settings };
    const settingsRaw = meta.get('settings');
    if (settingsRaw) {
      try {
        settings = { ...defaultDb.settings, ...(JSON.parse(settingsRaw) as Partial<TdsSettings>) };
      } catch {
        // Keep default settings if stored JSON is invalid
      }
    }

    let lastUptimeRun: UptimeRunSummary | null = null;
    const uptimeRaw = meta.get('last_uptime_run');
    if (uptimeRaw) {
      try {
        lastUptimeRun = JSON.parse(uptimeRaw) as UptimeRunSummary;
      } catch {
        lastUptimeRun = null;
      }
    }

    let outApiSync: OutApiSyncConfig | null = null;
    const apiSyncRaw = meta.get('out_api_sync');
    if (apiSyncRaw) {
      try {
        const parsed = JSON.parse(apiSyncRaw) as OutApiSyncConfig;
        if (parsed && typeof parsed === 'object') {
          outApiSync = parsed;
        }
      } catch {
        outApiSync = null;
      }
    }

    const schemas: TdsSchema[] = schemasRes.rows.map((r) => ({
      id: Number(r.id),
      name: String(r.name),
      createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
    }));

    const outs: TdsOut[] = outsRes.rows.map(mapOutRow);

    const filters: TdsFilter[] = filtersRes.rows.map((r) => ({
      id: Number(r.id),
      name: String(r.name),
      type: String(r.type) as FilterType,
      cond: String(r.cond || ''),
      act: String(r.act) as FilterAction,
      active: Boolean(r.active),
    }));

    const stats: TdsStatEntry[] = statsRes.rows.map((r) => ({
      id: Number(r.id),
      dt: r.dt instanceof Date ? r.dt.toISOString() : String(r.dt),
      sid: Number(r.sid),
      oid: Number(r.oid),
      country: String(r.country || 'XX'),
      ip: String(r.ip || ''),
      ref: String(r.ref || ''),
      refref: String(r.refref || ''),
      ua: String(r.ua || ''),
      se: String(r.se || ''),
      keyword: String(r.keyword || ''),
      outUrl: String(r.out_url || ''),
      isUnic: Boolean(r.is_unic),
      isBot: Boolean(r.is_bot),
      redirType: String(r.redir_type || 'location') as RedirectType,
    }));

    const keywords: Record<string, TdsKeywordEntry> = {};
    for (const r of kwRes.rows) {
      keywords[r.key] = {
        keyword: r.keyword,
        count: Number(r.count),
        lastSeen: r.last_seen instanceof Date ? r.last_seen.toISOString() : String(r.last_seen),
      };
    }

    const referers: Record<string, TdsRefererEntry> = {};
    for (const r of refRes.rows) {
      referers[r.key] = {
        referer: r.referer,
        count: Number(r.count),
        lastSeen: r.last_seen instanceof Date ? r.last_seen.toISOString() : String(r.last_seen),
      };
    }

    return {
      adminPasswordHash: meta.get('admin_password_hash') || null,
      nextSchemaId: Math.max(1, ...schemas.map((s) => s.id + 1)),
      nextOutId: Math.max(1, ...outs.map((o) => o.id + 1)),
      nextFilterId: Math.max(1, ...filters.map((f) => f.id + 1)),
      nextStatId: Math.max(1, ...stats.map((s) => s.id + 1)),
      schemas,
      outs,
      filters,
      stats,
      keywords,
      referers,
      settings,
      lastUptimeRun,
      outApiSync,
    };
  } catch (err) {
    throw wrapDbError('pgLoadFullDb', err);
  } finally {
    if (client) client.release();
  }
}

export async function pgSetMeta(key: string, value: string): Promise<void> {
  try {
    await getPool().query(
      `INSERT INTO tds_meta (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
      [key, value],
    );
  } catch (err) {
    throw wrapDbError(`pgSetMeta(${key})`, err);
  }
}

export async function pgClaimAdminPassword(hash: string): Promise<boolean> {
  try {
    const res = await getPool().query(
      `INSERT INTO tds_meta (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING`,
      ['admin_password_hash', hash],
    );
    return (res.rowCount || 0) > 0;
  } catch (err) {
    throw wrapDbError('pgClaimAdminPassword', err);
  }
}

export async function pgGetOrCreateSessionSecret(): Promise<string> {
  try {
    const candidate = crypto.randomBytes(32).toString('hex');
    await getPool().query(
      `INSERT INTO tds_meta (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING`,
      ['session_secret', candidate],
    );
    const res = await getPool().query<{ value: string }>(
      `SELECT value FROM tds_meta WHERE key = $1`,
      ['session_secret'],
    );
    return res.rows[0]?.value || candidate;
  } catch (err) {
    throw wrapDbError('pgGetOrCreateSessionSecret', err);
  }
}

export async function pgCreateSchema(name: string): Promise<TdsSchema> {
  try {
    const res = await getPool().query<{ id: number; name: string; created_at: Date }>(
      `INSERT INTO tds_schemas (name) VALUES ($1) RETURNING id, name, created_at`,
      [name],
    );
    const r = res.rows[0];
    return { id: Number(r.id), name: r.name, createdAt: r.created_at.toISOString() };
  } catch (err) {
    throw wrapDbError('pgCreateSchema', err);
  }
}

export async function pgUpdateSchema(id: number, name: string): Promise<TdsSchema | null> {
  try {
    const res = await getPool().query<{ id: number; name: string; created_at: Date }>(
      `UPDATE tds_schemas SET name = $1 WHERE id = $2 RETURNING id, name, created_at`,
      [name, id],
    );
    if (res.rows.length === 0) return null;
    const r = res.rows[0];
    return { id: Number(r.id), name: r.name, createdAt: r.created_at.toISOString() };
  } catch (err) {
    throw wrapDbError('pgUpdateSchema', err);
  }
}

export async function pgDeleteSchema(id: number): Promise<boolean> {
  try {
    const res = await getPool().query(`DELETE FROM tds_schemas WHERE id = $1`, [id]);
    return (res.rowCount || 0) > 0;
  } catch (err) {
    throw wrapDbError('pgDeleteSchema', err);
  }
}

export async function pgCreateOut(data: Omit<TdsOut, 'id'>): Promise<TdsOut> {
  try {
    const res = await getPool().query<Record<string, unknown>>(
      `INSERT INTO tds_outs (
        schema_id, url, active, upbot_disabled, geo, is_param, empty_ref,
        reserved, redir_type, exit_out, weight, change_ref, is_sale, sale_limit,
        hits, unics, filter_ids, note
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
      RETURNING *`,
      [
        data.schemaId,
        data.url,
        data.active,
        data.upbotDisabled,
        data.geo,
        data.isParam,
        data.emptyRef,
        data.reserved,
        data.redirType,
        data.exitOut,
        data.weight,
        data.changeRef,
        data.isSale,
        data.saleLimit,
        data.hits,
        data.unics,
        data.filterIds,
        data.note,
      ],
    );
    return mapOutRow(res.rows[0]);
  } catch (err) {
    throw wrapDbError('pgCreateOut', err);
  }
}

export async function pgUpdateOut(out: TdsOut): Promise<TdsOut | null> {
  try {
    const res = await getPool().query<Record<string, unknown>>(
      `UPDATE tds_outs SET
        schema_id = $1,
        url = $2,
        active = $3,
        upbot_disabled = $4,
        geo = $5,
        is_param = $6,
        empty_ref = $7,
        reserved = $8,
        redir_type = $9,
        exit_out = $10,
        weight = $11,
        change_ref = $12,
        is_sale = $13,
        sale_limit = $14,
        hits = $15,
        unics = $16,
        filter_ids = $17,
        note = $18,
        last_check_status = $19,
        last_check_latency_ms = $20,
        last_check_at = $21,
        last_check_error = $22
      WHERE id = $23
      RETURNING *`,
      [
        out.schemaId,
        out.url,
        out.active,
        out.upbotDisabled,
        out.geo,
        out.isParam,
        out.emptyRef,
        out.reserved,
        out.redirType,
        out.exitOut,
        out.weight,
        out.changeRef,
        out.isSale,
        out.saleLimit,
        out.hits,
        out.unics,
        out.filterIds,
        out.note,
        out.lastCheckStatus ?? null,
        out.lastCheckLatencyMs ?? null,
        out.lastCheckAt ?? null,
        out.lastCheckError ?? null,
        out.id,
      ],
    );
    if (res.rows.length === 0) return null;
    return mapOutRow(res.rows[0]);
  } catch (err) {
    throw wrapDbError('pgUpdateOut', err);
  }
}

export async function pgDeleteOut(id: number): Promise<boolean> {
  try {
    const res = await getPool().query(`DELETE FROM tds_outs WHERE id = $1`, [id]);
    return (res.rowCount || 0) > 0;
  } catch (err) {
    throw wrapDbError('pgDeleteOut', err);
  }
}

export async function pgCreateFilter(data: Omit<TdsFilter, 'id'>): Promise<TdsFilter> {
  try {
    const res = await getPool().query<Record<string, unknown>>(
      `INSERT INTO tds_filters (name, type, cond, act, active) VALUES ($1, $2, $3, $4, $5) RETURNING id, name, type, cond, act, active`,
      [data.name, data.type, data.cond, data.act, data.active],
    );
    const r = res.rows[0];
    return {
      id: Number(r.id),
      name: String(r.name),
      type: String(r.type) as FilterType,
      cond: String(r.cond || ''),
      act: String(r.act) as FilterAction,
      active: Boolean(r.active),
    };
  } catch (err) {
    throw wrapDbError('pgCreateFilter', err);
  }
}

export async function pgUpdateFilter(filter: TdsFilter): Promise<TdsFilter | null> {
  try {
    const res = await getPool().query<Record<string, unknown>>(
      `UPDATE tds_filters SET name = $1, type = $2, cond = $3, act = $4, active = $5 WHERE id = $6 RETURNING id, name, type, cond, act, active`,
      [filter.name, filter.type, filter.cond, filter.act, filter.active, filter.id],
    );
    if (res.rows.length === 0) return null;
    const r = res.rows[0];
    return {
      id: Number(r.id),
      name: String(r.name),
      type: String(r.type) as FilterType,
      cond: String(r.cond || ''),
      act: String(r.act) as FilterAction,
      active: Boolean(r.active),
    };
  } catch (err) {
    throw wrapDbError('pgUpdateFilter', err);
  }
}

export async function pgDeleteFilter(id: number): Promise<boolean> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const res = await client.query(`DELETE FROM tds_filters WHERE id = $1`, [id]);
    await client.query(`UPDATE tds_outs SET filter_ids = array_remove(filter_ids, $1) WHERE $1 = ANY(filter_ids)`, [id]);
    await client.query('COMMIT');
    return (res.rowCount || 0) > 0;
  } catch (err) {
    await client.query('ROLLBACK');
    throw wrapDbError('pgDeleteFilter', err);
  } finally {
    client.release();
  }
}

export async function pgRecordTrafficHit(params: {
  selectedOutId: number | null;
  incrementUnic: boolean;
  statEntry: Omit<TdsStatEntry, 'id'> | null;
}): Promise<void> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');

    if (params.selectedOutId) {
      await client.query(
        `UPDATE tds_outs
         SET hits = hits + 1,
             unics = unics + $1,
             active = CASE WHEN is_sale AND sale_limit > 0 AND (unics + $1) >= sale_limit THEN FALSE ELSE active END
         WHERE id = $2`,
        [params.incrementUnic ? 1 : 0, params.selectedOutId],
      );
    }

    if (params.statEntry) {
      const s = params.statEntry;
      await client.query(
        `INSERT INTO tds_stats (dt, sid, oid, country, ip, ref, refref, ua, se, keyword, out_url, is_unic, is_bot, redir_type)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
        [
          s.dt,
          s.sid,
          s.oid,
          s.country,
          s.ip,
          s.ref,
          s.refref,
          s.ua,
          s.se,
          s.keyword,
          s.outUrl,
          s.isUnic,
          s.isBot,
          s.redirType,
        ],
      );

      if (s.keyword) {
        const key = s.keyword.toLowerCase().slice(0, 120);
        const kw = s.keyword.slice(0, 120);
        await client.query(
          `INSERT INTO tds_keywords (key, keyword, count, last_seen)
           VALUES ($1, $2, 1, $3)
           ON CONFLICT (key) DO UPDATE SET count = tds_keywords.count + 1, last_seen = EXCLUDED.last_seen`,
          [key, kw, s.dt],
        );
      }

      if (s.ref) {
        const refKey = s.ref.slice(0, 200);
        await client.query(
          `INSERT INTO tds_referers (key, referer, count, last_seen)
           VALUES ($1, $2, 1, $3)
           ON CONFLICT (key) DO UPDATE SET count = tds_referers.count + 1, last_seen = EXCLUDED.last_seen`,
          [refKey, refKey, s.dt],
        );
      }
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw wrapDbError('pgRecordTrafficHit', err);
  } finally {
    client.release();
  }
}

export async function pgClearStats(): Promise<void> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    await client.query(`DELETE FROM tds_stats`);
    await client.query(`UPDATE tds_outs SET hits = 0, unics = 0`);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw wrapDbError('pgClearStats', err);
  } finally {
    client.release();
  }
}

export async function pgClearKeywords(): Promise<void> {
  try {
    await getPool().query(`DELETE FROM tds_keywords`);
  } catch (err) {
    throw wrapDbError('pgClearKeywords', err);
  }
}

export async function pgClearReferers(): Promise<void> {
  try {
    await getPool().query(`DELETE FROM tds_referers`);
  } catch (err) {
    throw wrapDbError('pgClearReferers', err);
  }
}

export async function pgSaveUptimeResults(outs: TdsOut[], summary: UptimeRunSummary): Promise<void> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    for (const o of outs) {
      await client.query(
        `UPDATE tds_outs
         SET active = $1,
             upbot_disabled = $2,
             last_check_status = $3,
             last_check_latency_ms = $4,
             last_check_at = $5,
             last_check_error = $6
         WHERE id = $7`,
        [
          o.active,
          o.upbotDisabled,
          o.lastCheckStatus ?? null,
          o.lastCheckLatencyMs ?? null,
          o.lastCheckAt ?? null,
          o.lastCheckError ?? null,
          o.id,
        ],
      );
    }
    await client.query(
      `INSERT INTO tds_meta (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
      ['last_uptime_run', JSON.stringify(summary)],
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw wrapDbError('pgSaveUptimeResults', err);
  } finally {
    client.release();
  }
}

export async function pgBulkSeedTraffic(
  entries: Array<Omit<TdsStatEntry, 'id'>>,
  outIncrements: Map<number, { hits: number; unics: number }>,
): Promise<void> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    for (const [outId, inc] of outIncrements.entries()) {
      await client.query(
        `UPDATE tds_outs SET hits = hits + $1, unics = unics + $2 WHERE id = $3`,
        [inc.hits, inc.unics, outId],
      );
    }
    const kwMap = new Map<string, { keyword: string; count: number; lastSeen: string }>();
    const refMap = new Map<string, { referer: string; count: number; lastSeen: string }>();

    for (const s of entries) {
      await client.query(
        `INSERT INTO tds_stats (dt, sid, oid, country, ip, ref, refref, ua, se, keyword, out_url, is_unic, is_bot, redir_type)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
        [
          s.dt,
          s.sid,
          s.oid,
          s.country,
          s.ip,
          s.ref,
          s.refref,
          s.ua,
          s.se,
          s.keyword,
          s.outUrl,
          s.isUnic,
          s.isBot,
          s.redirType,
        ],
      );
      if (s.keyword) {
        const k = s.keyword.toLowerCase().slice(0, 120);
        const existing = kwMap.get(k);
        if (existing) {
          existing.count += 1;
          if (s.dt > existing.lastSeen) existing.lastSeen = s.dt;
        } else {
          kwMap.set(k, { keyword: s.keyword.slice(0, 120), count: 1, lastSeen: s.dt });
        }
      }
      if (s.ref) {
        const rk = s.ref.slice(0, 200);
        const existing = refMap.get(rk);
        if (existing) {
          existing.count += 1;
          if (s.dt > existing.lastSeen) existing.lastSeen = s.dt;
        } else {
          refMap.set(rk, { referer: rk, count: 1, lastSeen: s.dt });
        }
      }
    }

    for (const [k, v] of kwMap.entries()) {
      await client.query(
        `INSERT INTO tds_keywords (key, keyword, count, last_seen)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (key) DO UPDATE SET count = tds_keywords.count + EXCLUDED.count, last_seen = GREATEST(tds_keywords.last_seen, EXCLUDED.last_seen)`,
        [k, v.keyword, v.count, v.lastSeen],
      );
    }

    for (const [rk, v] of refMap.entries()) {
      await client.query(
        `INSERT INTO tds_referers (key, referer, count, last_seen)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (key) DO UPDATE SET count = tds_referers.count + EXCLUDED.count, last_seen = GREATEST(tds_referers.last_seen, EXCLUDED.last_seen)`,
        [rk, v.referer, v.count, v.lastSeen],
      );
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw wrapDbError('pgBulkSeedTraffic', err);
  } finally {
    client.release();
  }
}
