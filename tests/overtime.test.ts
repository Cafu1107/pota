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
  const { responses } = FIXTURES[`./fixtures/${name}.json`];
  vi.stubGlobal('fetch', async (url: string) => {
    const body = responses[url.replace(/^.*\/proxy/, '').replace(/^https:\/\/site\.api\.espn\.com/, '/espn')];
    return body === undefined ? new Response('', { status: 404 }) : new Response(JSON.stringify(body));
  });
}
afterEach(() => vi.unstubAllGlobals());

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
