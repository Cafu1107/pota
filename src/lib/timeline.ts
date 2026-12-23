import type { Game, LeagueDef, Play } from '../data/types';
import { clockToSeconds } from './time';
import { homeWinProbability } from './winProbability';

interface Pt {
  t: number;
  m: number;
  h: number;
  a: number;
  period: number;
  clock: string;
}

const OT_SECONDS = 5 * 60;

/** The running score as points on one time axis, overtime included. */
export function buildTimeline(plays: Play[], league: LeagueDef | undefined, game: Game) {
  const regLen = (league?.periodMinutes ?? 10) * 60;
  const regs = league?.periods ?? 4;
  const start = (p: number) => (p <= regs ? (p - 1) * regLen : regs * regLen + (p - regs - 1) * OT_SECONDS);
  const len = (p: number) => (p <= regs ? regLen : OT_SECONDS);
  const pts: Pt[] = [{ t: 0, m: 0, h: 0, a: 0, period: 1, clock: '' }];
  let last = pts[0];
  let maxPeriod = 1;
  for (const p of plays) {
    if (p.homeScore === undefined || p.awayScore === undefined) continue;
    const period = Math.max(1, p.period || 1);
    maxPeriod = Math.max(maxPeriod, period);
    if (p.homeScore === last.h && p.awayScore === last.a) continue;
    const elapsed = start(period) + Math.max(0, Math.min(len(period), len(period) - clockToSeconds(p.clock)));
    if (elapsed < last.t) continue;
    last = { t: elapsed, m: p.homeScore - p.awayScore, h: p.homeScore, a: p.awayScore, period, clock: p.clock };
    pts.push(last);
  }
  if (game.status === 'final') maxPeriod = Math.max(maxPeriod, game.period ?? regs, regs);
  const end = game.status === 'final' ? start(maxPeriod) + len(maxPeriod) : Math.max(last.t, start(maxPeriod) + 1);
  const total = Math.max(end, last.t, 1);
  return { pts, total, maxPeriod, start, len };
}

/** Seconds between two points of the line. */
const STEP = 15;

interface ChancePoint {
  t: number;
  /** Home team's chance, 0..1. */
  p: number;
  h: number;
  a: number;
  period: number;
  left: number;
}

/** The home team's chance every few seconds, from the running score. */
export function chanceLine(plays: Play[], league: LeagueDef, game: Game) {
  const line = buildTimeline(plays, league, game);
  const until = game.status === 'final' ? line.total : line.pts[line.pts.length - 1].t;
  const out: ChancePoint[] = [];
  let i = 0;
  for (let period = 1; period <= line.maxPeriod; period++) {
    const from = line.start(period);
    const len = line.len(period);
    for (let sec = period === 1 ? 0 : STEP; sec <= len; sec += STEP) {
      const t = from + sec;
      if (t > until) break;
      while (i + 1 < line.pts.length && line.pts[i + 1].t <= t) i++;
      const { h, a } = line.pts[i];
      const left = len - sec;
      // A level score at the buzzer means overtime, where the model starts afresh.
      out.push({ t, h, a, period, left, p: homeWinProbability({ lead: h - a, period, left }, league) });
    }
  }
  // Live: end on the latest score, which usually falls between two steps.
  const last = line.pts[line.pts.length - 1];
  if (game.status !== 'final' && last.t > (out[out.length - 1]?.t ?? -1)) {
    const left = line.start(last.period) + line.len(last.period) - last.t;
    out.push({ t: last.t, h: last.h, a: last.a, period: last.period, left, p: homeWinProbability({ lead: last.m, period: last.period, left }, league) });
  }
  return { ...line, pts: out };
}
