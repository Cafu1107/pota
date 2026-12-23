// Runs the providers on real recorded games that went to overtime.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getJson } from '../src/data/http';
import { getLeague } from '../src/data/leagues';
import { espnProvider } from '../src/data/providers/espn';
import { euroleagueProvider } from '../src/data/providers/euroleague';

interface Fixture {
  recordedAt: string;
  responses: Record<string, unknown>;
}
const FIXTURES = import.meta.glob<Fixture>('./fixtures/*.json', { eager: true, import: 'default' });

/** Answers fetch from one fixture; anything it does not hold is a 404. */
function replay(name: string) {
  const { recordedAt, responses } = FIXTURES[`./fixtures/${name}.json`];
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(recordedAt) });
  vi.stubGlobal('fetch', async (url: string) => {
    const body = responses[url.replace(/^.*\/proxy/, '').replace(/^https:\/\/site\.api\.espn\.com/, '/espn')];
    return body === undefined ? new Response('', { status: 404 }) : new Response(JSON.stringify(body));
  });
}
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('overtime', () => {
  it('numbers all three overtimes of a EuroCup game', async () => {
    replay('ec-three-overtimes');
    const d = await euroleagueProvider.game(getLeague('eurocup')!, 'U2026_156');
    expect([d.game.home.score, d.game.away.score, d.game.period]).toEqual([123, 129, 7]);
    expect([...new Set(d.plays!.map((p) => p.period))].sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(Math.max(...d.shots!.map((s) => s.period ?? 0))).toBe(7);
  });

  it('knows a finished NBA game went to overtime', async () => {
    replay('nba-overtime');
    const d = await espnProvider.game(getLeague('nba')!, '401910145');
    expect([d.game.home.score, d.game.away.score, d.game.period]).toEqual([108, 119, 5]);
  });
});

it('asks again when the EuroLeague CDN hands out a stored XML answer', async () => {
  const urls: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    urls.push(url);
    return new Response(urls.length === 1 ? '<GameDetailsModel />' : '{"gameCode":172}');
  });
  expect(await getJson('el', '/v2/xml-test')).toEqual({ gameCode: 172 });
  expect(urls[1]).toMatch(/\/v2\/xml-test\?_=\d+$/);
});

it('asks EuroLeague directly for a while once the proxy is refused with 429', async () => {
  vi.stubEnv('VITE_PROXY_BASE', 'https://proxy.example/proxy');
  vi.resetModules();
  const fresh = await import('../src/data/http');
  const urls: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    urls.push(url);
    return url.startsWith('https://api-live.euroleague.net/') ? new Response('{"ok":1}') : new Response('', { status: 429 });
  });
  expect(await fresh.getJson('el', '/v2/a', { x: 1 })).toEqual({ ok: 1 });
  expect(await fresh.getJson('el', '/v2/b')).toEqual({ ok: 1 });
  expect(urls.map((u) => u.replace(/^.*\/proxy/, 'proxy'))).toEqual(['proxy/el/v2/a?x=1', 'https://api-live.euroleague.net/v2/a?x=1&from=pota', 'https://api-live.euroleague.net/v2/b?from=pota']);
  await expect(fresh.getJson('espn', '/x')).rejects.toMatchObject({ status: 429 });
  vi.unstubAllEnvs();
});

it('leaves EuroLeague alone for two minutes when it is over the limit there too', async () => {
  vi.stubEnv('VITE_PROXY_BASE', 'https://proxy.example/proxy');
  vi.resetModules();
  const fresh = await import('../src/data/http');
  vi.useFakeTimers({ toFake: ['Date'] });
  const urls: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    urls.push(url.includes('euroleague.net') ? 'direct' : 'proxy');
    if (url.includes('euroleague.net')) throw new TypeError('Failed to fetch');
    return new Response('', { status: 429 });
  });
  await expect(fresh.getJson('el', '/v2/a')).rejects.toMatchObject({ status: 429 });
  await expect(fresh.getJson('el', '/v2/b')).rejects.toMatchObject({ status: 429 });
  expect(urls).toEqual(['proxy', 'direct', 'proxy']);
  vi.setSystemTime(Date.now() + 121_000);
  await expect(fresh.getJson('el', '/v2/c')).rejects.toMatchObject({ status: 429 });
  expect(urls).toEqual(['proxy', 'direct', 'proxy', 'proxy', 'direct']);
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

it('asks for the round list once in ten minutes', async () => {
  vi.stubEnv('VITE_PROXY_BASE', 'https://proxy.example/proxy');
  vi.resetModules();
  const fresh = await import('../src/data/http');
  let n = 0;
  vi.stubGlobal('fetch', async () => new Response(`{"n":${++n}}`));
  await fresh.getJson('el', '/v2/rounds');
  expect(await fresh.getJson('el', '/v2/rounds')).toEqual({ n: 1 });
  vi.unstubAllEnvs();
});

// Feed values seen on 2026-12-23: at half-time it already said Quarter 3 with an empty third quarter.
it.each([
  { feed: 'next quarter, no points yet', quarter: '3', a: [23, 49, 49, 0], b: [25, 57, 57, 0], period: 2, halftime: true },
  { feed: 'still the quarter that ended', quarter: '2', a: [23, 49, 0, 0], b: [25, 57, 0, 0], period: 2, halftime: true },
  { feed: 'next quarter after the first', quarter: '2', a: [23, 23, 0, 0], b: [25, 25, 0, 0], period: 1, halftime: false },
  { feed: 'no quarter at all, as in Milan v Paris', quarter: '', a: [23, 47, 74, 74], b: [27, 45, 61, 61], period: 3, halftime: false },
  { feed: 'next quarter after the third', quarter: '4', a: [23, 49, 66, 66], b: [25, 57, 76, 76], period: 3, halftime: false },
])('names the period that just ended in a break ($feed)', async ({ quarter, a, b, period, halftime }) => {
  vi.resetModules(); // forget the answers shared with the case before
  const fresh = await import('../src/data/providers/euroleague');
  replay('el-live-q2');
  const recorded = globalThis.fetch;
  vi.stubGlobal('fetch', async (url: string) => {
    const res = await recorded(url);
    if (!url.includes('/api/Header')) return res;
    const quarters = Object.fromEntries([1, 2, 3, 4].flatMap((n) => [[`ScoreQuarter${n}A`, a[n - 1]], [`ScoreQuarter${n}B`, b[n - 1]]]));
    return new Response(JSON.stringify({ ...(await res.json()), ...quarters, Quarter: quarter, RemainingPartialTime: '00:00', ScoreA: String(Math.max(...a)), ScoreB: String(Math.max(...b)) }));
  });
  const { game } = await fresh.euroleagueProvider.game(getLeague('euroleague')!, 'E2026_188');
  expect(game).toMatchObject({ status: 'live', period, isBreak: true, isHalftime: halftime });
  expect(game.home.periods).toHaveLength(period);
});
