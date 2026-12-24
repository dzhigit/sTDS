import type { FilterType, RedirectType } from '../types/tds';

export function formatDateTime(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatShortDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}.${parts[1]}`;
}

export function formatNumber(n: number): string {
  return (Number(n) || 0).toLocaleString('ru-RU');
}

export const FILTER_TYPE_LABELS: Record<FilterType, string> = {
  ref_pres: 'Есть реферер',
  ref_pres_no: 'Нет реферера',
  ip_range: 'Диапазон IP',
  ref_cont: 'Реферер содержит',
  request: 'GET-параметр',
  ua_cont: 'User-Agent содержит',
};

export const FILTER_TYPE_HINTS: Record<FilterType, string> = {
  ref_pres: 'Условие не требуется',
  ref_pres_no: 'Условие не требуется',
  ip_range: 'Например: 95.165.0.0-95.165.255.255',
  ref_cont: 'Поддержка *, например: *google.*',
  request: 'Формат param==value, например: sub==promo*',
  ua_cont: 'Поддержка *, например: *bot*',
};

export const REDIR_TYPE_LABELS: Record<RedirectType, string> = {
  location: 'HTTP 302',
  JavaScript: 'JavaScript',
  IFRAME: 'IFRAME',
  META: 'META Refresh',
  curl: 'Proxy (cURL)',
};

export function truncateMiddle(text: string, maxLen = 52): string {
  if (!text || text.length <= maxLen) return text;
  const keep = Math.floor((maxLen - 3) / 2);
  return `${text.slice(0, keep)}...${text.slice(text.length - keep)}`;
}
