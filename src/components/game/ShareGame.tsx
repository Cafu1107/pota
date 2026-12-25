import { useEffect, useId, useRef, useState } from 'react';
import { Check, Download, Link2, Share2, X } from 'lucide-react';
import type { GameDetail, LeagueDef } from '../../data/types';
import { useI18n } from '../../i18n';
import { CARD_H, CARD_W, cardData, cardFileName, cardText, drawCard } from '../../lib/shareCard';
import { shareLink } from '../../lib/shareLink';
import { Skeleton } from '../ui/States';
import s from './share.module.css';

type Card = { file: File; url: string };

/** "Share" on a finished game: a picture of the result, made on this device. */
export function ShareGame({ detail, league }: { detail: GameDetail; league: LeagueDef }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={s.open} onClick={() => setOpen(true)}>
        <Share2 aria-hidden size={15} />
        {t('share')}
      </button>
      {open && <ShareDialog detail={detail} league={league} onClose={() => setOpen(false)} />}
    </>
  );
}

function ShareDialog({ detail, league, onClose }: { detail: GameDetail; league: LeagueDef; onClose: () => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const ref = useRef<HTMLDialogElement>(null);
  const title = useId();
  // The card shows the game as it was when the dialog opened.
  const [data] = useState(() => cardData(detail, league, i18n));
  const [card, setCard] = useState<Card | null>(null);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  const link = shareLink(league.id, detail.game.id, i18n.lang, import.meta.env.VITE_PROXY_BASE, `${location.origin}${base}`);

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  useEffect(() => {
    let gone = false;
    let url = '';
    drawCard(data, `${location.host}${base}`)
      .then((blob) => {
        if (gone) return;
        url = URL.createObjectURL(blob);
        setCard({ file: new File([blob], cardFileName(data), { type: 'image/png' }), url });
      })
      .catch(() => !gone && setFailed(true));
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [data, base]);

  useEffect(() => {
    if (!copied) return;
    const id = window.setTimeout(() => setCopied(false), 2500);
    return () => window.clearTimeout(id);
  }, [copied]);

  const canShare = !!card && !!navigator.canShare?.({ files: [card.file] });
  const share = () => {
    // Closing the system's share sheet also rejects; there is nothing to tell the reader then.
    if (card) navigator.share({ files: [card.file], text: `${cardText(data)}\n${link}` }).catch(() => undefined);
  };
  const copy = () => navigator.clipboard?.writeText(link).then(() => setCopied(true), () => undefined);

  return (
    <dialog
      ref={ref}
      className={s.dialog}
      aria-labelledby={title}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && ref.current?.close()}
    >
      <div className={s.body}>
        <div className={s.head}>
          <h2 id={title}>{t('shareTitle')}</h2>
          <button type="button" className={s.close} onClick={() => ref.current?.close()} aria-label={t('close')}>
            <X size={18} />
          </button>
        </div>
        <div className={s.preview}>
          {card ? (
            <img src={card.url} width={CARD_W} height={CARD_H} alt={cardText(data)} />
          ) : failed ? (
            <p className={s.failed}>{t('shareFailed')}</p>
          ) : (
            <Skeleton w="100%" h="100%" r={10} />
          )}
        </div>
        <div className={s.actions}>
          {canShare && (
            <button type="button" className={s.primary} onClick={share}>
              <Share2 aria-hidden size={16} />
              {t('share')}
            </button>
          )}
          {card && (
            <a className={canShare ? s.action : s.primary} href={card.url} download={card.file.name}>
              <Download aria-hidden size={16} />
              {t('shareDownload')}
            </a>
          )}
          <button type="button" className={s.action} onClick={copy}>
            {copied ? <Check aria-hidden size={16} /> : <Link2 aria-hidden size={16} />}
            <span aria-live="polite">{copied ? t('shareCopied') : t('shareCopy')}</span>
          </button>
        </div>
      </div>
    </dialog>
  );
}
