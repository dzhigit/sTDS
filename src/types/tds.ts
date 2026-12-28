export type RedirectType = 'location' | 'JavaScript' | 'IFRAME' | 'META' | 'curl';

export type FilterType =
  | 'ref_pres'
  | 'ref_pres_no'
  | 'ip_range'
  | 'ref_cont'
  | 'request'
  | 'ua_cont';

export type FilterAction = 'allow' | 'block';

export interface TdsSchema {
  id: number;
  name: string;
  createdAt: string;
}

export interface TdsOut {
  id: number;
  schemaId: number;
  url: string;
  active: boolean;
  upbotDisabled: boolean;
  geo: string;
  isParam: boolean;
  emptyRef: string;
  reserved: boolean;
  redirType: RedirectType;
  exitOut: boolean;
  weight: number;
  changeRef: boolean;
  isSale: boolean;
  saleLimit: number;
  hits: number;
  unics: number;
  filterIds: number[];
  note: string;
  lastCheckStatus?: number | null;
  lastCheckLatencyMs?: number | null;
  lastCheckAt?: string | null;
  lastCheckError?: string | null;
}

export interface TdsFilter {
  id: number;
  name: string;
  type: FilterType;
  cond: string;
  act: FilterAction;
  active: boolean;
}

export interface TdsStatEntry {
  id: number;
  dt: string;
  sid: number;
  oid: number;
  country: string;
  ip: string;
  ref: string;
  refref: string;
  ua: string;
  se: string;
  keyword: string;
  outUrl: string;
  isUnic: boolean;
  isBot: boolean;
  redirType: RedirectType;
}

export interface TdsKeywordEntry {
  keyword: string;
  count: number;
  lastSeen: string;
}

export interface TdsRefererEntry {
  referer: string;
  count: number;
  lastSeen: string;
}

export type GeoIpMode = 'auto' | 'cloudflare' | 'vercel' | 'worldip';
export type GeoIpSource = 'cloudflare' | 'vercel' | 'worldip' | 'local' | 'none';

export interface TdsSettings {
  reservedUrl: string;
  reservedSendParam: boolean;
  noGeoIp: 'allow' | 'block';
  geoIpMode?: GeoIpMode;
  userUnicTime: number;
  noCookiesBot: boolean;
  noCookiesBotUrl: string;
  botIsStats: boolean;
  timeOffset: number;
  statsRowsPerPage: number;
  ppcKeys: string[];
}

export interface UptimeCheckResult {
  outId: number;
  schemaId: number;
  url: string;
  outcome: 'ok' | 'down' | 'skipped' | 'recovered';
  statusCode: number | null;
  latencyMs: number | null;
  message: string;
  checkedAt: string;
}

export interface UptimeRunSummary {
  ranAt: string;
  total: number;
  ok: number;
  down: number;
  recovered: number;
  skipped: number;
  results: UptimeCheckResult[];
}

export type OutApiSyncMode = 'replace' | 'upsert' | 'vcheck_url';

export interface OutApiSyncItem {
  url: string;
  title?: string;
  geo?: string;
  kid?: string;
  source: 'json' | 'html' | 'text';
}

export interface OutApiSyncConfig {
  apiUrl: string;
  targetOutId: number;
  targetSchemaId: number;
  defaultGeo: string;
  defaultWeight: number;
  mode: OutApiSyncMode;
  vcheckEnabled?: boolean;
  vcheckKid?: string;
  vcheckDelayMs?: number;
  vcheckIncludeJsToken?: boolean;
  vcheckDynamicRedirect?: boolean;
  lastSyncedAt?: string;
  lastStatus?: 'ok' | 'empty' | 'error';
  lastMessage?: string;
  lastFetchedUrl?: string;
  lastFetchedCount?: number;
  lastPreview?: string;
}

export interface OutApiSyncConfigPublic {
  hasApiUrl: boolean;
  apiUrlPreview: string;
  targetOutId: number;
  targetSchemaId: number;
  defaultGeo: string;
  defaultWeight: number;
  mode: OutApiSyncMode;
  vcheckEnabled: boolean;
  vcheckKid: string;
  vcheckDelayMs: number;
  vcheckIncludeJsToken: boolean;
  vcheckDynamicRedirect: boolean;
  vcheckConfigured: boolean;
  lastSyncedAt?: string;
  lastStatus?: 'ok' | 'empty' | 'error';
  lastMessage?: string;
  lastFetchedUrl?: string;
  lastFetchedCount?: number;
  lastPreview?: string;
}

export interface OutApiSyncFetchResult {
  items: OutApiSyncItem[];
  appliedCount: number;
  updatedOutId: number | null;
  message: string;
  preview: string;
  statusCode: number;
  contentType: string;
  config: OutApiSyncConfigPublic;
}

export interface OverviewResponse {
  kpis: {
    hits: number;
    unics: number;
    hitsToday: number;
    unicsToday: number;
    bots: number;
    schemas: number;
    activeOuts: number;
    totalOuts: number;
    upbotDisabled: number;
    activeFilters: number;
  };
  daily: Array<{
    date: string;
    hits: number;
    unics: number;
    bots: number;
  }>;
  topCountries: Array<{
    country: string;
    countryName: string;
    hits: number;
    unics: number;
  }>;
  topSchemas: Array<{
    id: number;
    name: string;
    hits: number;
    unics: number;
    outsCount: number;
  }>;
  recentStats: TdsStatEntry[];
  legacyAssets: {
    worldIpLoaded: boolean;
    worldIpRanges: number;
    geoIpDatExists: boolean;
    ppcKeysFileCount: number;
  };
}

export interface SimulationFilterTrace {
  filterId: number;
  name: string;
  type: FilterType;
  cond: string;
  act: FilterAction;
  passed: boolean;
  reason: string;
}

export interface SimulationOutTrace {
  outId: number;
  url: string;
  geo: string;
  weight: number;
  redirType: RedirectType;
  isExitOut: boolean;
  isReserved: boolean;
  geoPassed: boolean;
  geoReason: string;
  filters: SimulationFilterTrace[];
  eligible: boolean;
  visitedSkipped: boolean;
  probabilityPct: number;
  selected: boolean;
}

export interface SimulationResult {
  schemaId: number;
  schemaName: string | null;
  ip: string;
  country: string;
  countryName: string;
  countrySource?: GeoIpSource;
  detectedSe: string;
  detectedKeyword: string;
  isBot: boolean;
  botReason: string | null;
  usedFallback: 'none' | 'exitout' | 'reserved_out' | 'global_reserved';
  selectedOutId: number | null;
  finalUrl: string;
  finalRef: string;
  redirType: RedirectType;
  traces: SimulationOutTrace[];
}

export interface AuthStatusResponse {
  configured: boolean;
  envManaged: boolean;
  authenticated: boolean;
}
