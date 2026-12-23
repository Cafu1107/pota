import { describe, expect, it } from 'vitest';
import { getLeague, LEAGUES } from '../src/data/leagues';
import { chanceLine } from '../src/lib/timeline';
import type { Game, Play } from '../src/data/types';
import { homeWinProbability, liveWinProbability, winPercent } from '../src/lib/winProbability';

const nba = getLeague('nba')!;
const at = (lead: number, period: number, left: number, league = nba) => homeWinProbability({ lead, period, left }, league);

const game = (patch: Partial<Game>, home = 0, away = 0): Game => ({
  id: 'g', leagueId: 'nba', start: '2026-01-01T18:00:00Z', status: 'live',
  home: { team: { id: 'h', name: 'Home' }, score: home, periods: [] },
  away: { team: { id: 'a', name: 'Away' }, score: away, periods: [] },
  ...patch,
});

describe('win probability', () => {
  it('starts near even, with a small edge for the home team', () => {
    for (const league of LEAGUES) {
      const p = at(0, 1, league.periodMinutes * 60, league);
      expect(p, league.id).toBeGreaterThanOrEqual(0.5);
      expect(p, league.id).toBeLessThan(0.75);
    }
  });

  it('grows with the lead and, for the leader, as time runs out', () => {
    const byLead = [-20, -10, -3, 0, 3, 10, 20].map((lead) => at(lead, 3, 300));
    expect([...byLead].sort((a, b) => a - b)).toEqual(byLead);
    const byTime = [at(8, 1, 60), at(8, 2, 60), at(8, 3, 60), at(8, 4, 60)];
    expect([...byTime].sort((a, b) => a - b)).toEqual(byTime);
  });

  it('gets the obvious cases right', () => {
    expect(at(15, 4, 60)).toBeGreaterThan(0.99);
    expect(at(-15, 4, 60)).toBeLessThan(0.01);
    expect(at(1, 4, 5)).toBeLessThan(0.8); // one shot changes it
    expect(at(1, 4, 0)).toBe(1);
    expect(at(-1, 5, 0)).toBe(0);
    expect(at(0, 4, 0)).toBeCloseTo(0.5, 1); // overtime
  });

  it('shows percentages that add up and never claim certainty while playing', () => {
    expect(winPercent(0.9999)).toEqual({ home: 99, away: 1 });
    expect(winPercent(0.505)).toEqual({ home: 51, away: 49 });
    expect(winPercent(1)).toEqual({ home: 100, away: 0 });
  });

  it('reads a live game, breaks included, and stays silent without a clock', () => {
    expect(liveWinProbability(game({ period: 4, clock: '1:00' }, 90, 75), nba)).toBeGreaterThan(0.99);
    expect(liveWinProbability(game({ period: 2, isHalftime: true }, 50, 50), nba)).toBeCloseTo(at(0, 3, 720), 5);
    expect(liveWinProbability(game({ period: 2 }, 50, 50), nba)).toBeUndefined();
    expect(liveWinProbability(game({ status: 'scheduled' }), nba)).toBeUndefined();
  });

  it('follows the play-by-play and ends on the winner, overtime included', () => {
    const play = (period: number, clock: string, homeScore: number, awayScore: number): Play => ({ id: `${period}${clock}`, period, clock, kind: 'two', text: '', homeScore, awayScore });
    const plays = [play(1, '10:00', 0, 10), play(4, '0:01', 80, 80), play(5, '1:00', 80, 84)];
    const line = chanceLine(plays, nba, game({ status: 'final', period: 5 }, 80, 84));
    expect(line.pts.find((p) => p.t === 150)!.p).toBeLessThan(0.4);
    expect(line.pts.filter((p) => p.period === 4).at(-1)!.p).toBeCloseTo(0.5, 1);
    expect(line.pts.at(-1)).toMatchObject({ period: 5, left: 0, p: 0 });
    const live = chanceLine([...plays.slice(0, 1), play(1, '4:07', 12, 10)], nba, game({ period: 1, clock: '4:07' }, 12, 10));
    expect(live.pts.at(-1)).toMatchObject({ h: 12, a: 10, left: 247 });
    expect(live.pts.at(-1)!.p).toBeGreaterThan(0.5);
    expect(new Set(line.pts.map((p) => p.t)).size).toBe(line.pts.length);
  });
});
