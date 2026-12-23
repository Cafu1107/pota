import { useMemo, useState, type PointerEvent } from 'react';
import type { Game, LeagueDef, Play } from '../../data/types';
import { useI18n } from '../../i18n';
import type { TeamColors } from '../../lib/color';
import { chanceLine } from '../../lib/timeline';
import { liveWinProbability, winPercent } from '../../lib/winProbability';
import { Card, CardHeader } from '../ui/States';
import { useWidth } from './LeadTracker';
import s from './game.module.css';

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

function ChanceChart({ data, game, league, colors }: { data: ReturnType<typeof chanceLine>; game: Game; league: LeagueDef; colors: TeamColors }) {
  const i18n = useI18n();
  const { t } = i18n;
  const [wrap, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const homeAbbr = game.home.team.abbr ?? game.home.team.short ?? game.home.team.name;
  const awayAbbr = game.away.team.abbr ?? game.away.team.short ?? game.away.team.name;
  const H = 132;
  const pad = 8;
  const padB = 24;
  const W = Math.max(width, 280);
  const x = (tt: number) => pad + (tt / data.total) * (W - pad * 2);
  const y = (p: number) => pad + (1 - p) * (H - pad - padB);
  const mid = y(0.5);
  const d = data.pts.map((p, i) => `${i ? 'L' : 'M'} ${x(p.t).toFixed(1)} ${y(p.p).toFixed(1)}`).join(' ');
  const id = `wc-${game.id.replace(/[^a-z0-9]/gi, '')}`;
  const hp = hover !== null ? data.pts[hover] : undefined;
  const lastPct = winPercent(data.pts[data.pts.length - 1].p);

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const tt = ((e.clientX - rect.left - pad) / (rect.width - pad * 2)) * data.total;
    let best = 0;
    data.pts.forEach((p, i) => {
      if (Math.abs(p.t - tt) < Math.abs(data.pts[best].t - tt)) best = i;
    });
    setHover(best);
  };

  return (
    <div ref={wrap} className={s.trackerPlot}>
      {width > 0 && (
        <svg
          width={W}
          height={H}
          role="img"
          aria-label={t('winChanceAria', { home: homeAbbr, h: lastPct.home, away: awayAbbr, a: lastPct.away })}
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
        >
          <defs>
            <clipPath id={`${id}-top`}>
              <rect x={0} y={0} width={W} height={mid} />
            </clipPath>
            <clipPath id={`${id}-bot`}>
              <rect x={0} y={mid} width={W} height={H - mid} />
            </clipPath>
          </defs>
          {Array.from({ length: data.maxPeriod - 1 }, (_, i) => data.start(i + 2)).map((tt) => (
            <line key={tt} x1={x(tt)} x2={x(tt)} y1={pad} y2={H - padB} stroke="var(--grid)" strokeWidth={1} />
          ))}
          <line x1={pad} x2={W - pad} y1={mid} y2={mid} stroke="var(--ink-3)" strokeWidth={1} />
          <path d={d} fill="none" stroke={colors.home} strokeWidth={2} strokeLinejoin="round" clipPath={`url(#${id}-top)`} />
          <path d={d} fill="none" stroke={colors.away} strokeWidth={2} strokeLinejoin="round" clipPath={`url(#${id}-bot)`} />
          <text x={pad + 2} y={pad + 10} className={s.trackerAxis}>
            {homeAbbr}
          </text>
          <text x={pad + 2} y={H - padB - 4} className={s.trackerAxis}>
            {awayAbbr}
          </text>
          {Array.from({ length: data.maxPeriod }, (_, i) => i + 1).map((p) => (
            <text key={p} x={(x(data.start(p)) + x(Math.min(data.total, data.start(p) + data.len(p)))) / 2} y={H - 7} textAnchor="middle" className={s.trackerAxis}>
              {i18n.period(league, p)}
            </text>
          ))}
          {hp && (
            <g>
              <line x1={x(hp.t)} x2={x(hp.t)} y1={pad} y2={H - padB} stroke="var(--ink-2)" strokeWidth={1} />
              <circle cx={x(hp.t)} cy={y(hp.p)} r={4.5} fill={hp.p >= 0.5 ? colors.home : colors.away} stroke="var(--surface)" strokeWidth={2} />
            </g>
          )}
        </svg>
      )}
      {hp && width > 0 && (
        <div className={s.trackerTip} style={{ left: Math.min(Math.max(x(hp.t), 70), W - 70), ...(hp.p >= 0.5 && { top: 'auto', bottom: padB + 2 }) }} role="status">
          <strong className="tnum">
            {t('winChanceNow', hp.p >= 0.5 ? { team: homeAbbr, n: winPercent(hp.p).home } : { team: awayAbbr, n: winPercent(hp.p).away })}
          </strong>
          <span>
            {hp.h} – {hp.a} · {i18n.period(league, hp.period)} {clock(hp.left)}
          </span>
        </div>
      )}
    </div>
  );
}

/** Live: each team's chance now. Finished: how it swung, and how close the winner came to losing. */
export function WinChance({ plays, game, league, colors }: { plays: Play[]; game: Game; league: LeagueDef; colors: TeamColors }) {
  const { t } = useI18n();
  const data = useMemo(() => chanceLine(plays, league, game), [plays, league, game]);
  const now = liveWinProbability(game, league);
  // The first minute of play is too short to draw.
  const hasLine = data.pts.length > 4 && data.pts.some((p) => p.h + p.a > 0);
  if (now === undefined && !(hasLine && game.status === 'final')) return null;
  const abbr = (side: 'home' | 'away') => game[side].team.abbr ?? game[side].team.short ?? game[side].team.name;
  const pct = now === undefined ? undefined : winPercent(now);

  const winner = game.status === 'final' ? (game.home.winner ? 'home' : game.away.winner ? 'away' : undefined) : undefined;
  const lowest = winner && hasLine ? Math.min(...data.pts.map((p) => winPercent(p.p)[winner])) : undefined;

  return (
    <Card>
      <CardHeader title={t('winChance')} />
      <div className={s.chance}>
        {pct && (
          <>
            <div className={s.chanceNow}>
              <span>{t('winChanceNow', { team: abbr('home'), n: pct.home })}</span>
              <span>{t('winChanceNow', { team: abbr('away'), n: pct.away })}</span>
            </div>
            <div className={s.chanceBar} aria-hidden>
              <span style={{ flexGrow: pct.home, background: colors.home }} />
              <span style={{ flexGrow: pct.away, background: colors.away }} />
            </div>
          </>
        )}
        {hasLine && <ChanceChart data={data} game={game} league={league} colors={colors} />}
        {winner && lowest !== undefined && lowest <= 35 && <p className={s.chanceNote}>{t('winChanceLow', { team: game[winner].team.name, n: lowest })}</p>}
        <p className={s.chanceNote}>{t('winChanceNote')}</p>
      </div>
    </Card>
  );
}
