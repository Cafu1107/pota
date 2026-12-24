// The final score as a picture to send to friends. It is drawn on a canvas in the
// reader's own browser: no server is involved and nothing is uploaded.
import type { GameDetail, LeagueDef, PlayerLine, Side, TeamRef } from '../data/types';
import type { I18n } from '../i18n';
import { inkOn, teamColors, wash } from './color';
import { fileSlug } from './ics';

export const CARD_W = 1080;
export const CARD_H = 1350;

export interface CardSide {
  name: string;
  /** Up to three letters, drawn when the logo cannot be loaded. */
  mono: string;
  /** Short name for the quarter table. */
  label: string;
  logo?: string;
  color: string;
  score: string;
  lost: boolean;
  periods: string[];
  star?: { name: string; line: string };
}

export interface CardData {
  league: string;
  meta: string;
  status: string;
  periods: string[];
  home: CardSide;
  away: CardSide;
}

/** Top scorer; ties go to the better all-round line. */
export function topScorer(players: PlayerLine[] | undefined): PlayerLine | undefined {
  return (players ?? [])
    .filter((p) => !p.dnp && p.pts > 0)
    .sort((a, b) => b.pts - a.pts || b.reb + b.ast - (a.reb + a.ast))[0];
}

/**
 * Logos come in thumbnail size on the page; the card needs them larger. The extra
 * `card` parameter keeps this request apart from the page's own copy of the same
 * image, which the offline cache may hold in a form a canvas is not allowed to read.
 */
export function cardLogo(src: string | undefined): string | undefined {
  if (!src) return undefined;
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return undefined;
  }
  if (url.protocol !== 'https:') return undefined;
  if (url.hostname === 'a.espncdn.com' && url.searchParams.has('w')) {
    url.searchParams.set('w', '400');
    url.searchParams.set('h', '400');
  }
  url.searchParams.set('card', '1');
  return url.href;
}

const monogram = (team: TeamRef) => {
  if (team.abbr && team.abbr.length <= 4) return team.abbr.slice(0, 3);
  const words = team.name.split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words.map((w) => w[0]).join('') : team.name).slice(0, 3).toLocaleUpperCase('tr-TR');
};

export function cardData(detail: GameDetail, league: LeagueDef, i18n: I18n): CardData {
  const { t } = i18n;
  const g = detail.game;
  const colors = teamColors(g.home.team, g.away.team, 'light');
  const count = Math.max(g.home.periods.length, g.away.periods.length);
  const side = (key: Side): CardSide => {
    const { team, score, periods } = g[key];
    const other = g[key === 'home' ? 'away' : 'home'].score;
    const best = topScorer(detail.box?.[key].players);
    return {
      name: team.name,
      mono: monogram(team),
      label: team.abbr && team.abbr.length <= 4 ? team.abbr : team.short ?? team.name,
      logo: cardLogo(team.logo),
      color: colors[key],
      score: score === null ? '–' : String(score),
      // Not every source says who won.
      lost: score !== null && other !== null && score < other,
      periods: Array.from({ length: count }, (_, i) => String(periods[i] ?? '')),
      star: best && {
        name: best.name,
        line: [t('cardPts', { n: best.pts }), best.reb > 0 && t('cardReb', { n: best.reb }), best.ast > 0 && t('cardAst', { n: best.ast })]
          .filter(Boolean)
          .join(' · '),
      },
    };
  };
  return {
    league: league.name[i18n.lang],
    meta: [i18n.roundLabel(g.round), i18n.dateLong(g.start)].filter(Boolean).join(' · '),
    status: i18n.statusLong(g, league),
    periods: Array.from({ length: count }, (_, i) => i18n.period(league, i + 1)),
    home: side('home'),
    away: side('away'),
  };
}

/** "philadelphia-76ers-124-125-denver-nuggets.png" */
export function cardFileName(d: CardData): string {
  const n = (s: string) => s.replace(/\D/g, '');
  return `${[fileSlug(d.home.name), n(d.home.score), n(d.away.score), fileSlug(d.away.name)].filter(Boolean).join('-')}.png`;
}

/** What goes along with the picture in the message. */
export function cardText(d: CardData): string {
  return `${d.home.name} ${d.home.score} – ${d.away.score} ${d.away.name} · ${d.league}`;
}

// ---------- drawing ----------

const INK = '#12151a';
const INK_2 = '#5b6370';
const LINE = '#e4e7ec';
const RIM = '#c2410c';
const FAMILY = '"Archivo Variable", Archivo, system-ui, sans-serif';
type Width = 'condensed' | 'semi-condensed' | 'normal';
const font = (size: number, weight: number, width: Width = 'normal') => `${weight} ${width} ${size}px ${FAMILY}`;

/** Resolves to null instead of failing: the card then shows the team's letters. */
function loadLogo(src: string | undefined): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    const timer = window.setTimeout(() => resolve(null), 5000);
    const done = (value: HTMLImageElement | null) => {
      window.clearTimeout(timer);
      resolve(value);
    };
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => done(img.naturalWidth ? img : null);
    img.onerror = () => done(null);
    img.src = src;
  });
}

/** Largest size, up to `size`, at which the text fits in `max` pixels. */
function fit(ctx: CanvasRenderingContext2D, text: string, max: number, size: number, weight: number, width: Width) {
  ctx.font = font(size, weight, width);
  const w = ctx.measureText(text).width;
  if (w > max) ctx.font = font(Math.floor((size * max) / w), weight, width);
}

/** One line if it fits, otherwise two of the most even length. */
function splitName(ctx: CanvasRenderingContext2D, name: string, max: number): string[] {
  if (ctx.measureText(name).width <= max) return [name];
  const words = name.split(/\s+/);
  if (words.length < 2) return [name];
  let best: string[] = [name];
  let bestWidth = Infinity;
  for (let i = 1; i < words.length; i++) {
    const lines = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
    const w = Math.max(...lines.map((l) => ctx.measureText(l).width));
    if (w < bestWidth) [best, bestWidth] = [lines, w];
  }
  return best;
}

function drawLogo(ctx: CanvasRenderingContext2D, side: CardSide, img: HTMLImageElement | null, cx: number, cy: number, box: number) {
  if (img) {
    const k = Math.min(box / img.naturalWidth, box / img.naturalHeight);
    const w = img.naturalWidth * k;
    const h = img.naturalHeight * k;
    ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
    return;
  }
  ctx.fillStyle = side.color;
  ctx.beginPath();
  ctx.arc(cx, cy, box * 0.42, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = inkOn(side.color);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = font(box * 0.28, 800, 'semi-condensed');
  ctx.fillText(side.mono, cx, cy + 4);
  ctx.textBaseline = 'alphabetic';
}

/** The net from the app icon. */
function drawMark(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 32, size / 32);
  ctx.strokeStyle = '#fff';
  ctx.lineCap = 'round';
  ctx.lineWidth = 1.5;
  ctx.stroke(new Path2D('M6.9 10.4 10.6 23.6M25.1 10.4 21.4 23.6M6.9 10.4 14.3 23.6M11.45 12.1 17.7 23.6M16 12.5 21.4 23.6M25.1 10.4 17.7 23.6M20.55 12.1 14.3 23.6M16 12.5 10.6 23.6'));
  ctx.lineWidth = 2.3;
  ctx.beginPath();
  ctx.ellipse(16, 9.6, 9.6, 3.1, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

export async function drawCard(d: CardData, site: string): Promise<Blob> {
  const words = JSON.stringify(d) + site;
  const [home, away] = await Promise.all([
    loadLogo(d.home.logo),
    loadLogo(d.away.logo),
    // The canvas does not wait for web fonts by itself.
    ...(['condensed', 'semi-condensed', 'normal'] as const).map((w) => document.fonts.load(font(40, 700, w), words).catch(() => [])),
  ]).then(([h, a]) => [h, a] as [HTMLImageElement | null, HTMLImageElement | null]);

  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  const mid = CARD_W / 2;
  const cols = { home: 284, away: CARD_W - 284 };

  // Ground: white, tinted with the team colors like the game page header.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  const tint = ctx.createLinearGradient(0, 200, CARD_W, 700);
  tint.addColorStop(0, wash(d.home.color, 0.2));
  tint.addColorStop(0.42, wash(d.home.color, 0.04));
  tint.addColorStop(0.58, wash(d.away.color, 0.04));
  tint.addColorStop(1, wash(d.away.color, 0.2));
  ctx.fillStyle = tint;
  ctx.fillRect(0, 0, CARD_W, 900);

  ctx.textAlign = 'center';
  ctx.fillStyle = INK;
  fit(ctx, d.league, 960, 46, 750, 'semi-condensed');
  ctx.fillText(d.league, mid, 98);
  ctx.fillStyle = INK_2;
  fit(ctx, d.meta, 960, 31, 550, 'normal');
  ctx.fillText(d.meta, mid, 148);

  drawLogo(ctx, d.home, home, cols.home, 330, 260);
  drawLogo(ctx, d.away, away, cols.away, 330, 260);

  for (const key of ['home', 'away'] as const) {
    const side = d[key];
    ctx.textAlign = 'center';
    ctx.fillStyle = INK;
    ctx.font = font(46, 750, 'semi-condensed');
    const lines = splitName(ctx, side.name, 440);
    lines.forEach((line, i) => {
      fit(ctx, line, 440, 46, 750, 'semi-condensed');
      ctx.fillText(line, cols[key], (lines.length > 1 ? 526 : 552) + i * 52);
    });
    ctx.fillStyle = side.lost ? INK_2 : INK;
    fit(ctx, side.score, 400, 250, 800, 'condensed');
    ctx.fillText(side.score, cols[key], 812);
  }
  ctx.fillStyle = '#8b93a0';
  ctx.fillRect(mid - 26, 720, 52, 12);

  ctx.fillStyle = d.home.color;
  ctx.fillRect(0, 896, mid - 3, 10);
  ctx.fillStyle = d.away.color;
  ctx.fillRect(mid + 3, 896, mid - 3, 10);
  ctx.fillStyle = INK_2;
  ctx.font = font(33, 650);
  ctx.fillText(d.status, mid, 868);

  // Points per period.
  if (d.periods.length) {
    const left = 64;
    const nameW = 230;
    const colW = Math.min(150, (CARD_W - left * 2 - nameW) / (d.periods.length + 1));
    const x = (i: number) => CARD_W - left - colW * (d.periods.length + 1 - i) + colW / 2;
    ctx.fillStyle = INK_2;
    ctx.font = font(26, 600);
    d.periods.forEach((p, i) => ctx.fillText(p, x(i), 956));
    ctx.fillText('T', x(d.periods.length), 956);
    (['home', 'away'] as const).forEach((key, row) => {
      const side = d[key];
      const y = 1010 + row * 58;
      ctx.fillStyle = LINE;
      ctx.fillRect(left, y - 41, CARD_W - left * 2, 2);
      ctx.fillStyle = side.color;
      ctx.fillRect(left, y - 25, 8, 28);
      ctx.fillStyle = INK;
      ctx.textAlign = 'left';
      fit(ctx, side.label, nameW - 40, 34, 700, 'semi-condensed');
      ctx.fillText(side.label, left + 24, y);
      ctx.textAlign = 'center';
      side.periods.forEach((v, i) => {
        const won = Number(v) > Number(d[key === 'home' ? 'away' : 'home'].periods[i]);
        ctx.fillStyle = won ? INK : INK_2;
        ctx.font = font(34, won ? 750 : 500);
        ctx.fillText(v, x(i), y);
      });
      ctx.fillStyle = side.lost ? INK_2 : INK;
      ctx.font = font(34, 800);
      ctx.fillText(side.score, x(d.periods.length), y);
    });
  }

  // Best scorer of each side.
  for (const key of ['home', 'away'] as const) {
    const { star, color } = d[key];
    if (!star) continue;
    const isHome = key === 'home';
    const edge = isHome ? 64 : CARD_W - 64;
    ctx.fillStyle = color;
    ctx.fillRect(isHome ? edge : edge - 8, 1126, 8, 78);
    ctx.textAlign = isHome ? 'left' : 'right';
    const at = isHome ? edge + 24 : edge - 24;
    ctx.fillStyle = INK;
    fit(ctx, star.name, 420, 38, 750, 'semi-condensed');
    ctx.fillText(star.name, at, 1158);
    ctx.fillStyle = INK_2;
    fit(ctx, star.line, 420, 28, 550, 'normal');
    ctx.fillText(star.line, at, 1200);
  }

  // Footer: where it comes from.
  ctx.fillStyle = RIM;
  ctx.fillRect(0, 1250, CARD_W, 100);
  drawMark(ctx, 50, 1264, 72);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.font = font(44, 800, 'semi-condensed');
  ctx.fillText('Pota', 130, 1316);
  ctx.textAlign = 'right';
  ctx.font = font(30, 600);
  ctx.fillText(site, CARD_W - 64, 1311);

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('canvas'))), 'image/png'));
}
