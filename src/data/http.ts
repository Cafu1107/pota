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
const DIRECT: Partial<Record<Upstream, string>> = /^https?:\/\//.test(PROXY_BASE)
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

export async function getJson<T = any>(
  upstream: Upstream,
  path: string,
  params?: Record<string, string | number | undefined | null>,
  init?: RequestInit,
): Promise<T> {
  const url = proxyUrl(upstream, path, params);
  const read = async (u: string) => {
    const res = await fetch(u, { headers: { accept: 'application/json' }, ...init });
    check(res, upstream, u);
    return res.text();
  };
  let text = await read(url);
  // EuroLeague's API answers XML to clients that do not ask for JSON, and its CDN can
  // hand such a stored XML answer to us for up to 30 seconds although we do ask for
  // JSON. An extra query parameter skips the stored copy.
  if (!init && /^\s*</.test(text)) text = await read(`${url}${url.includes('?') ? '&' : '?'}_=${Date.now()}`);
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
