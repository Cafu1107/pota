// Upstream health check: asks the hosted Worker for one small, always-present
// resource per data source and reports which ones answer with real data.
//
//   node scripts/health.mjs [proxyBase]          (default: the hosted Worker)
//
// Writes a Markdown table to stdout (and to $GITHUB_STEP_SUMMARY when set) and
// exits 1 when any source is down, so the scheduled workflow can open an issue.
const BASE = (process.argv[2] || process.env.POTA_PROXY_BASE || 'https://pota-proxy.pota-proxy.workers.dev/proxy').replace(/\/$/, '');
const ORIGIN = 'https://cankaragoz11.github.io';
const TIMEOUT_MS = 20_000;

const season = (() => {
  const d = new Date();
  return d.getUTCMonth() >= 7 ? d.getUTCFullYear() : d.getUTCFullYear() - 1; // seasons start in autumn
})();

/**
 * name, path through the proxy, and what a good answer looks like. `paused` sources are
 * switched off in src/data/leagues.ts: still listed, so a comeback shows, but never a failure.
 */
const CHECKS = [
  { name: 'ESPN (NBA, WNBA, NCAA …)', path: '/espn/apis/site/v2/sports/basketball/nba/scoreboard', json: (j) => Array.isArray(j?.events) },
  { name: 'EuroLeague', path: `/el/v2/competitions/E/seasons/E${season}/rounds`, json: (j) => Array.isArray(j?.data ?? j) },
  { name: 'EuroCup', path: `/el/v2/competitions/U/seasons/U${season}/rounds`, json: (j) => Array.isArray(j?.data ?? j) },
  { name: 'TBF (9 Turkish leagues)', path: '/tbf/api/League/get-featured-9-leagues', json: (j) => j != null, paused: true },
  { name: 'News: NTV Spor', path: '/ntvspor/rss/kategori/basketbol', xml: true },
  { name: 'News: TRT Spor', path: '/trtspor/rss/basketbol.rss', xml: true },
  { name: 'News: Fotomaç', path: '/fotomac/rss/basketbol.xml', xml: true },
  { name: 'News: Eurohoops TR', path: '/eurohoops/tr/feed/', xml: true },
  { name: 'Videos: YouTube feeds', path: '/yt/feeds/videos.xml?channel_id=UC0BH4JA92bO7AOtqOWBNqdg', xml: true },
];

async function check(c) {
  const started = Date.now();
  try {
    const res = await fetch(BASE + c.path, { headers: { origin: ORIGIN }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    const ms = Date.now() - started;
    const text = await res.text();
    if (res.headers.get('x-pota-upstream') === 'blocked') return { ...c, ok: false, ms, why: 'blocked by the source (bot protection)' };
    if (!res.ok) return { ...c, ok: false, ms, why: `HTTP ${res.status}${/Attention Required/i.test(text) ? ' (Cloudflare challenge)' : ''}` };
    if (c.xml) {
      const ok = /<(rss|feed)\b/i.test(text) && /<(item|entry)\b/i.test(text);
      return { ...c, ok, ms, why: ok ? '' : 'feed has no items' };
    }
    let j;
    try { j = JSON.parse(text); } catch { return { ...c, ok: false, ms, why: 'not JSON' }; }
    const ok = c.json(j);
    return { ...c, ok, ms, why: ok ? '' : 'unexpected JSON shape' };
  } catch (err) {
    return { ...c, ok: false, ms: Date.now() - started, why: err?.name === 'TimeoutError' ? 'timed out' : String(err?.message || err) };
  }
}

const results = await Promise.all(CHECKS.map(check));
const down = results.filter((r) => !r.ok && !r.paused);
const lines = [
  `### Pota data sources — ${down.length ? `${down.length} down` : 'all up'}`,
  '',
  `Checked ${new Date().toISOString().replace('T', ' ').slice(0, 16)} UTC through \`${BASE}\`.`,
  '',
  '| Source | Status | Time | Note |',
  '|---|---|---|---|',
  ...results.map((r) => `| ${r.name} | ${r.ok ? '✅ up' : r.paused ? '⏸️ paused' : '❌ down'} | ${r.ms} ms | ${r.ok && r.paused ? 'answers again: its leagues can come back' : r.why || ''} |`),
  '',
];
const report = lines.join('\n');
console.log(report);
if (process.env.GITHUB_STEP_SUMMARY) {
  const { appendFileSync } = await import('node:fs');
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, report + '\n');
}
process.exitCode = down.length ? 1 : 0;
