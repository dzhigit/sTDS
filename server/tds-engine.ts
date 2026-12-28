import type {
  RedirectType,
  SimulationFilterTrace,
  SimulationOutTrace,
  SimulationResult,
  TdsFilter,
  TdsOut,
  TdsStatEntry,
} from '../src/types/tds.ts';
import { getCountryNameFallback, ipv4ToUint32, resolveGeoIp } from './geoip.ts';
import {
  escapeHtml,
  isValidHttpUrl,
  matchWildcard,
  stripSqlXssNoise,
} from './security.ts';
import { isPostgresEnabled } from './postgres.ts';
import { getDb, recordStatEntry, saveStoreNow } from './store.ts';

export interface IncomingTrafficInput {
  schemaId: number;
  ip: string;
  ua: string;
  referer: string;
  sref: string;
  headerCountry?: { cf?: string; vercel?: string };
  queryParams: Record<string, string>;
  visitedOutIds: number[];
  schemaVisited: boolean;
  hasGoggleCookie: boolean;
  dryRun: boolean;
}

export interface RoutingDecision {
  result: SimulationResult;
  updatedVisitedIds: number[];
  markSchemaVisited: boolean;
  cookieMaxAgeSec: number;
  incrementUnic: boolean;
  pendingStat: Omit<TdsStatEntry, 'id'> | null;
}

const KNOWN_BOT_UA_RE = /(googlebot|yandexbot|bingbot|slurp|duckduckbot|baiduspider|facebookexternalhit|twitterbot|telegrambot|crawler|spider|curl\/|wget\/|python-requests)/i;

export function parseSearchEngine(referer: string): { se: string; keyword: string } {
  if (!referer) return { se: '', keyword: '' };
  let parsed: URL;
  try {
    parsed = new URL(referer);
  } catch {
    return { se: '', keyword: '' };
  }
  const host = parsed.hostname.toLowerCase();
  const qParams = parsed.searchParams;

  const rules: Array<{ match: RegExp; se: string; keys: string[] }> = [
    { match: /(^|\.)google\./, se: 'Google', keys: ['q', 'query'] },
    { match: /(^|\.)yandex\.|(^|\.)ya\.ru$/, se: 'Yandex', keys: ['text', 'q'] },
    { match: /(^|\.)bing\./, se: 'Bing', keys: ['q'] },
    { match: /(^|\.)yahoo\./, se: 'Yahoo', keys: ['p', 'q'] },
    { match: /(^|\.)mail\.ru$/, se: 'Mail.ru', keys: ['q'] },
    { match: /(^|\.)duckduckgo\./, se: 'DuckDuckGo', keys: ['q'] },
    { match: /(^|\.)rambler\.ru$/, se: 'Rambler', keys: ['query', 'words'] },
    { match: /(^|\.)baidu\.com$/, se: 'Baidu', keys: ['wd', 'word'] },
  ];

  for (const r of rules) {
    if (r.match.test(host)) {
      for (const k of r.keys) {
        const val = qParams.get(k);
        if (val && val.trim()) {
          const cleaned = stripSqlXssNoise(val.replace(/[-+_]+/g, ' ').trim());
          return { se: r.se, keyword: cleaned };
        }
      }
      return { se: r.se, keyword: '' };
    }
  }
  return { se: '', keyword: '' };
}

function evaluateGeo(geoRule: string, country: string, noGeoIp: 'allow' | 'block'): { passed: boolean; reason: string } {
  const normalizedCountry = (country || 'XX').toUpperCase();
  const raw = (geoRule || 'ALL').trim();
  if (!raw) return { passed: true, reason: 'Пустое GEO = ALL' };

  if (normalizedCountry === 'XX' || normalizedCountry === 'LOCAL') {
    if (noGeoIp === 'allow') {
      return { passed: true, reason: `${normalizedCountry} (nogeoip = allow)` };
    }
    const tokens = raw
      .split(',')
      .map((t) => t.trim().toUpperCase())
      .filter(Boolean);
    if (tokens.includes('ALL')) {
      return { passed: true, reason: `${normalizedCountry} разрешён правилом ALL` };
    }
    return { passed: false, reason: `${normalizedCountry} заблокирован (nogeoip = block)` };
  }

  const tokens = raw
    .split(',')
    .map((t) => t.trim().toUpperCase())
    .filter(Boolean);

  if (tokens.includes(normalizedCountry)) {
    return { passed: true, reason: `Страна ${normalizedCountry} явно разрешена` };
  }
  if (tokens.includes(`!${normalizedCountry}`)) {
    return { passed: false, reason: `Страна ${normalizedCountry} исключена (!${normalizedCountry})` };
  }
  if (tokens.includes('ALL')) {
    return { passed: true, reason: `Разрешено правилом ALL` };
  }
  return { passed: false, reason: `Страна ${normalizedCountry} не входит в список (${tokens.join(', ')})` };
}

function evaluateFilter(
  filter: TdsFilter,
  ctx: { ip: string; referer: string; ua: string; normalParams: Record<string, string> },
): SimulationFilterTrace {
  let matched = false;
  let matchDetail = '';

  switch (filter.type) {
    case 'ref_pres':
      matched = Boolean(ctx.referer && ctx.referer.trim());
      matchDetail = matched ? 'Реферер присутствует' : 'Реферер отсутствует';
      break;
    case 'ref_pres_no':
      matched = !ctx.referer || !ctx.referer.trim();
      matchDetail = matched ? 'Реферер пустой' : 'Реферер задан';
      break;
    case 'ip_range': {
      const [minStr, maxStr] = filter.cond.split('-').map((s) => s.trim());
      const ipNum = ipv4ToUint32(ctx.ip);
      const minNum = ipv4ToUint32(minStr || '');
      const maxNum = ipv4ToUint32(maxStr || minStr || '');
      if (ipNum !== null && minNum !== null && maxNum !== null) {
        matched = ipNum >= minNum && ipNum <= maxNum;
        matchDetail = matched ? `IP ${ctx.ip} в диапазоне` : `IP ${ctx.ip} вне диапазона`;
      } else {
        matched = false;
        matchDetail = 'Некорректный IPv4 или диапазон';
      }
      break;
    }
    case 'ref_cont':
      matched = matchWildcard(ctx.referer, filter.cond);
      matchDetail = matched ? `Реферер совпал с «${filter.cond}»` : `Реферер не совпал с «${filter.cond}»`;
      break;
    case 'request': {
      const sepIdx = filter.cond.indexOf('==');
      if (sepIdx > -1) {
        const param = filter.cond.slice(0, sepIdx).trim();
        const expected = filter.cond.slice(sepIdx + 2).trim();
        const actual = ctx.normalParams[param] || '';
        matched = matchWildcard(actual, expected);
        matchDetail = matched ? `${param}="${actual}" совпал` : `${param}="${actual}" не совпал с «${expected}»`;
      } else {
        matched = false;
        matchDetail = 'Формат должен быть param==value';
      }
      break;
    }
    case 'ua_cont':
      matched = matchWildcard(ctx.ua, filter.cond);
      matchDetail = matched ? `UA совпал с «${filter.cond}»` : `UA не совпал с «${filter.cond}»`;
      break;
  }

  const passed = filter.act === 'allow' ? matched : !matched;
  const actionLabel = filter.act === 'allow' ? 'ALLOW' : 'BLOCK';
  return {
    filterId: filter.id,
    name: filter.name,
    type: filter.type,
    cond: filter.cond,
    act: filter.act,
    passed,
    reason: `${actionLabel}: ${matchDetail}`,
  };
}

function buildFinalUrl(
  out: TdsOut | null,
  fallbackUrl: string,
  metaParams: Record<string, string>,
  normalParams: Record<string, string>,
  seKeyword: string,
  forwardParams: boolean,
  ppcKeys: string[],
): string {
  let target = out ? out.url : fallbackUrl;
  let effectiveKey = metaParams['tds-key'] || seKeyword || '';
  effectiveKey = stripSqlXssNoise(effectiveKey.replace(/[-+_]+/g, ' ').trim());

  if (!effectiveKey && ppcKeys.length > 0 && /\{\{(tds-)?key(_en|_ru)?\}\}/i.test(target)) {
    effectiveKey = ppcKeys[Math.floor(Math.random() * ppcKeys.length)] || '';
  }

  // Replace {{tds-*}} macro tokens
  for (const [k, v] of Object.entries(metaParams)) {
    const safeVal = encodeURIComponent(stripSqlXssNoise(v));
    target = target.split(`{{${k}}}`).join(safeVal);
  }

  // Replace {{key}} / {{tds-key}} / {{key_en}} / {{key_ru}}
  const encodedKey = encodeURIComponent(effectiveKey);
  target = target
    .replace(/\{\{key\}\}/gi, encodedKey)
    .replace(/\{\{tds-key\}\}/gi, encodedKey)
    .replace(/\{\{key_en\}\}/gi, encodedKey)
    .replace(/\{\{key_ru\}\}/gi, encodedKey)
    .replace(/\{\{tds-key_en\}\}/gi, encodedKey)
    .replace(/\{\{tds-key_ru\}\}/gi, encodedKey);

  // Append normal GET parameters if enabled
  if (forwardParams) {
    const extraPairs: string[] = [];
    for (const [k, v] of Object.entries(normalParams)) {
      if (k === 'sid' || k === 'sref') continue;
      extraPairs.push(`${encodeURIComponent(k)}=${encodeURIComponent(v)}`);
    }
    if (extraPairs.length > 0) {
      target += (target.includes('?') ? '&' : '?') + extraPairs.join('&');
    }
  }

  return isValidHttpUrl(target) ? target : fallbackUrl;
}

function pickWeighted(candidates: TdsOut[]): TdsOut {
  const totalWeight = candidates.reduce((acc, o) => acc + Math.max(1, Number(o.weight) || 1), 0);
  let r = Math.random() * totalWeight;
  for (const out of candidates) {
    r -= Math.max(1, Number(out.weight) || 1);
    if (r <= 0) return out;
  }
  return candidates[candidates.length - 1];
}

export function routeTraffic(input: IncomingTrafficInput): RoutingDecision {
  const db = getDb();
  const settings = db.settings;
  const schema = db.schemas.find((s) => s.id === input.schemaId) || null;
  const geo = resolveGeoIp(input.ip, input.headerCountry, settings.geoIpMode || 'auto');
  const country = geo.code;
  const countryName = geo.name === 'Unknown' ? getCountryNameFallback(country) : geo.name;
  const countrySource = geo.source;

  // Separate tds-* meta params from regular GET params
  const metaParams: Record<string, string> = {};
  const normalParams: Record<string, string> = {};
  for (const [k, v] of Object.entries(input.queryParams)) {
    const cleanKey = stripSqlXssNoise(k).slice(0, 64);
    const cleanVal = stripSqlXssNoise(v);
    if (!cleanKey) continue;
    if (cleanKey.toLowerCase().startsWith('tds-')) {
      metaParams[cleanKey.toLowerCase()] = cleanVal;
    } else {
      normalParams[cleanKey] = cleanVal;
    }
  }

  // Extract SE info from sref or referer
  const refForSe = (input.sref || input.referer || '').trim();
  const seInfoFromRefRef = parseSearchEngine(refForSe);
  const seInfoFromRef = parseSearchEngine(input.referer || '');
  const detectedSe = seInfoFromRefRef.se || seInfoFromRef.se || '';
  const detectedKeyword = metaParams['tds-key'] || seInfoFromRef.keyword || seInfoFromRefRef.keyword || '';

  // Bot detection
  let isBot = KNOWN_BOT_UA_RE.test(input.ua || '');
  let botReason: string | null = isBot ? 'User-Agent соответствует поисковому боту' : null;
  if (!isBot && settings.noCookiesBot && !input.hasGoggleCookie && !input.dryRun) {
    isBot = true;
    botReason = 'Отсутствует контрольная cookie (nocookies_bot)';
  }

  const baseResult: SimulationResult = {
    schemaId: input.schemaId,
    schemaName: schema ? schema.name : null,
    ip: input.ip,
    country,
    countryName,
    countrySource,
    detectedSe,
    detectedKeyword,
    isBot,
    botReason,
    usedFallback: 'global_reserved',
    selectedOutId: null,
    finalUrl: settings.reservedUrl,
    finalRef: input.referer,
    redirType: 'location',
    traces: [],
  };

  // Handle nocookies bot redirect immediately if configured
  if (!input.dryRun && settings.noCookiesBot && !input.hasGoggleCookie) {
    const finalUrl = isValidHttpUrl(settings.noCookiesBotUrl) ? settings.noCookiesBotUrl : settings.reservedUrl;
    const pendingStat: Omit<TdsStatEntry, 'id'> | null = settings.botIsStats
      ? {
          dt: new Date().toISOString(),
          sid: input.schemaId,
          oid: 0,
          country,
          ip: input.ip,
          ref: input.referer,
          refref: refForSe,
          ua: input.ua,
          se: 'SE/BOT',
          keyword: 'no-cookie',
          outUrl: finalUrl,
          isUnic: false,
          isBot: true,
          redirType: 'location',
        }
      : null;
    if (pendingStat && !isPostgresEnabled()) {
      recordStatEntry(pendingStat);
    }
    return {
      result: { ...baseResult, finalUrl },
      updatedVisitedIds: input.visitedOutIds,
      markSchemaVisited: false,
      cookieMaxAgeSec: settings.userUnicTime,
      incrementUnic: false,
      pendingStat,
    };
  }

  if (!schema) {
    const finalUrl = buildFinalUrl(
      null,
      settings.reservedUrl,
      metaParams,
      normalParams,
      detectedKeyword,
      settings.reservedSendParam,
      settings.ppcKeys,
    );
    return {
      result: { ...baseResult, finalUrl },
      updatedVisitedIds: input.visitedOutIds,
      markSchemaVisited: false,
      cookieMaxAgeSec: settings.userUnicTime,
      incrementUnic: false,
      pendingStat: null,
    };
  }

  const activeFiltersMap = new Map<number, TdsFilter>();
  for (const f of db.filters) {
    if (f.active) activeFiltersMap.set(f.id, f);
  }

  const schemaOuts = db.outs.filter((o) => o.schemaId === schema.id && o.active);
  const regularOuts = schemaOuts.filter((o) => !o.reserved && !o.exitOut);
  const exitOuts = schemaOuts.filter((o) => o.exitOut && !o.reserved);
  const reservedOuts = schemaOuts.filter((o) => o.reserved);

  const traces: SimulationOutTrace[] = [];
  const eligibleRegular: TdsOut[] = [];

  for (const out of regularOuts) {
    const geoEval = evaluateGeo(out.geo, country, settings.noGeoIp);
    const filterTraces: SimulationFilterTrace[] = [];
    let filtersPassed = true;

    const attachedFilters = out.filterIds
      .map((fid) => activeFiltersMap.get(fid))
      .filter((f): f is TdsFilter => Boolean(f));

    // Legacy SimpleTDS logic:
    // Non-ua_cont filters AND together; ua_cont block filters block on any match;
    // ua_cont allow filters allow if ANY of them matches.
    const uaAllowFilters = attachedFilters.filter((f) => f.type === 'ua_cont' && f.act === 'allow');
    const otherFilters = attachedFilters.filter((f) => !(f.type === 'ua_cont' && f.act === 'allow'));

    for (const f of otherFilters) {
      const tr = evaluateFilter(f, {
        ip: input.ip,
        referer: input.referer,
        ua: input.ua,
        normalParams,
      });
      filterTraces.push(tr);
      if (!tr.passed) filtersPassed = false;
    }

    if (uaAllowFilters.length > 0) {
      const uaTraces = uaAllowFilters.map((f) =>
        evaluateFilter(f, { ip: input.ip, referer: input.referer, ua: input.ua, normalParams }),
      );
      filterTraces.push(...uaTraces);
      if (!uaTraces.some((t) => t.passed)) {
        filtersPassed = false;
      }
    }

    const eligible = geoEval.passed && filtersPassed;
    if (eligible) eligibleRegular.push(out);

    traces.push({
      outId: out.id,
      url: out.url,
      geo: out.geo,
      weight: Math.max(1, Number(out.weight) || 1),
      redirType: out.redirType,
      isExitOut: false,
      isReserved: false,
      geoPassed: geoEval.passed,
      geoReason: geoEval.reason,
      filters: filterTraces,
      eligible,
      visitedSkipped: false,
      probabilityPct: 0,
      selected: false,
    });
  }

  let selectedOut: TdsOut | null = null;
  let usedFallback: SimulationResult['usedFallback'] = 'none';
  let updatedVisitedIds = [...input.visitedOutIds];

  if (eligibleRegular.length > 0) {
    const unvisited = eligibleRegular.filter((o) => !input.visitedOutIds.includes(o.id));
    if (unvisited.length > 0) {
      for (const tr of traces) {
        if (tr.eligible && input.visitedOutIds.includes(tr.outId)) {
          tr.visitedSkipped = true;
        }
      }
      const totalW = unvisited.reduce((acc, o) => acc + Math.max(1, Number(o.weight) || 1), 0);
      for (const tr of traces) {
        if (tr.eligible && !tr.visitedSkipped) {
          tr.probabilityPct = Math.round((tr.weight / totalW) * 1000) / 10;
        }
      }
      selectedOut = pickWeighted(unvisited);
      usedFallback = 'none';
      updatedVisitedIds.push(selectedOut.id);
    } else if (exitOuts.length > 0) {
      selectedOut = pickWeighted(exitOuts);
      usedFallback = 'exitout';
      const totalExitW = exitOuts.reduce((acc, o) => acc + Math.max(1, Number(o.weight) || 1), 0);
      for (const eo of exitOuts) {
        traces.push({
          outId: eo.id,
          url: eo.url,
          geo: eo.geo,
          weight: Math.max(1, Number(eo.weight) || 1),
          redirType: eo.redirType,
          isExitOut: true,
          isReserved: false,
          geoPassed: true,
          geoReason: 'Все обычные ауты уже посещены → Exit-аут',
          filters: [],
          eligible: true,
          visitedSkipped: false,
          probabilityPct: Math.round((Math.max(1, Number(eo.weight) || 1) / totalExitW) * 1000) / 10,
          selected: eo.id === selectedOut.id,
        });
      }
    } else {
      // Reset visited cycle when there are no exit outs (exact got.php behavior)
      updatedVisitedIds = [];
      const totalW = eligibleRegular.reduce((acc, o) => acc + Math.max(1, Number(o.weight) || 1), 0);
      for (const tr of traces) {
        if (tr.eligible) {
          tr.probabilityPct = Math.round((tr.weight / totalW) * 1000) / 10;
        }
      }
      selectedOut = pickWeighted(eligibleRegular);
      usedFallback = 'none';
      updatedVisitedIds.push(selectedOut.id);
    }
  } else if (reservedOuts.length > 0) {
    selectedOut = pickWeighted(reservedOuts);
    usedFallback = 'reserved_out';
    traces.push({
      outId: selectedOut.id,
      url: selectedOut.url,
      geo: selectedOut.geo,
      weight: Math.max(1, Number(selectedOut.weight) || 1),
      redirType: selectedOut.redirType,
      isExitOut: false,
      isReserved: true,
      geoPassed: true,
      geoReason: 'Ни один обычный аут не подошёл → Резервный аут схемы',
      filters: [],
      eligible: true,
      visitedSkipped: false,
      probabilityPct: 100,
      selected: true,
    });
  } else {
    usedFallback = 'global_reserved';
  }

  if (selectedOut) {
    for (const tr of traces) {
      if (tr.outId === selectedOut.id) {
        tr.selected = true;
      }
    }
  }

  const finalUrl = buildFinalUrl(
    selectedOut,
    settings.reservedUrl,
    metaParams,
    normalParams,
    detectedKeyword,
    selectedOut ? selectedOut.isParam : settings.reservedSendParam,
    settings.ppcKeys,
  );
  const finalRef =
    selectedOut && (selectedOut.changeRef || (!input.referer && selectedOut.emptyRef))
      ? selectedOut.emptyRef || ''
      : input.referer;
  const redirType: RedirectType = selectedOut ? selectedOut.redirType : 'location';

  const markSchemaVisited = !input.schemaVisited;
  const incrementUnic = markSchemaVisited && !isBot;
  let pendingStat: Omit<TdsStatEntry, 'id'> | null = null;

  if (!input.dryRun) {
    if (selectedOut) {
      selectedOut.hits += 1;
      if (incrementUnic) {
        selectedOut.unics += 1;
      }
      // Auto-disable sale out when limit reached (exact got.php logic)
      if (selectedOut.isSale && selectedOut.saleLimit > 0 && selectedOut.unics >= selectedOut.saleLimit) {
        selectedOut.active = false;
      }
    }

    if (!isBot || settings.botIsStats) {
      pendingStat = {
        dt: new Date().toISOString(),
        sid: schema.id,
        oid: selectedOut ? selectedOut.id : 0,
        country,
        ip: input.ip,
        ref: input.referer,
        refref: refForSe,
        ua: input.ua,
        se: isBot ? 'SE/BOT' : detectedSe,
        keyword: detectedKeyword,
        outUrl: finalUrl,
        isUnic: incrementUnic,
        isBot,
        redirType,
      };
      if (!isPostgresEnabled()) {
        recordStatEntry(pendingStat);
      }
    }
    if (!isPostgresEnabled()) {
      saveStoreNow();
    }
  }

  return {
    result: {
      schemaId: schema.id,
      schemaName: schema.name,
      ip: input.ip,
      country,
      countryName,
      countrySource,
      detectedSe,
      detectedKeyword,
      isBot,
      botReason,
      usedFallback,
      selectedOutId: selectedOut ? selectedOut.id : null,
      finalUrl,
      finalRef,
      redirType,
      traces,
    },
    updatedVisitedIds,
    markSchemaVisited,
    cookieMaxAgeSec: Math.max(60, Number(settings.userUnicTime) || 86400),
    incrementUnic,
    pendingStat,
  };
}

export function renderRedirectHtml(
  type: RedirectType,
  finalUrl: string,
  finalRef: string,
  options?: { vcheckTicket?: string; vcheckDelayMs?: number },
): string {
  const safeHref = escapeHtml(finalUrl);
  const safeUrlJson = JSON.stringify(finalUrl).replace(/</g, '\\u003c');
  const safeRefJson = JSON.stringify(finalRef || '').replace(/</g, '\\u003c');

  if (type === 'JavaScript') {
    return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"></head><body><script>try{window.referer=${safeRefJson};}catch(e){}window.location.replace(${safeUrlJson});</script><noscript><p>Переход: <a href="${safeHref}" rel="noreferrer">${safeHref}</a></p></noscript></body></html>`;
  }
  if (type === 'IFRAME') {
    let vcheckScript = '';
    if (options?.vcheckTicket) {
      const safeTicketJson = JSON.stringify(options.vcheckTicket).replace(/</g, '\\u003c');
      vcheckScript = `<script>(function(){var t=${safeTicketJson};fetch('/vcheck/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ticket:t})}).then(function(r){return r.ok?r.json():null;}).then(function(d){if(!d||!d.confirmTicket)return;var ms=Number(d.delayMs)||10000;setTimeout(function(){fetch('/vcheck/confirm',{method:'POST',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify({confirmTicket:d.confirmTicket})}).catch(function(){});},ms);}).catch(function(){});})();</script>`;
    }
    return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><style>html,body,iframe{margin:0;padding:0;width:100%;height:100%;border:0;}</style></head><body><iframe src="${safeHref}" referrerpolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-forms allow-popups"></iframe>${vcheckScript}<noscript><p>Переход: <a href="${safeHref}" rel="noreferrer">${safeHref}</a></p></noscript></body></html>`;
  }
  if (type === 'META') {
    return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"><meta http-equiv="refresh" content="0;url=${safeHref}"></head><body><noscript><p>Переход: <a href="${safeHref}" rel="noreferrer">${safeHref}</a></p></noscript></body></html>`;
  }
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"></head><body><a href="${safeHref}" rel="noreferrer">${safeHref}</a></body></html>`;
}
