import { describe, expect, it, vi } from 'vitest';
import type { GameDetail, PlayerLine } from '../src/data/types';
import { getLeague } from '../src/data/leagues';
import { makeI18n } from '../src/i18n';
import { cardData, cardFileName, cardLogo, cardText, topScorer } from '../src/lib/shareCard';

const player = (name: string, pts: number, reb = 0, ast = 0, extra: Partial<PlayerLine> = {}) =>
  ({ id: name, name, pts, reb, ast, ...extra }) as PlayerLine;

const detail = {
  game: {
    id: 'E2026_1', leagueId: 'euroleague', start: '2026-12-22T17:45:00Z', status: 'final', period: 5, round: 'R16',
    home: { team: { id: 'IST', name: 'Anadolu Efes Istanbul', abbr: 'IST', logo: 'https://media-cdn.incrowdsports.com/x.png' }, score: 98, periods: [20, 25, 18, 22, 13], winner: true },
    away: { team: { id: 'ZAL', name: 'Zalgiris Kaunas', short: 'Zalgiris' }, score: 95, periods: [22, 20, 21, 22, 10], winner: false },
  },
  box: {
    home: { players: [player('Bench', 0), player('Larkin', 24, 3, 7), player('Poirier', 24, 11, 0)], totals: {} },
    away: { players: [player('Francisco', 31, 0, 1), player('Out', 40, 1, 1, { dnp: true })], totals: {} },
  },
  updatedAt: 0,
} as unknown as GameDetail;

// The language setting lives in the browser; these tests pick the language themselves.
vi.mock('../src/state/settings', () => ({ useSettings: () => 'tr' }));

describe('share card', () => {
  const league = getLeague('euroleague')!;

  it('puts the result, the periods and the top scorers on the card', () => {
    const d = cardData(detail, league, makeI18n('tr'));
    expect(d.home).toMatchObject({ score: '98', lost: false, label: 'IST', star: { name: 'Poirier', line: '24 sayı · 11 ribaund' } });
    expect(d.away).toMatchObject({ score: '95', lost: true, label: 'Zalgiris', mono: 'ZK', star: { name: 'Francisco', line: '31 sayı · 1 asist' } });
    expect(d.periods).toHaveLength(5);
    expect(d.home.periods).toEqual(['20', '25', '18', '22', '13']);
    expect(d.home.color).not.toBe(d.away.color);
    expect(d.meta).toMatch(/16.*22 Aralık 2026/);
    expect(cardData(detail, league, makeI18n('en')).home.star?.line).toBe('24 pts · 11 reb');
  });

  it('works without box score, periods or logo', () => {
    const { box: _box, ...bare } = detail;
    const g = bare.game;
    const d = cardData({ ...bare, game: { ...g, home: { ...g.home, periods: [] }, away: { ...g.away, periods: [] } } }, league, makeI18n('en'));
    expect(d.periods).toEqual([]);
    expect(d.home.star).toBeUndefined();
    expect(d.away.logo).toBeUndefined();
  });

  it('names the file and the message after the game', () => {
    const d = cardData(detail, league, makeI18n('tr'));
    expect(cardFileName(d)).toBe('anadolu-efes-istanbul-98-95-zalgiris-kaunas.png');
    expect(cardText(d)).toBe('Anadolu Efes Istanbul 98 – 95 Zalgiris Kaunas · EuroLeague');
  });

  it('asks for a large logo, apart from the cached small one', () => {
    expect(cardLogo('https://a.espncdn.com/combiner/i?img=/i/teamlogos/nba/500/phi.png&w=96&h=96&scale=crop&cquality=80')).toBe(
      'https://a.espncdn.com/combiner/i?img=%2Fi%2Fteamlogos%2Fnba%2F500%2Fphi.png&w=400&h=400&scale=crop&cquality=80&card=1',
    );
    expect(cardLogo('https://media-cdn.incrowdsports.com/x.png')).toBe('https://media-cdn.incrowdsports.com/x.png?card=1');
    expect(cardLogo('not a link')).toBeUndefined();
    expect(cardLogo('javascript:alert(1)')).toBeUndefined();
    expect(cardLogo(undefined)).toBeUndefined();
  });

  it('nobody scored: no star', () => {
    expect(topScorer([player('A', 0)])).toBeUndefined();
    expect(topScorer(undefined)).toBeUndefined();
  });
});
