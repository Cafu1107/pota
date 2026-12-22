import type { Game, LeagueDef } from '../data/types';
import { clockToSeconds } from './time';

/** The last two minutes of the last period or of overtime, within five points. */
export const CLUTCH_SECONDS = 120;
export const CLUTCH_MARGIN = 5;

/** A live game that is close and nearly over. Same rule as Pota Live. */
export function isClutch(g: Game, league?: Pick<LeagueDef, 'periods'>): boolean {
  if (g.status !== 'live' || g.isBreak || g.isHalftime || !g.clock?.trim()) return false;
  if ((g.period ?? 0) < (league?.periods ?? 4)) return false;
  const left = clockToSeconds(g.clock);
  const margin = Math.abs((g.home.score ?? 0) - (g.away.score ?? 0));
  return left > 0 && left <= CLUTCH_SECONDS && margin <= CLUTCH_MARGIN;
}

/** Clutch games first, then the order the list already had. */
export function clutchFirst<T extends Game>(games: T[], league?: Pick<LeagueDef, 'periods'>): T[] {
  if (!games.some((g) => isClutch(g, league))) return games;
  return [...games].sort((a, b) => Number(isClutch(b, league)) - Number(isClutch(a, league)));
}
