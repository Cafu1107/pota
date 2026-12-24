import type { ReactNode } from 'react';
import { CloudOff, RotateCw, ShieldAlert } from 'lucide-react';
import { useI18n } from '../../i18n';
import { isUpstreamBlocked, type Upstream } from '../../data/http';
import s from './ui.module.css';

export function Skeleton({ w, h = 12, r, className }: { w?: number | string; h?: number | string; r?: number; className?: string }) {
  return <span aria-hidden className={`${s.skel} ${className ?? ''}`} style={{ width: w, height: h, borderRadius: r }} />;
}

export function EmptyState({ icon, title, hint, action }: { icon?: ReactNode; title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className={s.empty}>
      {icon && <div className={s.emptyIcon}>{icon}</div>}
      <p className={s.emptyTitle}>{title}</p>
      {hint && <p className={s.emptyHint}>{hint}</p>}
      {action && <div className={s.emptyAction}>{action}</div>}
    </div>
  );
}

/** Human name of a data source, for "X is not reachable" messages. */
export function sourceName(upstream: Upstream, t: ReturnType<typeof useI18n>['t']) {
  return upstream === 'tbf' || upstream === 'fls' ? t('sourceTbf') : upstream.startsWith('el') ? 'EuroLeague' : upstream.startsWith('espn') ? 'ESPN' : upstream;
}

export function ErrorState({ onRetry, title, hint, error }: { onRetry?: () => void; title?: string; hint?: string; error?: unknown }) {
  const { t } = useI18n();
  if (isUpstreamBlocked(error)) {
    // Not an outage on our side and retrying won't help: say what is going on.
    return <EmptyState icon={<ShieldAlert size={22} />} title={t('blockedTitle', { source: sourceName(error.upstream, t) })} hint={t('blockedHint')} />;
  }
  return (
    <EmptyState
      icon={<CloudOff size={22} />}
      title={title ?? t('errorTitle')}
      hint={hint ?? t('errorHint')}
      action={
        onRetry && (
          <button type="button" className={s.button} onClick={onRetry}>
            <RotateCw size={15} />
            {t('retry')}
          </button>
        )
      }
    />
  );
}

export function Card({ children, className, as: Tag = 'section', ...rest }: { children: ReactNode; className?: string; as?: 'section' | 'div' | 'article' } & Record<string, unknown>) {
  return (
    <Tag className={`${s.card} ${className ?? ''}`} {...rest}>
      {children}
    </Tag>
  );
}

export function CardHeader({ title, children, id }: { title: ReactNode; children?: ReactNode; id?: string }) {
  return (
    <header className={s.cardHeader}>
      <h2 className={s.cardTitle} id={id}>
        {title}
      </h2>
      {children && <div className={s.cardHeaderAside}>{children}</div>}
    </header>
  );
}
