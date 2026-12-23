import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseAnswer, parseGames, parseTable, wikiSeason } from '../src/data/wiki';

// Recorded from tr.wikipedia.org on 2026-12-23 (CC BY-SA 4.0, authors in the pages' history).
const answer = JSON.parse(readFileSync(new URL('./fixtures/wiki-turkey.json', import.meta.url), 'utf8'));
const leagues = parseAnswer(answer, '2026-27');

describe('Turkish leagues from Wikipedia', () => {
  it('reads all three tables', () => {
    expect(Object.fromEntries(Object.entries(leagues).map(([id, l]) => [id, l.rows.length]))).toEqual({ bsl: 16, kbsl: 11, tbl: 17 });
    expect(leagues.bsl.rows[0]).toMatchObject({ rank: 1, team: { name: 'Bahçeşehir Koleji' }, gp: 12, w: 10, l: 2, pts: 22, pf: 1128, pa: 1007, diff: 121, zone: 'playoff' });
    expect(leagues.bsl.rows[15]).toMatchObject({ team: { name: 'Bursaspor' }, zone: 'down' });
    expect(leagues.tbl.rows[7].zone).toBe('playin');
    expect(leagues.bsl.updated).toBe('2026-12-20T22:28:28Z');
  });

  it('reads results and the rest of the schedule by week', () => {
    const { games } = leagues.bsl;
    expect(games).toHaveLength(240);
    expect(games.filter((g) => g.score)).toHaveLength(96);
    for (let w = 1; w <= 30; w++) expect(games.filter((g) => g.week === w)).toHaveLength(8);
    expect(games.find((g) => g.home.id === 'AEF' && g.away.id === 'BAH')).toMatchObject({ week: 12, score: [87, 83] });
    // Eleven teams: one rests each week, and that is not a game.
    expect(leagues.kbsl.games.every((g) => g.home.name && g.away.name && g.home.id !== 'XXX' && g.away.id !== 'XXX')).toBe(true);
    expect(leagues.tbl.games).toEqual([]);
  });

  it('results add up to the table', () => {
    for (const id of ['bsl', 'kbsl']) {
      const { rows, games } = leagues[id];
      for (const r of rows) {
        const played = games.filter((g) => g.score && (g.home.id === r.team.id || g.away.id === r.team.id));
        const pf = played.reduce((n, g) => n + g.score![g.home.id === r.team.id ? 0 : 1], 0);
        // Erokspor-Karşıyaka is typed as 89-91 in the grid; the table (and English Wikipedia) have 89-92.
        const typo = id === 'bsl' && r.team.id === 'KSK' ? 1 : 0;
        expect([id, r.team.name, played.length, pf + typo]).toEqual([id, r.team.name, r.gp, r.pf]);
        expect(r.form).toHaveLength(5);
      }
    }
  });

  it('survives missing pages and broken edits', () => {
    expect(parseAnswer({ query: { pages: [{ title: 'x', missing: true }] } }, '2026-27')).toEqual({});
    expect(parseAnswer(null, '2026-27')).toEqual({});
    expect(parseGames('text')).toEqual([]);
    expect(parseTable('|team1=AAA |win_AAA=1 |loss_AAA= |gf_AAA=80 |ga_AAA=70 |name_AAA=[[A]]')).toEqual([]);
  });

  it('knows the season', () => {
    expect(wikiSeason(new Date(2026, 11, 23))).toBe('2026-27');
    expect(wikiSeason(new Date(2027, 4, 1))).toBe('2026-27');
    expect(wikiSeason(new Date(2099, 9, 1))).toBe('2099-00');
  });
});
