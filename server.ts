import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import type {
  FilterAction,
  FilterType,
  OutApiSyncConfig,
  OutApiSyncConfigPublic,
  OutApiSyncMode,
  OverviewResponse,
  RedirectType,
  TdsFilter,
  TdsOut,
  UptimeCheckResult,
  UptimeRunSummary,
} from './src/types/tds.ts';
import {
  buildPartnerVcheckUrl,
  fetchAndExtractCampaignUrls,
  parseApiBaseParams,
  redactSensitiveUrl,
  requestVcheckToken,
  sendVcheckConfirm,
} from './server/api-sync.ts';
import { getCountryNameFallback, getGeoIndexStats, loadWorldIpDatabase } from './server/geoip.ts';
import {
  createSessionToken,
  createSignedTicket,
  escapeCsvCell,
  getClientIp,
  hashPassword,
  isSafePublicUrlSync,
  isValidHttpUrl,
  sanitizeHeaderValue,
  validateOutboundUrlForFetch,
  TOKEN_TTL_SEC,
  verifyPasswordHash,
  verifyPlainPasswordTimingSafe,
  verifySessionToken,
  verifySignedTicket,
} from './server/security.ts';
import {
  isPostgresEnabled,
  pgClaimAdminPassword,
  pgClearKeywords,
  pgClearReferers,
  pgClearStats,
  pgCreateFilter,
  pgCreateOut,
  pgCreateSchema,
  pgDeleteFilter,
  pgDeleteOut,
  pgDeleteSchema,
  pgRecordTrafficHit,
  pgSaveUptimeResults,
  pgSetMeta,
  pgUpdateFilter,
  pgUpdateOut,
  pgUpdateSchema,
} from './server/postgres.ts';
import { getDb, getPpcKeysFileCount, initStore, saveStoreNow, seedDemoTrafficAsync, syncStoreIfPostgres } from './server/store.ts';
import { renderRedirectHtml, routeTraffic } from './server/tds-engine.ts';

function asyncHandler(
  fn: (req: express.Request, res: express.Response, next: express.NextFunction) => Promise<void>,
): express.RequestHandler {
  return (req, res, next) => {
    void Promise.resolve(fn(req, res, next)).catch(next);
  };
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = fs.existsSync(path.join(__dirname, 'PHP')) ? __dirname : process.cwd();
const PORT = Number(process.env.PORT) || 3000;
const IS_VERCEL = Boolean(process.env.VERCEL);

const VALID_REDIR_TYPES: RedirectType[] = ['location', 'JavaScript', 'IFRAME', 'META', 'curl'];
const VALID_FILTER_TYPES: FilterType[] = ['ref_pres', 'ref_pres_no', 'ip_range', 'ref_cont', 'request', 'ua_cont'];
const VALID_FILTER_ACTIONS: FilterAction[] = ['allow', 'block'];

// Boot GeoIP & Persistent Store
const geoLoad = loadWorldIpDatabase(ROOT_DIR);
initStore(ROOT_DIR);
console.log(
  `[SimpleTDS] GeoIP PHP/worldip/worldip.en.txt: ${geoLoad.loaded ? `loaded ${geoLoad.count} ranges` : 'not found'}`,
);

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function getEnvAdminPassword(): string {
  return (process.env.TDS_ADMIN_PASSWORD || '').trim();
}

const SESSION_COOKIE_NAME = 'tds_session';

function extractBearer(req: express.Request): string | undefined {
  const auth = req.headers.authorization;
  if (!auth || !auth.toLowerCase().startsWith('bearer ')) return undefined;
  return auth.slice(7).trim();
}

function extractAuthToken(req: express.Request): { token: string | undefined; viaCookie: boolean } {
  const bearer = extractBearer(req);
  if (bearer) return { token: bearer, viaCookie: false };
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  return { token: cookieToken, viaCookie: Boolean(cookieToken) };
}

function setSessionCookie(res: express.Response, token: string): void {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Max-Age=${TOKEN_TTL_SEC}; Path=/; HttpOnly; SameSite=None; Secure; Partitioned`,
  );
}

function clearSessionCookie(res: express.Response): void {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Max-Age=0; Path=/; HttpOnly; SameSite=None; Secure; Partitioned`,
  );
}

function isSameOriginMutation(req: express.Request): boolean {
  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin.trim()) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      const rawFwdHost = req.headers['x-forwarded-host'];
      const fwdHost = (Array.isArray(rawFwdHost) ? rawFwdHost[0] : rawFwdHost || '')
        .split(',')[0]
        .trim()
        .toLowerCase();
      const host = (req.headers.host || '').toLowerCase();
      if (originHost !== fwdHost && originHost !== host) {
        return false;
      }
    } catch {
      return false;
    }
  }
  const requestedWith = req.headers['x-requested-with'];
  return typeof requestedWith === 'string' && requestedWith.trim().length > 0;
}

function requireAuth(req: express.Request, res: express.Response, next: express.NextFunction): void {
  const { token, viaCookie } = extractAuthToken(req);
  if (!verifySessionToken(token)) {
    res.status(401).json({ error: 'Требуется авторизация' });
    return;
  }
  if (viaCookie && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase())) {
    if (!isSameOriginMutation(req)) {
      res.status(403).json({ error: 'Запрещённый кросс-доменный запрос' });
      return;
    }
  }
  next();
}

function extractQueryRecord(query: express.Request['query']): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(query)) {
    if (typeof v === 'string') {
      out[k] = v;
    } else if (Array.isArray(v) && typeof v[0] === 'string') {
      out[k] = v[0];
    }
  }
  return out;
}

async function handleLiveRedirect(req: express.Request, res: express.Response, schemaId: number): Promise<void> {
  await syncStoreIfPostgres();

  const cookies = parseCookies(req.headers.cookie);
  const visitedKey = `visited${schemaId}`;
  const schemaKey = `schema${schemaId}`;
  const visitedRaw = cookies[visitedKey] || '';
  const visitedOutIds = visitedRaw
    .split(',')
    .map((x) => Number(x))
    .filter((n) => Number.isFinite(n) && n > 0);
  const schemaVisited = cookies[schemaKey] === 'true';
  const hasGoggleCookie = cookies.goggle === 'goggle';

  const queryParams = extractQueryRecord(req.query);
  const ip = getClientIp(req);
  const ua = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '';
  const referer = typeof req.headers.referer === 'string' ? req.headers.referer : '';
  const sref = queryParams.sref || '';

  const cfHeader = req.headers['cf-ipcountry'];
  const vercelHeader = req.headers['x-vercel-ip-country'];
  const headerCountry = {
    cf: Array.isArray(cfHeader) ? cfHeader[0] : cfHeader,
    vercel: Array.isArray(vercelHeader) ? vercelHeader[0] : vercelHeader,
  };

  const decision = routeTraffic({
    schemaId,
    ip,
    ua,
    referer,
    sref,
    headerCountry,
    queryParams,
    visitedOutIds,
    schemaVisited,
    hasGoggleCookie,
    dryRun: false,
  });

  if (isPostgresEnabled() && (decision.result.selectedOutId || decision.pendingStat)) {
    await pgRecordTrafficHit({
      selectedOutId: decision.result.selectedOutId,
      incrementUnic: decision.incrementUnic,
      statEntry: decision.pendingStat,
    });
  }

  const cookieFlags = `; Max-Age=${decision.cookieMaxAgeSec}; Path=/; HttpOnly; SameSite=None; Secure; Partitioned`;
  const setCookies: string[] = [
    `${visitedKey}=${encodeURIComponent(decision.updatedVisitedIds.join(','))}${cookieFlags}`,
  ];
  if (decision.markSchemaVisited) {
    setCookies.push(`${schemaKey}=true${cookieFlags}`);
  }
  setCookies.push(`goggle=goggle; Max-Age=100; Path=/; HttpOnly; SameSite=None; Secure; Partitioned`);
  res.setHeader('Set-Cookie', setCookies);

  let { finalUrl } = decision.result;
  const { finalRef, redirType } = decision.result;

  const syncCfgForRedirect = getDb().outApiSync;
  if (
    syncCfgForRedirect?.vcheckDynamicRedirect &&
    syncCfgForRedirect.apiUrl &&
    !decision.result.isBot &&
    decision.result.selectedOutId === syncCfgForRedirect.targetOutId
  ) {
    let dynamicJsToken: string | undefined;
    if (syncCfgForRedirect.vcheckIncludeJsToken && syncCfgForRedirect.vcheckKid) {
      const tokenRes = await requestVcheckToken(syncCfgForRedirect.apiUrl, syncCfgForRedirect.vcheckKid, ua);
      if (tokenRes.ok) {
        dynamicJsToken = tokenRes.jsToken;
      }
    }
    const builtUrl = buildPartnerVcheckUrl(
      syncCfgForRedirect.apiUrl,
      syncCfgForRedirect.vcheckKid,
      dynamicJsToken,
    );
    if (builtUrl && isValidHttpUrl(builtUrl)) {
      finalUrl = builtUrl;
    }
  }

  if (!isValidHttpUrl(finalUrl)) {
    res.status(400).send('Invalid redirect target');
    return;
  }

  if (redirType === 'curl') {
    const safeCheck = await validateOutboundUrlForFetch(finalUrl);
    if (!safeCheck.ok || !safeCheck.url) {
      res.redirect(302, getDb().settings.reservedUrl);
      return;
    }
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const upstream = await fetch(safeCheck.url.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': sanitizeHeaderValue(ua || 'SimpleTDS/2.0'),
          ...(finalRef ? { Referer: sanitizeHeaderValue(finalRef) } : {}),
        },
      });
      clearTimeout(timeout);
      const contentType = upstream.headers.get('content-type') || 'text/plain; charset=utf-8';
      const body = await upstream.text();
      res.status(upstream.status).type(contentType).send(body.slice(0, 512 * 1024));
      return;
    } catch {
      res.redirect(302, sanitizeHeaderValue(finalUrl));
      return;
    }
  }

  if (redirType === 'JavaScript' || redirType === 'IFRAME' || redirType === 'META') {
    let vcheckOptions: { vcheckTicket?: string; vcheckDelayMs?: number } | undefined;
    const syncCfg = getDb().outApiSync;
    if (
      redirType === 'IFRAME' &&
      !decision.result.isBot &&
      syncCfg?.vcheckEnabled &&
      syncCfg.apiUrl &&
      syncCfg.vcheckKid &&
      decision.result.selectedOutId === syncCfg.targetOutId &&
      parseApiBaseParams(syncCfg.apiUrl)
    ) {
      const delayMs = Math.min(120000, Math.max(1000, Number(syncCfg.vcheckDelayMs) || 10000));
      const vcheckTicket = createSignedTicket({
        kind: 'vcheck_init',
        oid: decision.result.selectedOutId,
        kid: syncCfg.vcheckKid,
        delayMs,
        iat: Date.now(),
        jti: crypto.randomBytes(12).toString('hex'),
      });
      vcheckOptions = { vcheckTicket, vcheckDelayMs: delayMs };
    }
    res
      .status(200)
      .type('text/html; charset=utf-8')
      .send(renderRedirectHtml(redirType, finalUrl, finalRef, vcheckOptions));
    return;
  }

  if (finalRef) {
    res.setHeader('Referrer-Policy', 'no-referrer');
  }
  res.redirect(302, sanitizeHeaderValue(finalUrl));
}

function validateOutPayload(body: Record<string, unknown>, existing?: TdsOut): { ok: true; data: Partial<TdsOut> } | { ok: false; error: string } {
  const url = body.url !== undefined ? String(body.url).trim() : existing?.url || '';
  if (!isValidHttpUrl(url)) {
    return { ok: false, error: 'URL должен начинаться с http:// или https://' };
  }
  const emptyRef = body.emptyRef !== undefined ? String(body.emptyRef).trim() : existing?.emptyRef || '';
  if (emptyRef && !isValidHttpUrl(emptyRef)) {
    return { ok: false, error: 'empty_ref должен начинаться с http:// или https:// (или быть пустым)' };
  }
  const redirType = (body.redirType !== undefined ? String(body.redirType) : existing?.redirType || 'location') as RedirectType;
  if (!VALID_REDIR_TYPES.includes(redirType)) {
    return { ok: false, error: 'Недопустимый тип редиректа' };
  }
  const weight = body.weight !== undefined ? Math.max(1, Math.min(100000, Math.round(Number(body.weight) || 1))) : existing?.weight ?? 100;
  const geo = body.geo !== undefined ? String(body.geo).trim().toUpperCase().slice(0, 500) : existing?.geo || 'ALL';
  const saleLimit = body.saleLimit !== undefined ? Math.max(0, Math.round(Number(body.saleLimit) || 0)) : existing?.saleLimit ?? 0;
  const hits = body.hits !== undefined ? Math.max(0, Math.round(Number(body.hits) || 0)) : existing?.hits ?? 0;
  const unics = body.unics !== undefined ? Math.max(0, Math.round(Number(body.unics) || 0)) : existing?.unics ?? 0;
  const filterIds = Array.isArray(body.filterIds)
    ? body.filterIds.map((x) => Number(x)).filter((n) => Number.isFinite(n) && n > 0)
    : existing?.filterIds || [];

  return {
    ok: true,
    data: {
      url,
      geo: geo || 'ALL',
      active: body.active !== undefined ? Boolean(body.active) : existing?.active ?? true,
      upbotDisabled: body.active === true ? false : existing?.upbotDisabled ?? false,
      isParam: body.isParam !== undefined ? Boolean(body.isParam) : existing?.isParam ?? true,
      emptyRef,
      reserved: body.reserved !== undefined ? Boolean(body.reserved) : existing?.reserved ?? false,
      redirType,
      exitOut: body.exitOut !== undefined ? Boolean(body.exitOut) : existing?.exitOut ?? false,
      weight,
      changeRef: body.changeRef !== undefined ? Boolean(body.changeRef) : existing?.changeRef ?? false,
      isSale: body.isSale !== undefined ? Boolean(body.isSale) : existing?.isSale ?? false,
      saleLimit,
      hits,
      unics,
      filterIds,
      note: body.note !== undefined ? String(body.note).trim().slice(0, 200) : existing?.note || '',
    },
  };
}

async function createApp(): Promise<express.Express> {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '1mb' }));

  // Basic security headers (do NOT set X-Frame-Options because preview runs in an iframe)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });

  // Public health check
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // ==========================================================
  // PUBLIC TRAFFIC ROUTING ENDPOINTS (revived go.php / got.php / route.php)
  // ==========================================================
  app.get(
    '/go',
    asyncHandler(async (req, res) => {
      const sid = Number(req.query.sid) || 0;
      await handleLiveRedirect(req, res, sid);
    }),
  );

  app.get(
    '/got',
    asyncHandler(async (req, res) => {
      const sid = Number(req.query.sid) || 0;
      await handleLiveRedirect(req, res, sid);
    }),
  );

  app.get(
    '/to/:sid',
    asyncHandler(async (req, res) => {
      const sid = Number(String(req.params.sid).replace(/[^\d]/g, '')) || 0;
      await handleLiveRedirect(req, res, sid);
    }),
  );

  app.get(
    '/to/:sid/*',
    asyncHandler(async (req, res) => {
      const sid = Number(String(req.params.sid).replace(/[^\d]/g, '')) || 0;
      await handleLiveRedirect(req, res, sid);
    }),
  );

  // Public server-proxied view-check endpoints (guarded by HMAC-signed tickets from IFRAME /go redirects)
  const usedVcheckConfirmJtis = new Set<string>();

  app.post(
    '/vcheck/token',
    asyncHandler(async (req, res) => {
      await syncStoreIfPostgres();
      const ticket = typeof req.body?.ticket === 'string' ? req.body.ticket : '';
      const payload = verifySignedTicket<{
        kind?: string;
        oid?: number;
        kid?: string;
        delayMs?: number;
        iat?: number;
        jti?: string;
      }>(ticket);

      if (
        !payload ||
        payload.kind !== 'vcheck_init' ||
        typeof payload.kid !== 'string' ||
        typeof payload.delayMs !== 'number' ||
        typeof payload.iat !== 'number' ||
        typeof payload.jti !== 'string'
      ) {
        res.status(400).json({ ok: false });
        return;
      }

      const now = Date.now();
      if (now - payload.iat > payload.delayMs + 120000 || payload.iat > now + 5000) {
        res.status(410).json({ ok: false });
        return;
      }

      const cfg = getDb().outApiSync;
      if (!cfg?.vcheckEnabled || !cfg.apiUrl) {
        res.status(403).json({ ok: false });
        return;
      }

      const ua = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '';
      const tokenRes = await requestVcheckToken(cfg.apiUrl, payload.kid, ua);
      if (!tokenRes.ok) {
        res.status(502).json({ ok: false });
        return;
      }

      const delayMs = Math.min(120000, Math.max(1000, Math.round(payload.delayMs)));
      const confirmTicket = createSignedTicket({
        kind: 'vcheck_confirm',
        kid: payload.kid,
        jsToken: tokenRes.jsToken,
        delayMs,
        iat: Date.now(),
        jti: payload.jti,
      });

      res.json({ ok: true, confirmTicket, delayMs });
    }),
  );

  app.post(
    '/vcheck/confirm',
    asyncHandler(async (req, res) => {
      await syncStoreIfPostgres();
      const confirmTicket = typeof req.body?.confirmTicket === 'string' ? req.body.confirmTicket : '';
      const payload = verifySignedTicket<{
        kind?: string;
        kid?: string;
        jsToken?: string;
        delayMs?: number;
        iat?: number;
        jti?: string;
      }>(confirmTicket);

      if (
        !payload ||
        payload.kind !== 'vcheck_confirm' ||
        typeof payload.kid !== 'string' ||
        typeof payload.jsToken !== 'string' ||
        typeof payload.delayMs !== 'number' ||
        typeof payload.iat !== 'number' ||
        typeof payload.jti !== 'string'
      ) {
        res.status(400).json({ ok: false });
        return;
      }

      const now = Date.now();
      // Enforce actual dwell time (with small 500ms clock jitter tolerance)
      if (now < payload.iat + payload.delayMs - 500) {
        res.status(425).json({ ok: false });
        return;
      }
      if (now > payload.iat + payload.delayMs + 120000) {
        res.status(410).json({ ok: false });
        return;
      }
      if (usedVcheckConfirmJtis.has(payload.jti)) {
        res.status(409).json({ ok: false });
        return;
      }

      const cfg = getDb().outApiSync;
      if (!cfg?.vcheckEnabled || !cfg.apiUrl) {
        res.status(403).json({ ok: false });
        return;
      }

      usedVcheckConfirmJtis.add(payload.jti);
      if (usedVcheckConfirmJtis.size > 2000) {
        const first = usedVcheckConfirmJtis.values().next().value;
        if (first) usedVcheckConfirmJtis.delete(first);
      }

      const ua = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '';
      const confirmRes = await sendVcheckConfirm(cfg.apiUrl, payload.jsToken, payload.kid, ua);
      res.status(confirmRes.ok ? 200 : 502).json({ ok: confirmRes.ok });
    }),
  );

  // Sync in-memory snapshot from PostgreSQL before API handlers (no-op in JSON file mode)
  app.use(
    '/api',
    asyncHandler(async (_req, res, next) => {
      res.setHeader('Cache-Control', 'no-store');
      await syncStoreIfPostgres();
      next();
    }),
  );

  // ==========================================================
  // AUTH ROUTES (scrypt + HMAC session cookie + Bearer fallback)
  // ==========================================================
  app.get('/api/auth/status', (req, res) => {
    const db = getDb();
    const envPw = getEnvAdminPassword();
    const envManaged = envPw.length > 0;
    const configured = envManaged || Boolean(db.adminPasswordHash);
    const { token } = extractAuthToken(req);
    const authenticated = verifySessionToken(token);
    res.json({ configured, envManaged, authenticated });
  });

  app.post('/api/auth/logout', (_req, res) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.post(
    '/api/auth/setup',
    asyncHandler(async (req, res) => {
      const db = getDb();
      if (getEnvAdminPassword().length > 0) {
        res.status(409).json({ error: 'Пароль задан через переменную окружения TDS_ADMIN_PASSWORD' });
        return;
      }
      if (db.adminPasswordHash) {
        res.status(409).json({ error: 'Пароль администратора уже установлен' });
        return;
      }
      const password = String(req.body?.password || '');
      if (password.length < 6) {
        res.status(400).json({ error: 'Минимум 6 символов' });
        return;
      }
      const hash = hashPassword(password);
      if (isPostgresEnabled()) {
        const claimed = await pgClaimAdminPassword(hash);
        if (!claimed) {
          res.status(409).json({ error: 'Пароль администратора уже установлен' });
          return;
        }
        db.adminPasswordHash = hash;
      } else {
        db.adminPasswordHash = hash;
        saveStoreNow();
      }
      const token = createSessionToken();
      setSessionCookie(res, token);
      res.json({ token });
    }),
  );

  app.post('/api/auth/login', (req, res) => {
    const db = getDb();
    const password = String(req.body?.password || '');
    const envPw = getEnvAdminPassword();
    let ok = false;

    if (envPw.length > 0) {
      ok = verifyPlainPasswordTimingSafe(password, envPw);
    } else if (db.adminPasswordHash) {
      ok = verifyPasswordHash(password, db.adminPasswordHash);
    } else {
      res.status(400).json({ error: 'Сначала задайте пароль администратора' });
      return;
    }

    if (!ok) {
      res.status(401).json({ error: 'Неверный пароль' });
      return;
    }
    const token = createSessionToken();
    setSessionCookie(res, token);
    res.json({ token });
  });

  // Protect all management APIs
  app.use('/api', requireAuth);

  // Password change
  app.post(
    '/api/auth/change-password',
    asyncHandler(async (req, res) => {
      if (getEnvAdminPassword().length > 0) {
        res.status(409).json({ error: 'Пароль управляется через TDS_ADMIN_PASSWORD в Secrets' });
        return;
      }
      const db = getDb();
      const currentPassword = String(req.body?.currentPassword || '');
      const newPassword = String(req.body?.newPassword || '');
      if (!db.adminPasswordHash || !verifyPasswordHash(currentPassword, db.adminPasswordHash)) {
        res.status(401).json({ error: 'Текущий пароль неверен' });
        return;
      }
      if (newPassword.length < 6) {
        res.status(400).json({ error: 'Новый пароль должен быть не короче 6 символов' });
        return;
      }
      const hash = hashPassword(newPassword);
      db.adminPasswordHash = hash;
      if (isPostgresEnabled()) {
        await pgSetMeta('admin_password_hash', hash);
      } else {
        saveStoreNow();
      }
      res.json({ ok: true });
    }),
  );

  // Overview dashboard
  app.get('/api/overview', (_req, res) => {
    const db = getDb();
    const todayKey = new Date().toISOString().slice(0, 10);

    let totalHits = 0;
    let totalUnics = 0;
    let botsCount = 0;
    let hitsToday = 0;
    let unicsToday = 0;

    const dailyMap = new Map<string, { hits: number; unics: number; bots: number }>();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
      dailyMap.set(d, { hits: 0, unics: 0, bots: 0 });
    }

    const countryMap = new Map<string, { hits: number; unics: number }>();
    for (const s of db.stats) {
      const day = s.dt.slice(0, 10);
      if (s.isBot) {
        botsCount += 1;
      } else {
        totalHits += 1;
        if (s.isUnic) totalUnics += 1;
        if (day === todayKey) {
          hitsToday += 1;
          if (s.isUnic) unicsToday += 1;
        }
      }

      const bucket = dailyMap.get(day);
      if (bucket) {
        if (s.isBot) {
          bucket.bots += 1;
        } else {
          bucket.hits += 1;
          if (s.isUnic) bucket.unics += 1;
        }
      }

      if (!s.isBot) {
        const cc = s.country || 'XX';
        const cEntry = countryMap.get(cc) || { hits: 0, unics: 0 };
        cEntry.hits += 1;
        if (s.isUnic) cEntry.unics += 1;
        countryMap.set(cc, cEntry);
      }
    }

    // If no detailed stat rows exist yet, fall back to OUT counters for headline KPIs
    const outHitsSum = db.outs.reduce((acc, o) => acc + (o.hits || 0), 0);
    const outUnicsSum = db.outs.reduce((acc, o) => acc + (o.unics || 0), 0);
    if (outHitsSum > totalHits) totalHits = outHitsSum;
    if (outUnicsSum > totalUnics) totalUnics = outUnicsSum;

    const topCountries = Array.from(countryMap.entries())
      .map(([country, data]) => ({
        country,
        countryName: getCountryNameFallback(country),
        hits: data.hits,
        unics: data.unics,
      }))
      .sort((a, b) => b.hits - a.hits)
      .slice(0, 8);

    const topSchemas = db.schemas
      .map((sc) => {
        const sOuts = db.outs.filter((o) => o.schemaId === sc.id);
        return {
          id: sc.id,
          name: sc.name,
          hits: sOuts.reduce((a, o) => a + (o.hits || 0), 0),
          unics: sOuts.reduce((a, o) => a + (o.unics || 0), 0),
          outsCount: sOuts.length,
        };
      })
      .sort((a, b) => b.hits - a.hits)
      .slice(0, 6);

    const payload: OverviewResponse = {
      kpis: {
        hits: totalHits,
        unics: totalUnics,
        hitsToday,
        unicsToday,
        bots: botsCount,
        schemas: db.schemas.length,
        activeOuts: db.outs.filter((o) => o.active).length,
        totalOuts: db.outs.length,
        upbotDisabled: db.outs.filter((o) => o.upbotDisabled).length,
        activeFilters: db.filters.filter((f) => f.active).length,
      },
      daily: Array.from(dailyMap.entries()).map(([date, v]) => ({ date, ...v })),
      topCountries,
      topSchemas,
      recentStats: db.stats.slice(-15).reverse(),
      legacyAssets: {
        ...getGeoIndexStats(ROOT_DIR),
        ppcKeysFileCount: getPpcKeysFileCount(),
      },
    };

    res.json(payload);
  });

  // SCHEMAS
  app.get('/api/schemas', (_req, res) => {
    const db = getDb();
    res.json({ schemas: db.schemas, outs: db.outs });
  });

  app.post(
    '/api/schemas',
    asyncHandler(async (req, res) => {
      const db = getDb();
      const name = String(req.body?.name || '').trim().slice(0, 120);
      if (!name) {
        res.status(400).json({ error: 'Укажите название схемы' });
        return;
      }
      if (isPostgresEnabled()) {
        const schema = await pgCreateSchema(name);
        db.schemas.push(schema);
        res.status(201).json(schema);
        return;
      }
      const schema = { id: db.nextSchemaId++, name, createdAt: new Date().toISOString() };
      db.schemas.push(schema);
      saveStoreNow();
      res.status(201).json(schema);
    }),
  );

  app.put(
    '/api/schemas/:id',
    asyncHandler(async (req, res) => {
      const db = getDb();
      const id = Number(req.params.id);
      const schema = db.schemas.find((s) => s.id === id);
      if (!schema) {
        res.status(404).json({ error: 'Схема не найдена' });
        return;
      }
      const name = String(req.body?.name || '').trim().slice(0, 120);
      if (!name) {
        res.status(400).json({ error: 'Укажите название схемы' });
        return;
      }
      if (isPostgresEnabled()) {
        const updated = await pgUpdateSchema(id, name);
        if (!updated) {
          res.status(404).json({ error: 'Схема не найдена' });
          return;
        }
        schema.name = updated.name;
        res.json(updated);
        return;
      }
      schema.name = name;
      saveStoreNow();
      res.json(schema);
    }),
  );

  app.delete(
    '/api/schemas/:id',
    asyncHandler(async (req, res) => {
      const db = getDb();
      const id = Number(req.params.id);
      if (isPostgresEnabled()) {
        const deleted = await pgDeleteSchema(id);
        if (!deleted) {
          res.status(404).json({ error: 'Схема не найдена' });
          return;
        }
        db.schemas = db.schemas.filter((s) => s.id !== id);
        db.outs = db.outs.filter((o) => o.schemaId !== id);
        res.json({ ok: true });
        return;
      }
      const idx = db.schemas.findIndex((s) => s.id === id);
      if (idx === -1) {
        res.status(404).json({ error: 'Схема не найдена' });
        return;
      }
      db.schemas.splice(idx, 1);
      db.outs = db.outs.filter((o) => o.schemaId !== id);
      saveStoreNow();
      res.json({ ok: true });
    }),
  );

  // OUTS
  app.post(
    '/api/outs',
    asyncHandler(async (req, res) => {
      const db = getDb();
      const schemaId = Number(req.body?.schemaId);
      if (!db.schemas.some((s) => s.id === schemaId)) {
        res.status(400).json({ error: 'Выбранная схема не найдена' });
        return;
      }
      const parsed = validateOutPayload(req.body || {});
      if (!parsed.ok) {
        res.status(400).json({ error: parsed.error });
        return;
      }
      const validFilterIds = new Set(db.filters.map((f) => f.id));
      const payload: Omit<TdsOut, 'id'> = {
        schemaId,
        url: parsed.data.url!,
        active: parsed.data.active!,
        upbotDisabled: false,
        geo: parsed.data.geo!,
        isParam: parsed.data.isParam!,
        emptyRef: parsed.data.emptyRef!,
        reserved: parsed.data.reserved!,
        redirType: parsed.data.redirType!,
        exitOut: parsed.data.exitOut!,
        weight: parsed.data.weight!,
        changeRef: parsed.data.changeRef!,
        isSale: parsed.data.isSale!,
        saleLimit: parsed.data.saleLimit!,
        hits: parsed.data.hits!,
        unics: parsed.data.unics!,
        filterIds: (parsed.data.filterIds || []).filter((fid) => validFilterIds.has(fid)),
        note: parsed.data.note || '',
      };
      if (isPostgresEnabled()) {
        const created = await pgCreateOut(payload);
        db.outs.push(created);
        res.status(201).json(created);
        return;
      }
      const newOut: TdsOut = { id: db.nextOutId++, ...payload };
      db.outs.push(newOut);
      saveStoreNow();
      res.status(201).json(newOut);
    }),
  );

  app.put(
    '/api/outs/:id',
    asyncHandler(async (req, res) => {
      const db = getDb();
      const id = Number(req.params.id);
      const out = db.outs.find((o) => o.id === id);
      if (!out) {
        res.status(404).json({ error: 'Аут не найден' });
        return;
      }
      const parsed = validateOutPayload(req.body || {}, out);
      if (!parsed.ok) {
        res.status(400).json({ error: parsed.error });
        return;
      }
      const validFilterIds = new Set(db.filters.map((f) => f.id));
      Object.assign(out, parsed.data, {
        filterIds: (parsed.data.filterIds || out.filterIds).filter((fid) => validFilterIds.has(fid)),
      });
      if (isPostgresEnabled()) {
        const updated = await pgUpdateOut(out);
        if (!updated) {
          res.status(404).json({ error: 'Аут не найден' });
          return;
        }
        res.json(updated);
        return;
      }
      saveStoreNow();
      res.json(out);
    }),
  );

  app.post(
    '/api/outs/:id/move',
    asyncHandler(async (req, res) => {
      const db = getDb();
      const id = Number(req.params.id);
      const targetSchemaId = Number(req.body?.targetSchemaId);
      const out = db.outs.find((o) => o.id === id);
      if (!out) {
        res.status(404).json({ error: 'Аут не найден' });
        return;
      }
      if (!db.schemas.some((s) => s.id === targetSchemaId)) {
        res.status(400).json({ error: 'Целевая схема не найдена' });
        return;
      }
      out.schemaId = targetSchemaId;
      if (isPostgresEnabled()) {
        const updated = await pgUpdateOut(out);
        if (!updated) {
          res.status(404).json({ error: 'Аут не найден' });
          return;
        }
        res.json(updated);
        return;
      }
      saveStoreNow();
      res.json(out);
    }),
  );

  app.delete(
    '/api/outs/:id',
    asyncHandler(async (req, res) => {
      const db = getDb();
      const id = Number(req.params.id);
      if (isPostgresEnabled()) {
        const deleted = await pgDeleteOut(id);
        if (!deleted) {
          res.status(404).json({ error: 'Аут не найден' });
          return;
        }
        db.outs = db.outs.filter((o) => o.id !== id);
        res.json({ ok: true });
        return;
      }
      const idx = db.outs.findIndex((o) => o.id === id);
      if (idx === -1) {
        res.status(404).json({ error: 'Аут не найден' });
        return;
      }
      db.outs.splice(idx, 1);
      saveStoreNow();
      res.json({ ok: true });
    }),
  );

  // FILTERS
  app.get('/api/filters', (_req, res) => {
    const db = getDb();
    const filters = db.filters.map((f) => ({
      ...f,
      attachedCount: db.outs.filter((o) => o.filterIds.includes(f.id)).length,
    }));
    res.json({ filters });
  });

  app.post(
    '/api/filters',
    asyncHandler(async (req, res) => {
      const db = getDb();
      const type = String(req.body?.type || '') as FilterType;
      const act = String(req.body?.act || '') as FilterAction;
      if (!VALID_FILTER_TYPES.includes(type)) {
        res.status(400).json({ error: 'Недопустимый тип фильтра' });
        return;
      }
      if (!VALID_FILTER_ACTIONS.includes(act)) {
        res.status(400).json({ error: 'Недопустимое действие фильтра' });
        return;
      }
      const name = String(req.body?.name || '').trim().slice(0, 120) || `${type} (${act})`;
      const cond = String(req.body?.cond || '').trim().slice(0, 256);
      if (type !== 'ref_pres' && type !== 'ref_pres_no' && !cond) {
        res.status(400).json({ error: 'Укажите условие для выбранного типа фильтра' });
        return;
      }
      const payload: Omit<TdsFilter, 'id'> = {
        name,
        type,
        cond,
        act,
        active: req.body?.active !== undefined ? Boolean(req.body.active) : true,
      };
      if (isPostgresEnabled()) {
        const created = await pgCreateFilter(payload);
        db.filters.push(created);
        res.status(201).json(created);
        return;
      }
      const item: TdsFilter = { id: db.nextFilterId++, ...payload };
      db.filters.push(item);
      saveStoreNow();
      res.status(201).json(item);
    }),
  );

  app.put(
    '/api/filters/:id',
    asyncHandler(async (req, res) => {
      const db = getDb();
      const id = Number(req.params.id);
      const filter = db.filters.find((f) => f.id === id);
      if (!filter) {
        res.status(404).json({ error: 'Фильтр не найден' });
        return;
      }
      if (req.body?.type !== undefined) {
        const t = String(req.body.type) as FilterType;
        if (!VALID_FILTER_TYPES.includes(t)) {
          res.status(400).json({ error: 'Недопустимый тип фильтра' });
          return;
        }
        filter.type = t;
      }
      if (req.body?.act !== undefined) {
        const a = String(req.body.act) as FilterAction;
        if (!VALID_FILTER_ACTIONS.includes(a)) {
          res.status(400).json({ error: 'Недопустимое действие' });
          return;
        }
        filter.act = a;
      }
      if (req.body?.name !== undefined) filter.name = String(req.body.name).trim().slice(0, 120) || filter.name;
      if (req.body?.cond !== undefined) filter.cond = String(req.body.cond).trim().slice(0, 256);
      if (req.body?.active !== undefined) filter.active = Boolean(req.body.active);
      if (isPostgresEnabled()) {
        const updated = await pgUpdateFilter(filter);
        if (!updated) {
          res.status(404).json({ error: 'Фильтр не найден' });
          return;
        }
        res.json(updated);
        return;
      }
      saveStoreNow();
      res.json(filter);
    }),
  );

  app.delete(
    '/api/filters/:id',
    asyncHandler(async (req, res) => {
      const db = getDb();
      const id = Number(req.params.id);
      if (isPostgresEnabled()) {
        const deleted = await pgDeleteFilter(id);
        if (!deleted) {
          res.status(404).json({ error: 'Фильтр не найден' });
          return;
        }
        db.filters = db.filters.filter((f) => f.id !== id);
        for (const out of db.outs) {
          out.filterIds = out.filterIds.filter((fid) => fid !== id);
        }
        res.json({ ok: true });
        return;
      }
      const idx = db.filters.findIndex((f) => f.id === id);
      if (idx === -1) {
        res.status(404).json({ error: 'Фильтр не найден' });
        return;
      }
      db.filters.splice(idx, 1);
      for (const out of db.outs) {
        out.filterIds = out.filterIds.filter((fid) => fid !== id);
      }
      saveStoreNow();
      res.json({ ok: true });
    }),
  );

  // SIMULATOR (dry-run using the exact live engine)
  app.post('/api/simulate', (req, res) => {
    const schemaId = Number(req.body?.schemaId) || 1;
    const ip = String(req.body?.ip || '95.165.12.44').trim();
    const ua = String(req.body?.ua || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0');
    const referer = String(req.body?.referer || '').trim();
    const sref = String(req.body?.sref || '').trim();
    const rawQuery = String(req.body?.queryString || '').trim().replace(/^\?/, '');
    const visitedOutIds = Array.isArray(req.body?.visitedOutIds)
      ? req.body.visitedOutIds.map((x: unknown) => Number(x)).filter((n: number) => Number.isFinite(n) && n > 0)
      : [];

    const queryParams: Record<string, string> = {};
    if (rawQuery) {
      const sp = new URLSearchParams(rawQuery);
      sp.forEach((val, key) => {
        queryParams[key] = val;
      });
    }

    const headerCountry = {
      cf: req.body?.cfCountry ? String(req.body.cfCountry).trim() : undefined,
      vercel: req.body?.vercelCountry ? String(req.body.vercelCountry).trim() : undefined,
    };

    const decision = routeTraffic({
      schemaId,
      ip,
      ua,
      referer,
      sref,
      headerCountry,
      queryParams,
      visitedOutIds,
      schemaVisited: Boolean(req.body?.schemaVisited),
      hasGoggleCookie: true,
      dryRun: true,
    });

    res.json(decision.result);
  });

  // STATS LOG
  app.get('/api/stats', (req, res) => {
    const db = getDb();
    const sid = Number(req.query.sid) || 0;
    const oid = Number(req.query.oid) || 0;
    const country = String(req.query.country || '').trim().toUpperCase();
    const search = String(req.query.search || '').trim().toLowerCase();
    const bots = String(req.query.bots || 'all');
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.max(10, Math.min(200, Number(req.query.limit) || db.settings.statsRowsPerPage || 50));

    let rows = [...db.stats].reverse();
    if (sid > 0) rows = rows.filter((r) => r.sid === sid);
    if (oid > 0) rows = rows.filter((r) => r.oid === oid);
    if (country) rows = rows.filter((r) => r.country.toUpperCase() === country);
    if (bots === 'human') rows = rows.filter((r) => !r.isBot);
    if (bots === 'bot') rows = rows.filter((r) => r.isBot);
    if (search) {
      rows = rows.filter(
        (r) =>
          r.ip.toLowerCase().includes(search) ||
          r.ref.toLowerCase().includes(search) ||
          r.keyword.toLowerCase().includes(search) ||
          r.outUrl.toLowerCase().includes(search) ||
          r.ua.toLowerCase().includes(search),
      );
    }

    const total = rows.length;
    const offset = (page - 1) * limit;
    const items = rows.slice(offset, offset + limit);
    res.json({ total, page, limit, items });
  });

  app.get('/api/stats/export', (_req, res) => {
    const db = getDb();
    const header = ['Время', 'Схема ID', 'Аут ID', 'Страна', 'IP', 'Уник', 'Бот', 'ПС', 'Ключ', 'Реферер', 'Аут URL', 'User-Agent'];
    const lines = [header.map(escapeCsvCell).join(',')];
    for (const r of [...db.stats].reverse()) {
      lines.push(
        [r.dt, r.sid, r.oid, r.country, r.ip, r.isUnic ? 1 : 0, r.isBot ? 1 : 0, r.se, r.keyword, r.ref, r.outUrl, r.ua]
          .map(escapeCsvCell)
          .join(','),
      );
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="simpletds-stats.csv"');
    res.send('\uFEFF' + lines.join('\n'));
  });

  app.delete(
    '/api/stats',
    asyncHandler(async (_req, res) => {
      const db = getDb();
      if (isPostgresEnabled()) {
        await pgClearStats();
      }
      db.stats = [];
      for (const o of db.outs) {
        o.hits = 0;
        o.unics = 0;
      }
      saveStoreNow();
      res.json({ ok: true });
    }),
  );

  // COUNTRIES
  app.get('/api/countries', (req, res) => {
    const db = getDb();
    const sid = Number(req.query.sid) || 0;
    const map = new Map<string, { hits: number; unics: number; bots: number }>();
    for (const s of db.stats) {
      if (sid > 0 && s.sid !== sid) continue;
      const cc = s.country || 'XX';
      const entry = map.get(cc) || { hits: 0, unics: 0, bots: 0 };
      if (s.isBot) entry.bots += 1;
      else {
        entry.hits += 1;
        if (s.isUnic) entry.unics += 1;
      }
      map.set(cc, entry);
    }
    const items = Array.from(map.entries())
      .map(([country, v]) => ({
        country,
        countryName: getCountryNameFallback(country),
        ...v,
      }))
      .sort((a, b) => b.hits - a.hits);
    res.json({ items });
  });

  // KEYWORDS & REFERERS
  app.get('/api/keywords', (_req, res) => {
    const db = getDb();
    const items = Object.values(db.keywords).sort((a, b) => b.count - a.count);
    res.json({ items });
  });

  app.delete(
    '/api/keywords',
    asyncHandler(async (_req, res) => {
      const db = getDb();
      if (isPostgresEnabled()) {
        await pgClearKeywords();
      }
      db.keywords = {};
      saveStoreNow();
      res.json({ ok: true });
    }),
  );

  app.get('/api/referers', (_req, res) => {
    const db = getDb();
    const items = Object.values(db.referers).sort((a, b) => b.count - a.count);
    res.json({ items });
  });

  app.delete(
    '/api/referers',
    asyncHandler(async (_req, res) => {
      const db = getDb();
      if (isPostgresEnabled()) {
        await pgClearReferers();
      }
      db.referers = {};
      saveStoreNow();
      res.json({ ok: true });
    }),
  );

  // UPTIME BOT (revived uptimebot.php with SSRF protection)
  app.get('/api/uptime', (_req, res) => {
    res.json({ lastRun: getDb().lastUptimeRun });
  });

  app.post(
    '/api/uptime/run',
    asyncHandler(async (req, res) => {
      const db = getDb();
      const autoToggle = Boolean(req.body?.autoToggle);
      const candidates = db.outs.filter((o) => o.active || o.upbotDisabled);
      const results: UptimeCheckResult[] = [];
      const reqHost = (req.headers.host || '').split(':')[0].toLowerCase();

      let okCount = 0;
      let downCount = 0;
      let recoveredCount = 0;
      let skippedCount = 0;

      for (const out of candidates) {
        const checkedAt = new Date().toISOString();
        if (out.url.includes('{{')) {
          skippedCount++;
          results.push({
            outId: out.id,
            schemaId: out.schemaId,
            url: out.url,
            outcome: 'skipped',
            statusCode: null,
            latencyMs: null,
            message: 'Содержит макроподстановку {{...}}',
            checkedAt,
          });
          continue;
        }

        const check = await validateOutboundUrlForFetch(out.url);
        if (!check.ok || !check.url) {
          skippedCount++;
          results.push({
            outId: out.id,
            schemaId: out.schemaId,
            url: out.url,
            outcome: 'skipped',
            statusCode: null,
            latencyMs: null,
            message: check.reason || 'Недоступный адрес для проверки',
            checkedAt,
          });
          continue;
        }

        if (reqHost && check.url.hostname.toLowerCase() === reqHost) {
          skippedCount++;
          results.push({
            outId: out.id,
            schemaId: out.schemaId,
            url: out.url,
            outcome: 'skipped',
            statusCode: null,
            latencyMs: null,
            message: 'Пропуск ссылки на этот же сервер',
            checkedAt,
          });
          continue;
        }

        const started = Date.now();
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 5000);
          const resp = await fetch(check.url.toString(), {
            method: 'HEAD',
            redirect: 'manual',
            signal: controller.signal,
            headers: { 'User-Agent': 'SimpleTDS-UptimeBot/2.0' },
          });
          clearTimeout(timer);
          const latencyMs = Date.now() - started;
          const healthy = resp.status >= 200 && resp.status < 400;

          out.lastCheckStatus = resp.status;
          out.lastCheckLatencyMs = latencyMs;
          out.lastCheckAt = checkedAt;
          out.lastCheckError = healthy ? null : `HTTP ${resp.status}`;

          if (healthy) {
            if (out.upbotDisabled && autoToggle) {
              out.active = true;
              out.upbotDisabled = false;
              recoveredCount++;
              results.push({
                outId: out.id,
                schemaId: out.schemaId,
                url: out.url,
                outcome: 'recovered',
                statusCode: resp.status,
                latencyMs,
                message: `Восстановлен (HTTP ${resp.status})`,
                checkedAt,
              });
            } else {
              okCount++;
              results.push({
                outId: out.id,
                schemaId: out.schemaId,
                url: out.url,
                outcome: 'ok',
                statusCode: resp.status,
                latencyMs,
                message: `Доступен (HTTP ${resp.status})`,
                checkedAt,
              });
            }
          } else {
            downCount++;
            if (autoToggle && out.active) {
              out.active = false;
              out.upbotDisabled = true;
            }
            results.push({
              outId: out.id,
              schemaId: out.schemaId,
              url: out.url,
              outcome: 'down',
              statusCode: resp.status,
              latencyMs,
              message: `Ошибка HTTP ${resp.status}`,
              checkedAt,
            });
          }
        } catch (err) {
          const latencyMs = Date.now() - started;
          const msg = err instanceof Error && err.name === 'AbortError' ? 'Таймаут (5с)' : 'Ошибка соединения';
          out.lastCheckStatus = null;
          out.lastCheckLatencyMs = latencyMs;
          out.lastCheckAt = checkedAt;
          out.lastCheckError = msg;
          downCount++;
          if (autoToggle && out.active) {
            out.active = false;
            out.upbotDisabled = true;
          }
          results.push({
            outId: out.id,
            schemaId: out.schemaId,
            url: out.url,
            outcome: 'down',
            statusCode: null,
            latencyMs,
            message: msg,
            checkedAt,
          });
        }
      }

      const summary: UptimeRunSummary = {
        ranAt: new Date().toISOString(),
        total: results.length,
        ok: okCount,
        down: downCount,
        recovered: recoveredCount,
        skipped: skippedCount,
        results,
      };
      db.lastUptimeRun = summary;
      if (isPostgresEnabled()) {
        await pgSaveUptimeResults(candidates, summary);
      } else {
        saveStoreNow();
      }
      res.json(summary);
    }),
  );

  // EXTERNAL API URL SYNC -> OUT (inside UpTime Bot)
  function toPublicOutApiSync(cfg: OutApiSyncConfig | null | undefined, outs: TdsOut[], schemas: { id: number }[]): OutApiSyncConfigPublic {
    const defaultOutId = outs.some((o) => o.id === 3) ? 3 : outs[0]?.id ?? 0;
    const defaultSchemaId = schemas[0]?.id ?? 1;
    const hasApiUrl = Boolean(cfg?.apiUrl && cfg.apiUrl.trim().length > 0);
    const vcheckKid = cfg?.vcheckKid || '';
    const vcheckDelayMs = Number.isFinite(cfg?.vcheckDelayMs)
      ? Math.min(120000, Math.max(1000, Math.round(cfg!.vcheckDelayMs!)))
      : 10000;
    const vcheckConfigured = Boolean(hasApiUrl && parseApiBaseParams(cfg!.apiUrl) && /^[a-zA-Z0-9_-]{1,64}$/.test(vcheckKid));
    const normalizedMode: OutApiSyncMode =
      cfg?.mode === 'upsert' || cfg?.mode === 'vcheck_url' ? cfg.mode : 'replace';
    return {
      hasApiUrl,
      apiUrlPreview: hasApiUrl ? redactSensitiveUrl(cfg!.apiUrl) : '',
      targetOutId: cfg?.targetOutId && cfg.targetOutId > 0 ? cfg.targetOutId : defaultOutId,
      targetSchemaId: cfg?.targetSchemaId && cfg.targetSchemaId > 0 ? cfg.targetSchemaId : defaultSchemaId,
      defaultGeo: cfg?.defaultGeo || 'ALL',
      defaultWeight: Number.isFinite(cfg?.defaultWeight) && (cfg?.defaultWeight ?? 0) > 0 ? cfg!.defaultWeight : 100,
      mode: normalizedMode,
      vcheckEnabled: Boolean(cfg?.vcheckEnabled),
      vcheckKid,
      vcheckDelayMs,
      vcheckIncludeJsToken: Boolean(cfg?.vcheckIncludeJsToken),
      vcheckDynamicRedirect: Boolean(cfg?.vcheckDynamicRedirect),
      vcheckConfigured,
      lastSyncedAt: cfg?.lastSyncedAt,
      lastStatus: cfg?.lastStatus,
      lastMessage: cfg?.lastMessage,
      lastFetchedUrl: cfg?.lastFetchedUrl ? redactSensitiveUrl(cfg.lastFetchedUrl) : undefined,
      lastFetchedCount: cfg?.lastFetchedCount,
      lastPreview: cfg?.lastPreview,
    };
  }

  function resolveApiSyncDraft(
    body: Record<string, unknown>,
    existing: OutApiSyncConfig | null | undefined,
    outs: TdsOut[],
    schemas: { id: number }[],
  ): { ok: true; config: OutApiSyncConfig } | { ok: false; error: string } {
    const clearApiUrl = Boolean(body.clearApiUrl);
    const rawUrlInput = typeof body.apiUrl === 'string' ? body.apiUrl.trim() : '';

    let apiUrl = clearApiUrl ? '' : existing?.apiUrl || '';
    if (rawUrlInput) {
      const check = isSafePublicUrlSync(rawUrlInput);
      if (!check.ok) {
        return { ok: false, error: check.reason || 'Недопустимый URL API' };
      }
      apiUrl = rawUrlInput;
    }

    const parsedParams = apiUrl ? parseApiBaseParams(apiUrl) : null;

    const defaultOutId = outs.some((o) => o.id === 3) ? 3 : outs[0]?.id ?? 0;
    const defaultSchemaId = schemas[0]?.id ?? 1;

    const targetOutIdRaw = Number(body.targetOutId);
    const targetOutId =
      Number.isInteger(targetOutIdRaw) && targetOutIdRaw > 0
        ? targetOutIdRaw
        : existing?.targetOutId && existing.targetOutId > 0
          ? existing.targetOutId
          : defaultOutId;

    const targetSchemaIdRaw = Number(body.targetSchemaId);
    const targetSchemaId =
      Number.isInteger(targetSchemaIdRaw) && targetSchemaIdRaw > 0
        ? targetSchemaIdRaw
        : existing?.targetSchemaId && existing.targetSchemaId > 0
          ? existing.targetSchemaId
          : defaultSchemaId;

    const modeRaw = body.mode;
    const mode: OutApiSyncMode =
      modeRaw === 'upsert' || modeRaw === 'replace' || modeRaw === 'vcheck_url'
        ? modeRaw
        : existing?.mode === 'upsert' || existing?.mode === 'vcheck_url'
          ? existing.mode
          : 'replace';

    const defaultGeo =
      typeof body.defaultGeo === 'string' && body.defaultGeo.trim()
        ? body.defaultGeo.trim().toUpperCase().slice(0, 64)
        : existing?.defaultGeo || 'ALL';

    const weightRaw = Number(body.defaultWeight);
    const defaultWeight =
      Number.isFinite(weightRaw) && weightRaw >= 1 && weightRaw <= 10000
        ? Math.round(weightRaw)
        : existing?.defaultWeight || 100;

    const vcheckEnabled =
      body.vcheckEnabled !== undefined ? Boolean(body.vcheckEnabled) : Boolean(existing?.vcheckEnabled);

    const vcheckIncludeJsToken =
      body.vcheckIncludeJsToken !== undefined
        ? Boolean(body.vcheckIncludeJsToken)
        : Boolean(existing?.vcheckIncludeJsToken);

    const vcheckDynamicRedirect =
      body.vcheckDynamicRedirect !== undefined
        ? Boolean(body.vcheckDynamicRedirect)
        : Boolean(existing?.vcheckDynamicRedirect);

    let vcheckKid = existing?.vcheckKid || '';
    if (body.vcheckKid !== undefined) {
      const candidateKid = String(body.vcheckKid).trim();
      if (candidateKid && !/^[a-zA-Z0-9_-]{1,64}$/.test(candidateKid)) {
        return { ok: false, error: 'kid должен содержать только буквы, цифры, _ или - (до 64 символов)' };
      }
      vcheckKid = candidateKid;
    }
    if (!vcheckKid && parsedParams?.kid) {
      vcheckKid = parsedParams.kid;
    }

    const delayRaw = Number(body.vcheckDelayMs);
    const vcheckDelayMs =
      Number.isFinite(delayRaw) && delayRaw >= 1000 && delayRaw <= 120000
        ? Math.round(delayRaw)
        : existing?.vcheckDelayMs || 10000;

    return {
      ok: true,
      config: {
        apiUrl,
        targetOutId,
        targetSchemaId,
        defaultGeo,
        defaultWeight,
        mode,
        vcheckEnabled,
        vcheckKid,
        vcheckDelayMs,
        vcheckIncludeJsToken,
        vcheckDynamicRedirect,
        lastSyncedAt: existing?.lastSyncedAt,
        lastStatus: existing?.lastStatus,
        lastMessage: existing?.lastMessage,
        lastFetchedUrl: existing?.lastFetchedUrl,
        lastFetchedCount: existing?.lastFetchedCount,
        lastPreview: existing?.lastPreview,
      },
    };
  }

  async function persistOutApiSyncConfig(config: OutApiSyncConfig): Promise<void> {
    const db = getDb();
    db.outApiSync = config;
    if (isPostgresEnabled()) {
      await pgSetMeta('out_api_sync', JSON.stringify(config));
    } else {
      saveStoreNow();
    }
  }

  app.get('/api/uptime/api-sync', (_req, res) => {
    const db = getDb();
    res.json({
      config: toPublicOutApiSync(db.outApiSync, db.outs, db.schemas),
      outs: db.outs,
      schemas: db.schemas,
    });
  });

  app.put(
    '/api/uptime/api-sync',
    asyncHandler(async (req, res) => {
      const db = getDb();
      const draft = resolveApiSyncDraft((req.body || {}) as Record<string, unknown>, db.outApiSync, db.outs, db.schemas);
      if (!draft.ok) {
        res.status(400).json({ error: draft.error });
        return;
      }
      await persistOutApiSyncConfig(draft.config);
      res.json({
        config: toPublicOutApiSync(draft.config, db.outs, db.schemas),
        outs: db.outs,
        schemas: db.schemas,
      });
    }),
  );

  app.post(
    '/api/uptime/api-sync/fetch',
    asyncHandler(async (req, res) => {
      const db = getDb();
      const body = (req.body || {}) as Record<string, unknown>;
      const draft = resolveApiSyncDraft(body, db.outApiSync, db.outs, db.schemas);
      if (!draft.ok) {
        res.status(400).json({ error: draft.error });
        return;
      }
      const config = draft.config;
      const selectedUrl = typeof body.selectedUrl === 'string' ? body.selectedUrl.trim() : '';

      // Direct apply of a single previewed URL into targetOutId
      if (selectedUrl) {
        if (!isValidHttpUrl(selectedUrl) || selectedUrl.length > 2048 || selectedUrl.includes('=***')) {
          res.status(400).json({ error: 'Выбранный URL некорректен или содержит скрытый токен (используйте «Загрузить и обновить»)' });
          return;
        }
        const targetOut = db.outs.find((o) => o.id === config.targetOutId);
        if (!targetOut) {
          res.status(404).json({ error: `Аут #${config.targetOutId} не найден` });
          return;
        }

        targetOut.url = selectedUrl;
        targetOut.active = true;
        targetOut.upbotDisabled = false;
        if (isPostgresEnabled()) {
          await pgUpdateOut(targetOut);
        } else {
          saveStoreNow();
        }

        const selectedKid = typeof body.selectedKid === 'string' ? body.selectedKid.trim() : '';
        if (selectedKid && /^[a-zA-Z0-9_-]{1,64}$/.test(selectedKid)) {
          config.vcheckKid = selectedKid;
        }
        const nowIso = new Date().toISOString();
        const message = `URL подставлен в аут #${targetOut.id}`;
        config.lastSyncedAt = nowIso;
        config.lastStatus = 'ok';
        config.lastMessage = message;
        config.lastFetchedUrl = selectedUrl;
        await persistOutApiSyncConfig(config);

        res.json({
          items: [],
          appliedCount: 1,
          updatedOutId: targetOut.id,
          message,
          preview: config.lastPreview || '',
          statusCode: 200,
          contentType: 'application/json',
          config: toPublicOutApiSync(config, db.outs, db.schemas),
          outs: db.outs,
        });
        return;
      }

      if (!config.apiUrl) {
        res.status(400).json({ error: 'Сначала укажите URL внешнего API' });
        return;
      }

      const apply = Boolean(body.apply);
      const reqHost = (req.headers.host || '').split(':')[0].toLowerCase();
      const nowIso = new Date().toISOString();

      // Special mode: build the payable partner /api/vcheck URL from saved API params + kid (+ optional fresh jstoken)
      if (config.mode === 'vcheck_url') {
        const parsedBase = parseApiBaseParams(config.apiUrl);
        if (!parsedBase) {
          res.status(400).json({ error: 'В URL API должны быть параметры token, uid и sid' });
          return;
        }

        let effectiveKid = config.vcheckKid || parsedBase.kid || '';
        let previewText = '';
        let statusCode = 200;
        let contentType = 'application/json';

        // If user provided a /api/campaign endpoint, softly fetch it to pick up fresh kid if available
        let apiPathname = '';
        try {
          apiPathname = new URL(config.apiUrl).pathname.toLowerCase();
        } catch {
          apiPathname = '';
        }
        if (apiPathname !== '/api/vcheck') {
          try {
            const fetched = await fetchAndExtractCampaignUrls(config.apiUrl, reqHost);
            previewText = fetched.preview;
            statusCode = fetched.statusCode;
            contentType = fetched.contentType;
            const foundKid = fetched.items.find((it) => Boolean(it.kid))?.kid;
            if (foundKid) {
              effectiveKid = foundKid;
            }
          } catch (err) {
            previewText = redactSensitiveUrl(err instanceof Error ? err.message : '');
          }
        }

        if (!effectiveKid) {
          const msg = 'Не удалось определить kid — укажите ID кампании (kid) в поле ниже';
          config.lastSyncedAt = nowIso;
          config.lastStatus = 'empty';
          config.lastMessage = msg;
          config.lastPreview = previewText;
          await persistOutApiSyncConfig(config);
          res.status(400).json({
            error: msg,
            preview: previewText,
            config: toPublicOutApiSync(config, db.outs, db.schemas),
          });
          return;
        }

        let jsToken: string | undefined;
        if (config.vcheckIncludeJsToken) {
          const ua = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '';
          const tRes = await requestVcheckToken(config.apiUrl, effectiveKid, ua);
          if (!tRes.ok) {
            const msg = `Не удалось получить свежий jstoken: ${tRes.error}`;
            config.lastSyncedAt = nowIso;
            config.lastStatus = 'error';
            config.lastMessage = msg;
            await persistOutApiSyncConfig(config);
            res.status(502).json({
              error: msg,
              config: toPublicOutApiSync(config, db.outs, db.schemas),
            });
            return;
          }
          jsToken = tRes.jsToken;
        }

        const partnerUrl = buildPartnerVcheckUrl(config.apiUrl, effectiveKid, jsToken);
        if (!partnerUrl || !isValidHttpUrl(partnerUrl)) {
          res.status(400).json({ error: 'Не удалось сформировать URL партнёрки' });
          return;
        }

        config.vcheckKid = effectiveKid;
        let appliedCount = 0;
        let updatedOutId: number | null = null;
        let message = '';

        if (!apply) {
          config.lastStatus = 'ok';
          message = `Сформирована vcheck-ссылка партнёрки (kid=${effectiveKid}${jsToken ? ', свежий jstoken получен' : ''}) — предпросмотр`;
        } else {
          const targetOut = db.outs.find((o) => o.id === config.targetOutId);
          if (!targetOut) {
            res.status(404).json({ error: `Аут #${config.targetOutId} не найден` });
            return;
          }
          targetOut.url = partnerUrl;
          targetOut.active = true;
          targetOut.upbotDisabled = false;
          if (isPostgresEnabled()) {
            await pgUpdateOut(targetOut);
          } else {
            saveStoreNow();
          }
          appliedCount = 1;
          updatedOutId = targetOut.id;
          config.lastStatus = 'ok';
          config.lastFetchedUrl = redactSensitiveUrl(partnerUrl);
          message = `Аут #${targetOut.id} обновлён ссылкой партнёрки /api/vcheck (kid=${effectiveKid}${jsToken ? ', свежий jstoken' : ''})`;
        }

        config.lastSyncedAt = nowIso;
        config.lastMessage = message;
        config.lastFetchedCount = 1;
        config.lastPreview = previewText || redactSensitiveUrl(partnerUrl);
        await persistOutApiSyncConfig(config);

        res.json({
          items: [
            {
              url: redactSensitiveUrl(partnerUrl),
              title: jsToken ? 'vcheck + jstoken' : 'vcheck',
              kid: effectiveKid,
              source: 'json',
            },
          ],
          appliedCount,
          updatedOutId,
          message,
          preview: config.lastPreview,
          statusCode,
          contentType,
          config: toPublicOutApiSync(config, db.outs, db.schemas),
          outs: db.outs,
        });
        return;
      }

      let fetchResult;
      try {
        fetchResult = await fetchAndExtractCampaignUrls(config.apiUrl, reqHost);
      } catch (err) {
        const msg = redactSensitiveUrl(err instanceof Error ? err.message : 'Ошибка запроса к API');
        config.lastSyncedAt = nowIso;
        config.lastStatus = 'error';
        config.lastMessage = msg;
        await persistOutApiSyncConfig(config);
        res.status(502).json({ error: msg, config: toPublicOutApiSync(config, db.outs, db.schemas) });
        return;
      }

      let appliedCount = 0;
      let updatedOutId: number | null = null;
      let message = '';

      if (fetchResult.items.length === 0) {
        config.lastStatus = 'empty';
        message = `Ответ получен (HTTP ${fetchResult.statusCode}), но подходящие ссылки не найдены — проверьте предпросмотр ответа`;
      } else if (!apply) {
        config.lastStatus = 'ok';
        message = `Найдено ссылок: ${fetchResult.items.length} (предпросмотр без изменений)`;
      } else if (config.mode === 'replace') {
        const targetOut = db.outs.find((o) => o.id === config.targetOutId);
        if (!targetOut) {
          config.lastSyncedAt = nowIso;
          config.lastStatus = 'error';
          config.lastMessage = `Аут #${config.targetOutId} не найден`;
          config.lastPreview = fetchResult.preview;
          config.lastFetchedCount = fetchResult.items.length;
          await persistOutApiSyncConfig(config);
          res.status(404).json({
            error: config.lastMessage,
            items: fetchResult.items,
            preview: fetchResult.preview,
            config: toPublicOutApiSync(config, db.outs, db.schemas),
          });
          return;
        }
        const chosen = fetchResult.items[0];
        targetOut.url = chosen.url;
        targetOut.active = true;
        targetOut.upbotDisabled = false;
        if (isPostgresEnabled()) {
          await pgUpdateOut(targetOut);
        } else {
          saveStoreNow();
        }
        if (chosen.kid) {
          config.vcheckKid = chosen.kid;
        }
        appliedCount = 1;
        updatedOutId = targetOut.id;
        config.lastStatus = 'ok';
        config.lastFetchedUrl = chosen.url;
        message = `Аут #${targetOut.id} обновлён (найдено ссылок: ${fetchResult.items.length})`;
      } else {
        const targetSchema = db.schemas.find((s) => s.id === config.targetSchemaId);
        if (!targetSchema) {
          config.lastSyncedAt = nowIso;
          config.lastStatus = 'error';
          config.lastMessage = `Схема #${config.targetSchemaId} не найдена`;
          await persistOutApiSyncConfig(config);
          res.status(404).json({ error: config.lastMessage, config: toPublicOutApiSync(config, db.outs, db.schemas) });
          return;
        }

        const existingUrls = new Set(
          db.outs
            .filter((o) => o.schemaId === targetSchema.id)
            .map((o) => o.url.trim().toLowerCase().replace(/\/+$/, '')),
        );

        let added = 0;
        let skippedExisting = 0;
        for (const item of fetchResult.items) {
          const norm = item.url.trim().toLowerCase().replace(/\/+$/, '');
          if (existingUrls.has(norm)) {
            skippedExisting++;
            continue;
          }
          const newOutData: Omit<TdsOut, 'id'> = {
            schemaId: targetSchema.id,
            url: item.url,
            active: true,
            upbotDisabled: false,
            geo: item.geo || config.defaultGeo || 'ALL',
            isParam: true,
            emptyRef: '',
            reserved: false,
            redirType: 'location',
            exitOut: false,
            weight: config.defaultWeight || 100,
            changeRef: false,
            isSale: false,
            saleLimit: 0,
            hits: 0,
            unics: 0,
            filterIds: [],
            note: item.title ? `API: ${item.title.slice(0, 120)}` : 'Добавлено из API',
          };
          if (isPostgresEnabled()) {
            const created = await pgCreateOut(newOutData);
            db.outs.push(created);
          } else {
            const created: TdsOut = { id: db.nextOutId++, ...newOutData };
            db.outs.push(created);
          }
          existingUrls.add(norm);
          added++;
        }
        if (!isPostgresEnabled() && added > 0) {
          saveStoreNow();
        }
        appliedCount = added;
        config.lastStatus = 'ok';
        config.lastFetchedUrl = fetchResult.items[0]?.url;
        message =
          added > 0
            ? `Добавлено аутов в схему #${targetSchema.id}: ${added}` +
              (skippedExisting > 0 ? ` (дубликатов пропущено: ${skippedExisting})` : '')
            : `Новых ссылок нет (все ${skippedExisting} уже есть в схеме #${targetSchema.id})`;
      }

      config.lastSyncedAt = nowIso;
      config.lastMessage = message;
      config.lastFetchedCount = fetchResult.items.length;
      config.lastPreview = fetchResult.preview;
      await persistOutApiSyncConfig(config);

      res.json({
        items: fetchResult.items,
        appliedCount,
        updatedOutId,
        message,
        preview: fetchResult.preview,
        statusCode: fetchResult.statusCode,
        contentType: fetchResult.contentType,
        config: toPublicOutApiSync(config, db.outs, db.schemas),
        outs: db.outs,
      });
    }),
  );

  // SETTINGS
  app.get('/api/settings', (_req, res) => {
    const db = getDb();
    res.json({
      settings: db.settings,
      legacyAssets: {
        ...getGeoIndexStats(ROOT_DIR),
        ppcKeysFileCount: getPpcKeysFileCount(),
      },
      envPasswordManaged: getEnvAdminPassword().length > 0,
    });
  });

  app.put(
    '/api/settings',
    asyncHandler(async (req, res) => {
      const db = getDb();
      const s = req.body || {};
      if (s.reservedUrl !== undefined) {
        if (!isValidHttpUrl(String(s.reservedUrl))) {
          res.status(400).json({ error: 'Резервный URL должен начинаться с http:// или https://' });
          return;
        }
        db.settings.reservedUrl = String(s.reservedUrl).trim();
      }
      if (s.noCookiesBotUrl !== undefined) {
        if (!isValidHttpUrl(String(s.noCookiesBotUrl))) {
          res.status(400).json({ error: 'URL для ботов должен начинаться с http:// или https://' });
          return;
        }
        db.settings.noCookiesBotUrl = String(s.noCookiesBotUrl).trim();
      }
      if (s.reservedSendParam !== undefined) db.settings.reservedSendParam = Boolean(s.reservedSendParam);
      if (s.noGeoIp === 'allow' || s.noGeoIp === 'block') db.settings.noGeoIp = s.noGeoIp;
      if (s.geoIpMode === 'auto' || s.geoIpMode === 'cloudflare' || s.geoIpMode === 'vercel' || s.geoIpMode === 'worldip') {
        db.settings.geoIpMode = s.geoIpMode;
      }
      if (s.userUnicTime !== undefined) {
        db.settings.userUnicTime = Math.max(60, Math.min(31536000, Math.round(Number(s.userUnicTime) || 86400)));
      }
      if (s.noCookiesBot !== undefined) db.settings.noCookiesBot = Boolean(s.noCookiesBot);
      if (s.botIsStats !== undefined) db.settings.botIsStats = Boolean(s.botIsStats);
      if (s.timeOffset !== undefined) db.settings.timeOffset = Math.max(-12, Math.min(14, Math.round(Number(s.timeOffset) || 0)));
      if (s.statsRowsPerPage !== undefined) {
        db.settings.statsRowsPerPage = Math.max(10, Math.min(200, Math.round(Number(s.statsRowsPerPage) || 50)));
      }
      if (Array.isArray(s.ppcKeys)) {
        db.settings.ppcKeys = s.ppcKeys
          .map((k: unknown) => String(k).trim())
          .filter((k: string) => k.length > 0 && k.length <= 120)
          .slice(0, 500);
      }
      if (isPostgresEnabled()) {
        await pgSetMeta('settings', JSON.stringify(db.settings));
      } else {
        saveStoreNow();
      }
      res.json({ settings: db.settings });
    }),
  );

  // Demo traffic seeder (explicit user action)
  app.post(
    '/api/demo/seed',
    asyncHandler(async (_req, res) => {
      const generated = await seedDemoTrafficAsync();
      res.json({ generated });
    }),
  );

  // Centralized error handler for API/redirect errors (never leaks raw DB details)
  app.use((err: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[SimpleTDS] Request error:', err instanceof Error ? err.message : String(err));
    if (res.headersSent) return;
    if (req.path.startsWith('/api')) {
      res.status(500).json({ error: 'Внутренняя ошибка сервера. Проверьте подключение к базе данных.' });
      return;
    }
    res.status(500).send('Internal Server Error');
  });

  // Frontend serving (NEVER serve project root!)
  const distDir = path.join(ROOT_DIR, 'dist');
  const isProd = process.env.NODE_ENV === 'production' || (fs.existsSync(distDir) && process.env.VITE_DEV !== 'true');

  if (!IS_VERCEL) {
    if (process.env.NODE_ENV !== 'production') {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          hmr: false,
          ws: false,
          watch: null,
        },
        appType: 'spa',
      });
      app.get('/@vite/client', async (_req, res, next) => {
        try {
          const result = await vite.transformRequest('/@vite/client');
          if (!result) return next();
          const patched = result.code.replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR disabled */',
          );
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache');
          res.send(patched);
        } catch (err) {
          next(err);
        }
      });
      app.use(vite.middlewares);
    } else if (isProd) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  return app;
}

let cachedAppPromise: Promise<express.Express> | null = null;

export function getApp(): Promise<express.Express> {
  if (!cachedAppPromise) {
    cachedAppPromise = createApp();
  }
  return cachedAppPromise;
}

if (!IS_VERCEL) {
  getApp()
    .then((app) => {
      app.listen(PORT, '0.0.0.0', () => {
        console.log(`[SimpleTDS] Server running on http://0.0.0.0:${PORT}`);
      });
    })
    .catch((err) => {
      console.error('[SimpleTDS] Fatal startup error:', err);
      process.exit(1);
    });
}
