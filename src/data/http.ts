// All upstream calls go through the same-origin proxy (server/proxy.mjs).
const PROXY_BASE = (import.meta.env.VITE_PROXY_BASE as string | undefined) ?? '/proxy';
// Comments API: next to the proxy ("/api" locally, the Worker's /api on GitHub Pages).
export const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? PROXY_BASE.replace(/\/proxy\/?$/, '/api');

export type Upstream = 'espn' | 'espn-web' | 'el' | 'el-live' | 'tbf' | 'fls' | 'fls-lite' | 'ntvspor' | 'trtspor' | 'fotomac' | 'eurohoops' | 'yt';

export class HttpError extends Error {
  constructor(
    public status: number,
    public url: string,
  ) {
    super(`HTTP ${status} for ${url}`);
    this.name = 'HttpError';
  }
}

/**
 * The source answered the proxy with a bot-protection page (see isBlockedAnswer in
 * server/upstreams.mjs). Retrying won't help, so the UI explains it instead of "try again".
 */
export class UpstreamBlockedError extends HttpError {
  constructor(
    public upstream: Upstream,
    url: string,
  ) {
    super(503, url);
    this.name = 'UpstreamBlockedError';
  }
}

export const isUpstreamBlocked = (err: unknown): err is UpstreamBlockedError => err instanceof UpstreamBlockedError;

/** TanStack Query retry rule: one retry for ordinary failures, none when the source blocks us. */
export const retryOnce = (failures: number, err: unknown) => !isUpstreamBlocked(err) && failures < 1;

function check(res: Response, upstream: Upstream, url: string) {
  if (res.ok) return;
  if (res.headers.get('x-pota-upstream') === 'blocked') throw new UpstreamBlockedError(upstream, url);
  throw new HttpError(res.status, url);
}

// Hosts that refuse the proxy but allow browsers. ESPN's athlete API
// (site.web.api.espn.com: leaders, player pages, search) answers the Cloudflare
// Worker with 403 but sends Access-Control-Allow-Origin: * to browsers, so the
// hosted build calls it directly. Locally the same-origin Node proxy still works.
const HOSTED = /^https?:\/\//.test(PROXY_BASE);
const DIRECT: Partial<Record<Upstream, string>> = HOSTED
  ? { 'espn-web': 'https://site.web.api.espn.com' }
  : {};

export function proxyUrl(upstream: Upstream, path: string, params?: Record<string, string | number | undefined | null>) {
  const qs = new URLSearchParams();
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    }
  }
  const q = qs.toString();
  const base = DIRECT[upstream] ?? `${PROXY_BASE}/${upstream}`;
  return `${base}${path.startsWith('/') ? path : '/' + path}${q ? (path.includes('?') ? '&' : '?') + q : ''}`;
}

// EuroLeague limits requests per address, and the Worker shares its addresses with other
// sites: since 2026-12-23 it can get 429 for everything. Both EuroLeague hosts allow browsers
// (Access-Control-Allow-Origin: *), so after a 429 the app asks that host directly for a while.
const OPEN_HOSTS: Record<string, string> = { el: 'https://api-live.euroleague.net', 'el-live': 'https://live.euroleague.net' };
const DIRECT_MS = 5 * 60_000;
const COOL_MS = 2 * 60_000;
const directUntil: Record<string, number> = {};
const coolUntil: Record<string, number> = {};

/** True while this upstream is asked directly; callers can then leave out optional requests. */
export const isDirect = (upstream: Upstream) => Date.now() < (directUntil[upstream] ?? 0);

async function orDirect(url: string, read: (u: string) => Promise<string>): Promise<string> {
  const [, upstream = '', rest = ''] = url.startsWith(`${PROXY_BASE}/`) ? (/^\/([^/]+)(\/.*)$/.exec(url.slice(PROXY_BASE.length)) ?? []) : [];
  const host = OPEN_HOSTS[upstream];
  if (!host || !HOSTED || Date.now() < (coolUntil[upstream] ?? 0)) return read(url);
  let refused: unknown;
  if (!isDirect(upstream as Upstream)) {
    try {
      return await read(url);
    } catch (err) {
      if (!(err instanceof HttpError) || err.status !== 429) throw err;
      refused = err;
      directUntil[upstream] = Date.now() + DIRECT_MS;
    }
  }
  // Their CDN also stores answers to requests that came without an Origin, and those lack the
  // header browsers need. A parameter of our own keeps to copies that browsers asked for.
  try {
    return await read(`${host}${rest}${rest.includes('?') ? '&' : '?'}from=pota`);
  } catch (err) {
    // Over the limit here too (such an answer has no CORS header, so fetch throws a TypeError):
    // leave the host alone for a while.
    if (!(err instanceof TypeError) && !(err instanceof HttpError && err.status === 429)) throw err;
    directUntil[upstream] = 0;
    coolUntil[upstream] = Date.now() + COOL_MS;
    if (refused) throw refused;
    return read(url);
  }
}

/** How long identical EuroLeague requests share one answer: the round list hardly ever changes. */
function shareMs(upstream: Upstream, path: string): number {
  if (upstream === 'el' && path.endsWith('/rounds')) return 10 * 60_000;
  // Live scores come from el-live; the slower API only has to report the final result.
  if (upstream === 'el' && isDirect('el')) return 60_000;
  return SHARE_MS;
}

// Several cards ask EuroLeague for the same thing at once; they share one answer.
const SHARE_MS = 4_000;
const recent = new Map<string, { until: number; body: Promise<unknown> }>();

export function getJson<T = any>(
  upstream: Upstream,
  path: string,
  params?: Record<string, string | number | undefined | null>,
  init?: RequestInit,
): Promise<T> {
  const url = proxyUrl(upstream, path, params);
  if (init || !(upstream in OPEN_HOSTS)) return fetchJson<T>(upstream, url, init);
  const now = Date.now();
  const hit = recent.get(url);
  if (hit && now < hit.until) return hit.body as Promise<T>;
  const body = fetchJson<T>(upstream, url);
  recent.set(url, { until: now + shareMs(upstream, path), body });
  body.catch(() => recent.delete(url));
  for (const [k, v] of recent) if (now >= v.until) recent.delete(k);
  return body;
}

async function fetchJson<T>(upstream: Upstream, url: string, init?: RequestInit): Promise<T> {
  const read = async (u: string) => {
    const res = await fetch(u, { headers: { accept: 'application/json' }, ...init });
    check(res, upstream, u);
    return res.text();
  };
  let text = await orDirect(url, read);
  // EuroLeague's API answers XML to clients that do not ask for JSON, and its CDN can
  // hand such a stored XML answer to us for up to 30 seconds although we do ask for
  // JSON. An extra query parameter skips the stored copy.
  if (!init && /^\s*</.test(text)) text = await orDirect(`${url}${url.includes('?') ? '&' : '?'}_=${Date.now()}`, read);
  if (!text) return null as T;
  return JSON.parse(text) as T;
}

/** Like getJson but resolves to null on 404 / empty, for optional data. */
export async function getJsonOrNull<T = any>(
  upstream: Upstream,
  path: string,
  params?: Record<string, string | number | undefined | null>,
): Promise<T | null> {
  try {
    return await getJson<T>(upstream, path, params);
  } catch (err) {
    if (err instanceof HttpError && (err.status === 404 || err.status === 400 || err.status === 405)) return null;
    throw err;
  }
}

/** Raw text (RSS / Atom feeds). */
export async function getText(upstream: Upstream, path: string, params?: Record<string, string | number | undefined | null>): Promise<string> {
  const url = proxyUrl(upstream, path, params);
  const res = await fetch(url, { headers: { accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*' } });
  check(res, upstream, url);
  return res.text();
}
