import type { OutApiSyncItem } from '../src/types/tds.ts';
import { isValidHttpUrl, validateOutboundUrlForFetch } from './security.ts';

const MAX_RESPONSE_BYTES = 512 * 1024;
const MAX_EXTRACTED_ITEMS = 50;
const FETCH_TIMEOUT_MS = 8000;
const MAX_REDIRECTS = 3;
const PREVIEW_MAX_CHARS = 500;

const SENSITIVE_PARAM_NAMES = new Set([
  'token',
  'api_key',
  'apikey',
  'key',
  'secret',
  'password',
  'passwd',
  'auth',
  'access_token',
  'refresh_token',
  'jstoken',
  'sig',
  'signature',
]);

const PREFERRED_URL_KEYS = new Set([
  'url',
  'link',
  'click_url',
  'clickurl',
  'target',
  'target_url',
  'href',
  'redirect',
  'redirect_url',
  'landing',
  'landing_url',
  'forcedtextlink',
  'campaign_url',
  'offer_url',
  'dest',
  'destination',
]);

export function redactSensitiveUrl(input: string): string {
  if (!input) return '';
  let text = String(input);

  // Redact known sensitive query parameters inside any URL-like substring
  text = text.replace(/([?&])([a-zA-Z0-9_-]+)=([^&#\s"'<>]*)/g, (full, sep: string, rawKey: string) => {
    if (SENSITIVE_PARAM_NAMES.has(rawKey.toLowerCase())) {
      return `${sep}${rawKey}=***`;
    }
    return full;
  });

  // Also catch standalone JSON/text key-value pairs for token-like keys
  text = text.replace(
    /("(?:token|api_key|apikey|secret|password|access_token)"\s*:\s*")([^"]*)(")/gi,
    '$1***$3',
  );

  return text;
}

function decodeBasicHtmlEntities(value: string): string {
  return value
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');
}

function cleanCandidateUrl(raw: string): string {
  let u = decodeBasicHtmlEntities(raw.trim());
  // Strip trailing punctuation commonly attached in plain text
  u = u.replace(/[),.;\]'"]+$/g, '');
  return u;
}

function normalizeUrlForCompare(raw: string): string {
  try {
    const parsed = new URL(raw.trim());
    parsed.hash = '';
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return raw.trim().replace(/\/+$/, '');
  }
}

function pickStringField(obj: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim()) {
      return val.trim().slice(0, 140);
    }
  }
  return undefined;
}

function isLikelyCampaignUrl(url: string, apiNormalized: string): boolean {
  if (!isValidHttpUrl(url)) return false;
  if (url.length > 2048) return false;
  const normalized = normalizeUrlForCompare(url);
  if (normalized === apiNormalized) return false;
  try {
    const parsed = new URL(url);
    if (!parsed.hostname || !parsed.hostname.includes('.')) return false;
    return true;
  } catch {
    return false;
  }
}

function extractKidFromUrl(rawUrl: string): string | undefined {
  try {
    const parsed = new URL(rawUrl);
    const k = parsed.searchParams.get('kid') || parsed.searchParams.get('campaign_id');
    if (k && /^[a-zA-Z0-9_-]{1,64}$/.test(k.trim())) return k.trim();
  } catch {
    // ignore invalid URL
  }
  return undefined;
}

function extractFromJsonNode(
  node: unknown,
  addItem: (url: string, source: 'json', meta?: { title?: string; geo?: string; kid?: string }) => void,
  depth = 0,
): void {
  if (depth > 8 || node === null || node === undefined) return;

  if (typeof node === 'string') {
    const trimmed = node.trim();
    if (/^https?:\/\//i.test(trimmed)) {
      addItem(trimmed, 'json');
    } else if (trimmed.includes('<a ') || trimmed.includes('http://') || trimmed.includes('https://')) {
      extractFromHtmlAndText(trimmed, (url, _src, meta) => addItem(url, 'json', meta));
    }
    return;
  }

  if (Array.isArray(node)) {
    for (const el of node) {
      extractFromJsonNode(el, addItem, depth + 1);
    }
    return;
  }

  if (typeof node === 'object') {
    const record = node as Record<string, unknown>;
    const title = pickStringField(record, ['title', 'name', 'label', 'anchor', 'text', 'description', 'campaign']);
    const geoRaw = pickStringField(record, ['geo', 'country', 'countries', 'target_geo']);
    const geo = geoRaw ? geoRaw.toUpperCase().slice(0, 64) : undefined;
    const rawKidVal = record.kid ?? record.kampagne_id ?? record.campaign_id ?? record.campaignId;
    const kid =
      (typeof rawKidVal === 'string' || typeof rawKidVal === 'number') &&
      /^[a-zA-Z0-9_-]{1,64}$/.test(String(rawKidVal).trim())
        ? String(rawKidVal).trim()
        : undefined;

    // First pass: preferred URL fields on this object so title/geo/kid attach cleanly
    for (const [k, v] of Object.entries(record)) {
      if (typeof v === 'string' && PREFERRED_URL_KEYS.has(k.toLowerCase())) {
        const candidate = v.trim();
        if (/^https?:\/\//i.test(candidate)) {
          addItem(candidate, 'json', { title, geo, kid });
        } else if (candidate.includes('http://') || candidate.includes('https://')) {
          extractFromHtmlAndText(candidate, (url) => addItem(url, 'json', { title, geo, kid }));
        }
      }
    }

    // Second pass: recurse into all fields
    for (const [k, v] of Object.entries(record)) {
      if (typeof v === 'string' && PREFERRED_URL_KEYS.has(k.toLowerCase())) {
        continue;
      }
      extractFromJsonNode(v, addItem, depth + 1);
    }
  }
}

function extractFromHtmlAndText(
  body: string,
  addItem: (url: string, source: 'html' | 'text', meta?: { title?: string }) => void,
): void {
  // 1) HTML anchor tags <a ... href="..." ...>text</a>
  const anchorRe = /<a\b[^>]*\bhref\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s"'=<>`]+))[^>]*>([\s\S]*?)<\/a>/gi;
  let anchorMatch: RegExpExecArray | null;
  while ((anchorMatch = anchorRe.exec(body)) !== null) {
    const rawHref = anchorMatch[1] || anchorMatch[2] || anchorMatch[3] || '';
    const innerText = (anchorMatch[4] || '').replace(/<[^>]*>/g, '').trim().slice(0, 140);
    if (rawHref && /^https?:\/\//i.test(rawHref.trim())) {
      addItem(rawHref, 'html', innerText ? { title: innerText } : undefined);
    }
  }

  // 2) Plain text / CSV / line-delimited URLs
  const urlRe = /https?:\/\/[^\s"'<>`\\]+/gi;
  let urlMatch: RegExpExecArray | null;
  while ((urlMatch = urlRe.exec(body)) !== null) {
    addItem(urlMatch[0], 'text');
  }
}

export function extractCampaignUrlsFromResponse(
  rawBody: string,
  contentType: string,
  apiUrl: string,
): OutApiSyncItem[] {
  const apiNormalized = normalizeUrlForCompare(apiUrl);
  const seen = new Set<string>();
  const items: OutApiSyncItem[] = [];

  const addItem = (
    rawUrl: string,
    source: 'json' | 'html' | 'text',
    meta?: { title?: string; geo?: string; kid?: string },
  ) => {
    if (items.length >= MAX_EXTRACTED_ITEMS) return;
    const cleaned = cleanCandidateUrl(rawUrl);
    if (!isLikelyCampaignUrl(cleaned, apiNormalized)) return;
    const key = normalizeUrlForCompare(cleaned);
    if (seen.has(key)) return;
    seen.add(key);
    const resolvedKid = meta?.kid || extractKidFromUrl(cleaned);
    items.push({
      url: cleaned,
      source,
      ...(meta?.title ? { title: meta.title } : {}),
      ...(meta?.geo ? { geo: meta.geo } : {}),
      ...(resolvedKid ? { kid: resolvedKid } : {}),
    });
  };

  const trimmed = rawBody.trim();
  const looksJson =
    contentType.toLowerCase().includes('json') ||
    trimmed.startsWith('{') ||
    trimmed.startsWith('[');

  if (looksJson) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      extractFromJsonNode(parsed, addItem);
    } catch {
      // Fallback to text/html extraction below if JSON was malformed
    }
  }

  if (items.length === 0) {
    extractFromHtmlAndText(trimmed, addItem);
  }

  return items;
}

async function readResponseWithCap(resp: Response, maxBytes: number): Promise<string> {
  if (!resp.body) {
    const text = await resp.text();
    if (Buffer.byteLength(text, 'utf8') > maxBytes) {
      throw new Error('Ответ API превышает допустимый лимит (512 КБ)');
    }
    return text;
  }

  const reader = resp.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error('Ответ API превышает допустимый лимит (512 КБ)');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
}

export interface ApiSyncFetchResponse {
  items: OutApiSyncItem[];
  statusCode: number;
  contentType: string;
  preview: string;
}

export async function fetchAndExtractCampaignUrls(
  rawApiUrl: string,
  reqHost?: string,
): Promise<ApiSyncFetchResponse> {
  const cleanedApiUrl = (rawApiUrl || '').trim();
  if (!cleanedApiUrl) {
    throw new Error('Не указан URL API');
  }

  let currentUrl = cleanedApiUrl;
  let finalResp: Response | null = null;
  let finalUrlStr = cleanedApiUrl;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const check = await validateOutboundUrlForFetch(currentUrl);
      if (!check.ok || !check.url) {
        throw new Error(check.reason || 'Недопустимый URL API');
      }
      if (reqHost && check.url.hostname.toLowerCase() === reqHost.toLowerCase()) {
        throw new Error('Запрещён запрос к этому же серверу');
      }

      finalUrlStr = check.url.toString();
      const resp = await fetch(finalUrlStr, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'SimpleTDS-UptimeBot/2.0',
          Accept: 'application/json, text/plain, text/html;q=0.9, */*;q=0.5',
        },
      });

      if (resp.status >= 300 && resp.status < 400) {
        const location = resp.headers.get('location');
        if (!location) {
          throw new Error(`API вернул редирект HTTP ${resp.status} без заголовка Location`);
        }
        if (hop === MAX_REDIRECTS) {
          throw new Error('Слишком много редиректов от API');
        }
        currentUrl = new URL(location, finalUrlStr).toString();
        continue;
      }

      finalResp = resp;
      break;
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Таймаут запроса к API (8с)');
    }
    if (err instanceof Error) {
      throw new Error(redactSensitiveUrl(err.message));
    }
    throw new Error('Ошибка соединения с API');
  } finally {
    clearTimeout(timer);
  }

  if (!finalResp) {
    throw new Error('Не удалось получить ответ от API');
  }

  const contentType = finalResp.headers.get('content-type') || 'text/plain';
  if (finalResp.status < 200 || finalResp.status >= 300) {
    throw new Error(`API вернул ошибку HTTP ${finalResp.status}`);
  }

  const rawBody = await readResponseWithCap(finalResp, MAX_RESPONSE_BYTES);
  const items = extractCampaignUrlsFromResponse(rawBody, contentType, finalUrlStr);
  const redactedPreview = redactSensitiveUrl(rawBody.trim()).slice(0, PREVIEW_MAX_CHARS);

  return {
    items,
    statusCode: finalResp.status,
    contentType,
    preview: redactedPreview,
  };
}

export interface ParsedApiBaseParams {
  origin: string;
  token: string;
  uid: string;
  sid: string;
  typ: string;
  kid?: string;
}

export function parseApiBaseParams(apiUrl: string): ParsedApiBaseParams | null {
  try {
    const parsed = new URL((apiUrl || '').trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const token = parsed.searchParams.get('token') || '';
    const uid = parsed.searchParams.get('uid') || '';
    const sid = parsed.searchParams.get('sid') || '';
    const typ = parsed.searchParams.get('typ') || parsed.searchParams.get('werbeart') || '';
    const rawKid = (parsed.searchParams.get('kid') || '').trim();
    const kid = rawKid && /^[a-zA-Z0-9_-]{1,64}$/.test(rawKid) ? rawKid : undefined;
    if (!token || !uid || !sid) return null;
    return {
      origin: parsed.origin,
      token,
      uid,
      sid,
      typ: typ || 'forcedtextlink',
      ...(kid ? { kid } : {}),
    };
  } catch {
    return null;
  }
}

export function buildPartnerVcheckUrl(apiUrl: string, kidOverride?: string, jsToken?: string): string | null {
  const params = parseApiBaseParams(apiUrl);
  if (!params) return null;
  const cleanKid = (kidOverride || params.kid || '').trim();
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(cleanKid)) return null;

  const endpoint = new URL('/api/vcheck', params.origin);
  endpoint.searchParams.set('token', params.token);
  if (jsToken && jsToken.trim()) {
    endpoint.searchParams.set('jstoken', jsToken.trim());
  }
  endpoint.searchParams.set('uid', params.uid);
  endpoint.searchParams.set('sid', params.sid);
  endpoint.searchParams.set('kid', cleanKid);
  endpoint.searchParams.set('werbeart', params.typ);
  return endpoint.toString();
}

export async function requestVcheckToken(
  apiUrl: string,
  kid: string,
  clientUa?: string,
): Promise<{ ok: true; jsToken: string } | { ok: false; error: string }> {
  const params = parseApiBaseParams(apiUrl);
  if (!params) return { ok: false, error: 'Недостаточно параметров в URL API' };
  const cleanKid = (kid || '').trim();
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(cleanKid)) {
    return { ok: false, error: 'Некорректный kid' };
  }

  const endpoint = new URL('/api/token', params.origin);
  endpoint.searchParams.set('token', params.token);
  endpoint.searchParams.set('uid', params.uid);
  endpoint.searchParams.set('sid', params.sid);
  endpoint.searchParams.set('kid', cleanKid);
  endpoint.searchParams.set('typ', params.typ);

  const check = await validateOutboundUrlForFetch(endpoint.toString());
  if (!check.ok || !check.url) {
    return { ok: false, error: check.reason || 'Недопустимый адрес API' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const resp = await fetch(check.url.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: controller.signal,
      headers: {
        'User-Agent': (clientUa || 'SimpleTDS-UptimeBot/2.0').replace(/[\r\n]+/g, ' ').slice(0, 512),
        Accept: 'application/json',
      },
    });
    if (resp.status < 200 || resp.status >= 300) {
      return { ok: false, error: `HTTP ${resp.status}` };
    }
    const text = await readResponseWithCap(resp, 64 * 1024);
    const data = JSON.parse(text) as { token?: unknown };
    if (typeof data?.token !== 'string' || !data.token.trim()) {
      return { ok: false, error: 'API не вернул jstoken' };
    }
    return { ok: true, jsToken: data.token.trim().slice(0, 512) };
  } catch (err) {
    return { ok: false, error: redactSensitiveUrl(err instanceof Error ? err.message : 'Ошибка запроса токена') };
  } finally {
    clearTimeout(timer);
  }
}

export async function sendVcheckConfirm(
  apiUrl: string,
  jsToken: string,
  kid: string,
  clientUa?: string,
): Promise<{ ok: boolean; status?: number; error?: string }> {
  const params = parseApiBaseParams(apiUrl);
  if (!params) return { ok: false, error: 'Недостаточно параметров в URL API' };
  const cleanKid = (kid || '').trim();
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(cleanKid) || !jsToken.trim()) {
    return { ok: false, error: 'Некорректные параметры подтверждения' };
  }

  const endpoint = new URL('/api/vcheck', params.origin);
  endpoint.searchParams.set('token', params.token);
  endpoint.searchParams.set('jstoken', jsToken.trim());
  endpoint.searchParams.set('uid', params.uid);
  endpoint.searchParams.set('sid', params.sid);
  endpoint.searchParams.set('kid', cleanKid);
  endpoint.searchParams.set('werbeart', params.typ);

  const check = await validateOutboundUrlForFetch(endpoint.toString());
  if (!check.ok || !check.url) {
    return { ok: false, error: check.reason || 'Недопустимый адрес API' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const resp = await fetch(check.url.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: controller.signal,
      headers: {
        'User-Agent': (clientUa || 'SimpleTDS-UptimeBot/2.0').replace(/[\r\n]+/g, ' ').slice(0, 512),
      },
    });
    return { ok: resp.status >= 200 && resp.status < 300, status: resp.status };
  } catch (err) {
    return { ok: false, error: redactSensitiveUrl(err instanceof Error ? err.message : 'Ошибка vcheck') };
  } finally {
    clearTimeout(timer);
  }
}
