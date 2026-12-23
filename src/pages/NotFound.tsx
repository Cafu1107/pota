import { Link, isRouteErrorResponse, useRouteError } from 'react-router';
import { MapPinOff, TriangleAlert } from 'lucide-react';
import { getPausedLeague } from '../data/leagues';
import { useI18n } from '../i18n';
import { EmptyState } from '../components/ui/States';
import { AppShellFallback } from './fallback';
import u from '../components/ui/ui.module.css';

export function NotFound({ title, hint }: { title?: string; hint?: string }) {
  const { t } = useI18n();
  return (
    <EmptyState
      icon={<MapPinOff size={22} />}
      title={title ?? t('notFoundTitle')}
      hint={hint ?? t('notFoundHint')}
      action={
        <Link to="/" className={u.button}>
          {t('goHome')}
        </Link>
      }
    />
  );
}

/** For addresses with a league the site doesn't have, or has paused. */
export function LeagueMissing({ leagueId }: { leagueId?: string }) {
  const { t, lang } = useI18n();
  const paused = getPausedLeague(leagueId);
  if (paused) return <NotFound title={t('leaguePausedTitle', { league: paused.name[lang] })} hint={t('leaguePausedHint')} />;
  return <NotFound title={t('leagueNotFound')} />;
}

export function RouteError() {
  const err = useRouteError();
  const { t } = useI18n();
  const notFound = isRouteErrorResponse(err) && err.status === 404;
  return (
    <AppShellFallback>
      {notFound ? (
        <NotFound />
      ) : (
        <EmptyState
          icon={<TriangleAlert size={22} />}
          title={t('errorTitle')}
          hint={t('errorHint')}
          action={
            <a href={import.meta.env.BASE_URL} className={u.button}>
              {t('goHome')}
            </a>
          }
        />
      )}
    </AppShellFallback>
  );
}
