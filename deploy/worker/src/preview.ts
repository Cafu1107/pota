// Link previews. GitHub Pages answers every game address with the same empty page, so
// WhatsApp, X and the like had nothing to show. A shared game link therefore points here:
// a small page whose tags carry the real score, and which sends people on to the site.
//
// The score is always read from the source, never from the link: nobody can make this
// address say something that did not happen.
import type { GameStatus, TeamRef } from '../../../src/data/types';

export type PreviewLang = 'tr' | 'en';

interface League {
  name: string;
  periods: number;
  espn?: string;
  el?: 'E' | 'U';
}

/** Leagues with a preview; a test keeps this in step with src/data/leagues.ts. */
export const PREVIEW_LEAGUES: Record<string, League> = {
  euroleague: { name: 'EuroLeague', periods: 4, el: 'E' },
  eurocup: { name: 'EuroCup', periods: 4, el: 'U' },
  nba: { name: 'NBA', periods: 4, espn: 'nba' },
  wnba: { name: 'WNBA', periods: 4, espn: 'wnba' },
  gleague: { name: 'NBA G League', periods: 4, espn: 'nba-development' },
  ncaam: { name: 'NCAA', periods: 2, espn: 'mens-college-basketball' },
  ncaaw: { name: 'NCAA', periods: 4, espn: 'womens-college-basketball' },
  nbl: { name: 'NBL', periods: 4, espn: 'nbl' },
  fiba: { name: 'FIBA', periods: 4, espn: 'fiba' },
};

export interface PreviewSide {
  team: Pick<TeamRef, 'name' | 'color' | 'color2'>;
  score: number | null;
  periods: number[];
}

export interface PreviewGame {
  league: League;
  status: GameStatus;
  start: string;
  overtime: boolean;
  home: PreviewSide;
  away: PreviewSide;
}

export interface PreviewRequest {
  leagueId: string;
  gameId: string;
  image: boolean;
  lang: PreviewLang;
}

/** "/mac/nba/401909097", "/mac/euroleague/E2026_187.png"; null for anything else. */
export function parsePreview(url: URL): PreviewRequest | null {
  const m = /^\/mac\/([a-z]{3,10})\/([A-Z]?\d{4,12}(?:_\d{1,4})?)(\.png)?$/.exec(url.pathname);
  const league = m && Object.hasOwn(PREVIEW_LEAGUES, m[1]) ? PREVIEW_LEAGUES[m[1]] : null;
  if (!m || !league) return null;
  const valid = league.el ? new RegExp(`^${league.el}20\\d\\d_\\d{1,4}$`) : /^\d{5,12}$/;
  if (!valid.test(m[2])) return null;
  return { leagueId: m[1], gameId: m[2], image: !!m[3], lang: url.searchParams.get('l') === 'en' ? 'en' : 'tr' };
}

// ---------- reading the sources ----------

const int = (v: unknown): number | null => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 && n < 1000 ? Math.round(n) : null;
};
const text = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 80) : '');
const color = (v: unknown) => (typeof v === 'string' && /^#?[0-9a-f]{6}$/i.test(v) ? `#${v.replace('#', '')}` : undefined);

/** One event from ESPN's scoreboard. */
export function fromEspn(league: League, e: any): PreviewGame | null {
  const c = e?.competitions?.[0];
  const type = (c?.status ?? e?.status)?.type;
  const side = (key: 'home' | 'away'): PreviewSide | null => {
    const x = c?.competitors?.find((k: any) => k?.homeAway === key);
    const name = text(x?.team?.displayName ?? x?.team?.name);
    if (!name) return null;
    return {
      team: { name, color: color(x.team.color), color2: color(x.team.alternateColor) },
      score: type?.state === 'pre' ? null : int(x.score),
      periods: (x.linescores ?? []).map((p: any) => int(p?.value) ?? 0),
    };
  };
  const home = side('home');
  const away = side('away');
  if (!home || !away) return null;
  const status: GameStatus = /POSTPONED/.test(type?.name ?? '')
    ? 'postponed'
    : /CANCEL/.test(type?.name ?? '')
      ? 'cancelled'
      : type?.state === 'post'
        ? 'final'
        : type?.state === 'in'
          ? 'live'
          : 'scheduled';
  return { league, status, start: text(e.date ?? c.date), overtime: home.periods.length > league.periods, home, away };
}

/** A game from EuroLeague's schedule API: final scores only, a running game has none here. */
export function fromEuroleague(league: League, g: any): PreviewGame | null {
  const played = g?.played === true;
  const side = (s: any): PreviewSide | null => {
    const name = text(s?.club?.name);
    if (!name) return null;
    const p = s.partials ?? {};
    const list = [p.partials1, p.partials2, p.partials3, p.partials4, ...Object.values(p.extraPeriods ?? {})].map(int);
    return { team: { name }, score: played ? int(s.score) : null, periods: played ? list.filter((x): x is number => x !== null) : [] };
  };
  const home = side(g?.local);
  const away = side(g?.road);
  if (!home || !away) return null;
  const state = text(g.gameStatus);
  const status: GameStatus = played ? 'final' : /postpon/i.test(state) ? 'postponed' : /cancel/i.test(state) ? 'cancelled' : 'scheduled';
  return { league, status, start: text(g.utcDate ?? g.date), overtime: home.periods.length > league.periods, home, away };
}

/** Where the answer for a game is, as a proxy path ("<upstream>/<path>"). */
export function sourceOf({ leagueId, gameId }: PreviewRequest): string {
  const league = PREVIEW_LEAGUES[leagueId];
  if (league.espn) return `espn/apis/site/v2/sports/basketball/${league.espn}/scoreboard/${gameId}`;
  const [season, code] = gameId.split('_');
  return `el/v2/competitions/${league.el}/seasons/${season}/games/${Number(code)}`;
}

export function readGame({ leagueId }: PreviewRequest, body: string): PreviewGame | null {
  const league = PREVIEW_LEAGUES[leagueId];
  try {
    const json = JSON.parse(body);
    return league.espn ? fromEspn(league, json) : fromEuroleague(league, json);
  } catch {
    return null; // EuroLeague sometimes answers in XML
  }
}

// ---------- words ----------

const WORDS = {
  tr: { final: 'Maç sonucu', live: 'Canlı', postponed: 'Ertelendi', cancelled: 'İptal edildi', ot: 'uzatma', periods: 'Çeyrekler', halves: 'Devreler', open: 'Maçı Pota’da aç', any: 'Basketbol maçı' },
  en: { final: 'Final', live: 'Live', postponed: 'Postponed', cancelled: 'Cancelled', ot: 'overtime', periods: 'Quarters', halves: 'Halves', open: 'Open the game on Pota', any: 'Basketball game' },
} as const;

// Intl would do this too, but loading it takes longer than all the rest of the page.
const MONTHS = {
  tr: ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};

/** The day in Istanbul (UTC+3 all year), where the site's readers are; '' when the source sent no date. */
export function dayText(start: string, lang: PreviewLang): string {
  const d = new Date(Date.parse(start) + 3 * 3600_000);
  return Number.isNaN(d.getTime()) ? '' : `${d.getUTCDate()} ${MONTHS[lang][d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

export function statusText(g: PreviewGame, lang: PreviewLang): string {
  if (g.status === 'scheduled') return '';
  const w = WORDS[lang];
  return `${w[g.status]}${g.status === 'final' && g.overtime ? ` (${w.ot})` : ''}`;
}

const hasScore = (g: PreviewGame) => (g.status === 'final' || g.status === 'live') && g.home.score !== null && g.away.score !== null;

export function previewTitle(g: PreviewGame): string {
  const { home, away } = g;
  return hasScore(g) ? `${home.team.name} ${home.score} – ${away.score} ${away.team.name}` : `${home.team.name} – ${away.team.name}`;
}

export function previewDescription(g: PreviewGame, lang: PreviewLang): string {
  const w = WORDS[lang];
  const n = Math.min(g.home.periods.length, g.away.periods.length);
  const periods = hasScore(g) && n > 1 ? Array.from({ length: n }, (_, i) => `${g.home.periods[i]}–${g.away.periods[i]}`).join(', ') : '';
  return [g.league.name, statusText(g, lang), dayText(g.start, lang), periods && `${g.league.periods === 2 ? w.halves : w.periods}: ${periods}`].filter(Boolean).join(' · ');
}

// ---------- the page ----------

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ENTITIES[c]);

/** No script runs here and nothing is loaded; the page only sends the visitor on. */
export const PAGE_HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
};

export function previewPage(req: PreviewRequest, game: PreviewGame | null, origin: string, site: string): string {
  const { lang, leagueId, gameId } = req;
  const w = WORDS[lang];
  const query = lang === 'en' ? '?l=en' : '';
  const self = `${origin}/mac/${leagueId}/${gameId}`;
  const target = `${site}/mac/${leagueId}/${gameId}`;
  const title = game ? previewTitle(game) : `${w.any} · ${PREVIEW_LEAGUES[leagueId].name}`;
  const description = game ? previewDescription(game, lang) : 'Pota';
  const image = game ? `${self}.png${query}` : `${site}/onizleme.png`;
  const meta = (key: 'property' | 'name', name: string, content: string) => `<meta ${key}="${name}" content="${esc(content)}">`;
  // og:url names this page, not the site's: the site answers game addresses with status 404.
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<title>${esc(title)}</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
${meta('name', 'description', description)}
${meta('property', 'og:type', 'website')}
${meta('property', 'og:site_name', 'Pota')}
${meta('property', 'og:title', title)}
${meta('property', 'og:description', description)}
${meta('property', 'og:url', `${self}${query}`)}
${meta('property', 'og:locale', lang === 'tr' ? 'tr_TR' : 'en_GB')}
${meta('property', 'og:image', image)}
${meta('property', 'og:image:type', 'image/png')}
${meta('property', 'og:image:width', '1200')}
${meta('property', 'og:image:height', '630')}
${meta('property', 'og:image:alt', title)}
${meta('name', 'twitter:card', 'summary_large_image')}
<meta http-equiv="refresh" content="0;url=${esc(target)}">
<style>:root{color-scheme:light dark}body{font:16px/1.5 system-ui,sans-serif;margin:0;min-height:100vh;display:grid;place-content:center;text-align:center;padding:24px}a{color:inherit}</style>
</head>
<body>
<h1>${esc(title)}</h1>
<p>${esc(description)}</p>
<p><a href="${esc(target)}">${esc(w.open)}</a></p>
</body>
</html>
`;
}
