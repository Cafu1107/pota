import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  PREVIEW_LEAGUES,
  fromEspn,
  fromEuroleague,
  parsePreview,
  previewDescription,
  previewPage,
  previewTitle,
  readGame,
  sourceOf,
  type PreviewGame,
  type PreviewRequest,
} from '../deploy/worker/src/preview';
import { IMAGE_H, IMAGE_W, nameLines, previewImage, printable } from '../deploy/worker/src/previewImage';
import { LEAGUES } from '../src/data/leagues';
import { resolveTarget } from '../server/upstreams.mjs';

const WORKER = 'https://proxy.example';
const SITE = 'https://site.example/pota';
const parse = (path: string) => parsePreview(new URL(path, WORKER));

const team = (homeAway: string, displayName: string, score: string, points: number[], color = '008ca8') => ({
  homeAway,
  score,
  team: { displayName, color },
  linescores: points.map((value) => ({ value })),
});
const espnEvent = (state: string, name = 'STATUS_FINAL') => ({
  date: '2026-12-19T23:00Z',
  competitions: [
    {
      status: { type: { state, name } },
      competitors: [team('home', 'Charlotte Hornets', '108', [20, 36, 27, 23, 2]), team('away', 'Portland Trail Blazers', '119', [33, 28, 24, 21, 13], 'e03a3e')],
    },
  ],
});
const elGame = (over = {}) => ({
  played: true,
  utcDate: '2026-12-23T16:00:00Z',
  local: { club: { name: 'Dubai Basketball' }, score: 73, partials: { partials1: 19, partials2: 20, partials3: 20, partials4: 14, extraPeriods: {} } },
  road: { club: { name: 'Panathinaikos AKTOR Athens' }, score: 70, partials: { partials1: 17, partials2: 17, partials3: 20, partials4: 16, extraPeriods: {} } },
  ...over,
});
const nba = () => fromEspn(PREVIEW_LEAGUES.nba, espnEvent('post'))!;

describe('addresses', () => {
  it('covers every league of the site, with the same source and periods', () => {
    expect(Object.keys(PREVIEW_LEAGUES).sort()).toEqual(LEAGUES.map((l) => l.id).sort());
    for (const l of LEAGUES) expect(PREVIEW_LEAGUES[l.id]).toMatchObject({ periods: l.periods, ...(l.espnSlug ? { espn: l.espnSlug } : { el: l.elCode }) });
  });
  it('reads a game, its picture and the language', () => {
    expect(parse('/mac/nba/401909097')).toEqual({ leagueId: 'nba', gameId: '401909097', image: false, lang: 'tr' });
    expect(parse('/mac/eurocup/U2026_7.png?l=en')).toEqual({ leagueId: 'eurocup', gameId: 'U2026_7', image: true, lang: 'en' });
  });
  it.each(['/mac/nba/E2026_187', '/mac/euroleague/U2026_7', '/mac/euroleague/401909097', '/mac/bsl/12345', '/mac/constructor/12345', '/mac/nba/', '/mac/nba/401909097/x', '/mac/nba/4019..%2f', '/mac/nba/<script>'])(
    'refuses %s',
    (path) => expect(parse(path)).toBeNull(),
  );
  it('only asks addresses the proxy allows', () => {
    for (const path of ['/mac/nba/401909097', '/mac/ncaaw/401909097', '/mac/euroleague/E2026_187']) expect(resolveTarget(sourceOf(parse(path)!))).not.toHaveProperty('error');
    expect(sourceOf(parse('/mac/euroleague/E2026_187')!)).toBe('el/v2/competitions/E/seasons/E2026/games/187');
  });
});

describe('words', () => {
  it('a finished game with overtime', () => {
    expect(previewTitle(nba())).toBe('Charlotte Hornets 108 – 119 Portland Trail Blazers');
    expect(previewDescription(nba(), 'tr')).toBe('NBA · Maç sonucu (uzatma) · 20 Aralık 2026 · Çeyrekler: 20–33, 36–28, 27–24, 23–21, 2–13');
    expect(previewDescription(nba(), 'en')).toBe('NBA · Final (overtime) · 20 December 2026 · Quarters: 20–33, 36–28, 27–24, 23–21, 2–13');
  });
  it('a EuroLeague game', () => {
    const g = fromEuroleague(PREVIEW_LEAGUES.euroleague, elGame())!;
    expect(previewTitle(g)).toBe('Dubai Basketball 73 – 70 Panathinaikos AKTOR Athens');
    expect(previewDescription(g, 'tr')).toBe('EuroLeague · Maç sonucu · 23 Aralık 2026 · Çeyrekler: 19–17, 20–17, 20–20, 14–16');
  });
  it('gives no score before a game or when it is called off', () => {
    expect(previewTitle(fromEspn(PREVIEW_LEAGUES.nba, espnEvent('pre', 'STATUS_SCHEDULED'))!)).toBe('Charlotte Hornets – Portland Trail Blazers');
    const off = fromEspn(PREVIEW_LEAGUES.nba, espnEvent('post', 'STATUS_POSTPONED'))!;
    expect([previewTitle(off), previewDescription(off, 'tr')]).toEqual(['Charlotte Hornets – Portland Trail Blazers', 'NBA · Ertelendi · 20 Aralık 2026']);
    expect(previewTitle(fromEuroleague(PREVIEW_LEAGUES.euroleague, elGame({ played: false }))!)).toBe('Dubai Basketball – Panathinaikos AKTOR Athens');
  });
  it('has nothing to say about an answer it cannot read', () => {
    const req = parse('/mac/euroleague/E2026_187')!;
    for (const body of ['', '<GameDetailsModel/>', 'null', '{}', '{"competitions":[]}']) expect(readGame(req, body)).toBeNull();
  });
});

describe('the page', () => {
  const req = parse('/mac/nba/401909097')!;
  const page = (g: PreviewGame | null, r: PreviewRequest = req) => previewPage(r, g, WORKER, SITE);

  it('carries the score and leads to the game', () => {
    const html = page(nba());
    expect(html).toContain('<meta property="og:title" content="Charlotte Hornets 108 – 119 Portland Trail Blazers">');
    expect(html).toContain(`<meta property="og:image" content="${WORKER}/mac/nba/401909097.png">`);
    expect(html).toContain(`<meta http-equiv="refresh" content="0;url=${SITE}/mac/nba/401909097">`);
  });
  it('keeps the language in its own addresses', () => {
    const html = page(nba(), parse('/mac/nba/401909097?l=en')!);
    expect(html).toContain(`${WORKER}/mac/nba/401909097.png?l=en`);
    expect(html).toContain('<html lang="en">');
  });
  it('still leads to the site when the source is silent', () => {
    const html = page(null);
    expect(html).toContain(`content="${SITE}/onizleme.png"`);
    expect(html).toContain(`url=${SITE}/mac/nba/401909097`);
    expect(html).not.toMatch(/undefined|null/);
  });
  it('cannot be broken out of by a team name', () => {
    const e = espnEvent('post');
    e.competitions[0].competitors[0].team.displayName = '"><script>alert(1)</script>\'&';
    const html = page(fromEspn(PREVIEW_LEAGUES.nba, e));
    expect(html).not.toContain('<script');
    expect(html).toContain('&quot;&gt;&lt;script&gt;');
  });
});

describe('the picture', () => {
  const bytes = async (g: PreviewGame) => Buffer.from(previewImage(g, 'tr'));
  const pixels = (png: Buffer) => {
    const at = png.indexOf('IDAT');
    return inflateSync(png.subarray(at + 4, at + 4 + png.readUInt32BE(at - 4)));
  };

  it('is a small 1200×630 PNG', async () => {
    const png = await bytes(nba());
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
    expect(pixels(png)).toHaveLength((IMAGE_W + 1) * IMAGE_H);
    // WhatsApp leaves out pictures above 300 KB.
    expect(png.length).toBeLessThan(60_000);
  });
  it('shows another picture for another score', async () => {
    const other = nba();
    other.home.score = 109;
    expect((await bytes(other)).equals(await bytes(nba()))).toBe(false);
  });
  it('fits any name', async () => {
    const g = nba();
    for (const name of ['W'.repeat(80), 'Μπάσκετ 東京', 'a '.repeat(40), 'Žalgiris Kaunas Šiauliai Lietuvos Rytas']) {
      g.home.team.name = name;
      expect(nameLines(name).lines.length).toBeLessThanOrEqual(2);
      await bytes(g);
    }
    expect(printable('Beşiktaş Žalgiris Čačak Ḿ東', 'name')).toBe('Beşiktaş Žalgiris Čačak M');
  });
  it('has every letter the site’s leagues need', () => {
    for (const name of ['Fenerbahçe Beko İstanbul', 'Türk Telekom', 'Baskonia Vitoria-Gasteiz', 'Bayern München', 'Lietkabelis Panevėžys', 'Hapoel Tel-Aviv', "Hawai'i Rainbow Warriors", 'Texas A&M Aggies'])
      expect(printable(name, 'name')).toBe(name);
  });
});

it('the site’s own preview picture has the promised size', () => {
  const png = readFileSync(new URL('../public/onizleme.png', import.meta.url));
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
  expect(png.length).toBeLessThan(300_000);
});
