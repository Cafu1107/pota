import type { Game, LeagueDef, Side } from '../data/types';
import { clockToSeconds } from './time';

/**
 * How likely the home team is to win, from the score and the time left alone.
 * From now to the end the margin moves like a random walk with a small push
 * for the home team:
 *
 *   P(home) = Φ( (lead + home·min) / (spread·√(min + tail)) )
 *
 * It knows nothing about who is playing, injuries or possession. The numbers
 * are fitted on past seasons by `scripts/fit-win-model.mjs`.
 */
interface Model {
  /** Home team's edge in points per minute. */
  home: number;
  /** How far the margin swings per √minute. */
  spread: number;
}

/** Keeps the last seconds open: a one point lead with five seconds left is not a sure win. In minutes. */
const TAIL = 0.6;

const OVERTIME_MINUTES = 5;

const MODELS: Record<string, Model> = {
  euroleague: { home: 0.133, spread: 2.48 },
  nba: { home: 0.06, spread: 2.61 },
  wnba: { home: 0.022, spread: 2.36 },
  ncaam: { home: 0.114, spread: 2.18 },
  ncaaw: { home: 0.042, spread: 1.87 },
  nbl: { home: 0, spread: 2.43 },
};

function modelFor(league: Pick<LeagueDef, 'id' | 'gender'>): Model {
  // Leagues without enough open data borrow the closest one that has it.
  return MODELS[league.id] ?? (league.id === 'gleague' ? MODELS.nba : league.gender === 'w' ? MODELS.wnba : MODELS.euroleague);
}

/** Standard normal distribution function (Abramowitz & Stegun 26.2.17). */
function phi(z: number): number {
  const k = 1 / (1 + 0.2316419 * Math.abs(z));
  const poly = k * (0.31938153 + k * (-0.356563782 + k * (1.781477937 + k * (-1.821255978 + k * 1.330274429))));
  const tail = 0.3989422804014327 * Math.exp((-z * z) / 2) * poly;
  return z >= 0 ? 1 - tail : tail;
}

export interface Moment {
  /** Home score minus away score. */
  lead: number;
  period: number;
  /** Seconds left in the period. */
  left: number;
}

/** 0..1 for the home team. Never exactly 0 or 1 while time is left. */
export function homeWinProbability({ lead, period, left }: Moment, league: Pick<LeagueDef, 'id' | 'gender' | 'periods' | 'periodMinutes'>): number {
  const m = modelFor(league);
  const later = Math.max(0, league.periods - period) * league.periodMinutes;
  let min = later + left / 60;
  // Level at the buzzer: overtime decides.
  if (min === 0 && lead === 0) min = OVERTIME_MINUTES;
  if (min === 0) return lead > 0 ? 1 : 0;
  const p = phi((lead + m.home * min) / (m.spread * Math.sqrt(min + TAIL)));
  return Math.min(0.999, Math.max(0.001, p));
}

/** The home team's chance right now, or undefined when the game is not live or its clock is unknown. */
export function liveWinProbability(g: Game, league: Pick<LeagueDef, 'id' | 'gender' | 'periods' | 'periodMinutes'>): number | undefined {
  if (g.status !== 'live' || !g.period || g.home.score === null || g.away.score === null) return undefined;
  const paused = g.isBreak || g.isHalftime;
  if (!paused && !g.clock?.trim()) return undefined;
  const left = paused ? 0 : clockToSeconds(g.clock ?? '');
  return homeWinProbability({ lead: g.home.score - g.away.score, period: g.period, left }, league);
}

/** Whole percent for both teams, always adding up to 100 and never claiming certainty. */
export function winPercent(home: number): Record<Side, number> {
  const pct = home > 0 && home < 1 ? Math.min(99, Math.max(1, Math.round(home * 100))) : home * 100;
  return { home: pct, away: 100 - pct };
}
