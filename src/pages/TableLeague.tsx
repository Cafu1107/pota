import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, Trophy } from 'lucide-react';
import type { LeagueDef } from '../data/types';
import { useWikiLeague, type WikiGame } from '../data/wiki';
import { useI18n } from '../i18n';
import { togglePinnedLeague, useFavorites } from '../state/favorites';
import { StandingsTable } from '../components/tables/StandingsTable';
import { HeroCard, PageHeader, PageStack, PinButton } from '../components/layout/Page';
import { Flag, LeagueBadge, TeamLogo } from '../components/ui/Media';
import { Card, CardHeader, EmptyState, ErrorState, Skeleton } from '../components/ui/States';
import s from './league.module.css';

function Weeks({ games }: { games: WikiGame[] }) {
  const { t } = useI18n();
  const weeks = useMemo(() => [...new Set(games.map((g) => g.week))], [games]);
  const lastPlayed = useMemo(() => games.reduce((n, g) => (g.score ? Math.max(n, g.week) : n), weeks[0]), [games, weeks]);
  const [picked, setPicked] = useState<number | null>(null);
  const week = picked ?? lastPlayed;
  const idx = weeks.indexOf(week);
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Only the strip moves; scrollIntoView would also pull the page down to it.
    const el = strip.current;
    const on = el?.querySelector<HTMLElement>('[aria-current="true"]');
    if (el && on) el.scrollLeft = on.offsetLeft - el.offsetLeft - (el.clientWidth - on.clientWidth) / 2;
  }, [week]);

  return (
    <Card>
      <CardHeader title={t('wikiResults')} />
      <div className={s.rounds}>
        <button type="button" className={s.roundArrow} disabled={idx <= 0} onClick={() => setPicked(weeks[idx - 1])} aria-label={t('prevWeek')}>
          <ChevronLeft size={18} />
        </button>
        <div className={s.roundStrip} ref={strip}>
          {weeks.map((w) => (
            <button key={w} type="button" className={`${s.round} ${w === week ? s.roundActive : ''}`} aria-current={w === week} onClick={() => setPicked(w)}>
              {t('weekN', { n: w })}
            </button>
          ))}
        </div>
        <button type="button" className={s.roundArrow} disabled={idx >= weeks.length - 1} onClick={() => setPicked(weeks[idx + 1])} aria-label={t('nextWeek')}>
          <ChevronRight size={18} />
        </button>
      </div>
      <ul className={s.wikiGames}>
        {games
          .filter((g) => g.week === week)
          .map((g) => {
            const homeWon = g.score && g.score[0] > g.score[1];
            return (
              <li key={`${g.home.id}-${g.away.id}`} className={s.wikiGame}>
                <span className={`${s.wikiTeam} ${s.wikiHome} ${homeWon ? s.wikiWon : ''}`}>
                  <span>{g.home.name}</span>
                  <TeamLogo team={g.home} size={22} />
                </span>
                <span className={s.wikiScore}>{g.score ? `${g.score[0]} – ${g.score[1]}` : <span className={s.wikiPending}>{t('wikiNotPlayed')}</span>}</span>
                <span className={`${s.wikiTeam} ${g.score && !homeWon ? s.wikiWon : ''}`}>
                  <TeamLogo team={g.away} size={22} />
                  <span>{g.away.name}</span>
                </span>
              </li>
            );
          })}
      </ul>
    </Card>
  );
}

/** A league with a table and results from Wikipedia, but no live scores, game or team pages. */
export function TableLeaguePage({ league }: { league: LeagueDef }) {
  const { t, lang, dateLong } = useI18n();
  const pinned = useFavorites((f) => f.leagues.includes(league.id));
  const q = useWikiLeague(league.id);
  return (
    <PageStack>
      <HeroCard>
        <PageHeader
          media={<LeagueBadge league={league} size={56} />}
          title={league.name[lang]}
          subtitle={
            <>
              <span className={s.region}>
                <Flag code={league.flag} size={16} />
                {t('regionTr')}
              </span>
              {league.gender === 'w' && <span>{t('women')}</span>}
              <span>{league.short}</span>
            </>
          }
          actions={<PinButton active={pinned} onToggle={() => togglePinnedLeague(league.id)} labelOn={t('unpinLeague')} labelOff={t('pinLeague')} />}
        />
      </HeroCard>
      <Card>
        <CardHeader title={t('tabStandings')} />
        <p className={s.note}>
          {t('wikiNote')}
          {q.data && (
            <>
              {' '}
              {t('wikiUpdated', { date: dateLong(q.data.updated) })}{' '}
              <a href={q.data.url} target="_blank" rel="noopener noreferrer" className={s.wikiLink}>
                {t('wikiSource')}
                <ExternalLink size={12} aria-hidden />
              </a>
            </>
          )}
        </p>
        {q.isLoading ? (
          <div className={s.loading}>
            {Array.from({ length: 10 }, (_, i) => (
              <Skeleton key={i} w="100%" h={34} r={6} />
            ))}
          </div>
        ) : q.data ? (
          <StandingsTable groups={[{ rows: q.data.rows }]} league={league} linkTeams={false} />
        ) : q.isError ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} />
        ) : (
          <EmptyState icon={<Trophy size={22} />} title={t('noStandings')} hint={t('noStandingsHint')} />
        )}
      </Card>
      {q.data && q.data.games.length > 0 && <Weeks key={league.id} games={q.data.games} />}
    </PageStack>
  );
}
