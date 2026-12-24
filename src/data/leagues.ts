import type { LeagueDef, Region, SourceId } from './types';

const TBF_LOGO = 'https://tbf.org.tr/assets/images/sites-logo/';
/** ESPN's league logos are 500 px files; ask for twice the largest size they are drawn at (56 px). */
const espnLogo = (path: string) => `https://a.espncdn.com/combiner/i?img=/i/${path}&w=112&h=112`;

/**
 * Sources that are switched off: nothing is requested from them. Their leagues are hidden,
 * except the ones in WIKI_TABLES, which show a table from Wikipedia instead. TBF has refused every request with a bot check since December
 * 2026; when it answers again (`npm run health` says so), empty this set.
 */
const PAUSED_SOURCES: ReadonlySet<SourceId> = new Set<SourceId>(['tbf']);

// Every league Pota can read. Order is the default reading order on the scores
// page: Turkey, Europe, USA, world.
const ALL_LEAGUES: LeagueDef[] = [
  {
    id: 'bsl', source: 'tbf', tbfPrefix: 'bsl', short: 'BSL', region: 'tr', flag: 'TR', gender: 'm',
    name: { tr: 'Basketbol Süper Ligi', en: 'Turkish Super League' },
    periodMinutes: 10, periods: 4, court: 'fiba', order: 1, logo: TBF_LOGO + 'bslrenkli.svg',
  },
  {
    id: 'kbsl', source: 'tbf', tbfPrefix: 'kbsl', short: 'KBSL', region: 'tr', flag: 'TR', gender: 'w',
    name: { tr: 'Kadınlar Basketbol Süper Ligi', en: 'Turkish Women’s Super League' },
    periodMinutes: 10, periods: 4, court: 'fiba', order: 2, logo: TBF_LOGO + 'kbslrenkli.svg',
  },
  {
    id: 'tbl', source: 'tbf', tbfPrefix: 'tbl', short: 'TBL', region: 'tr', flag: 'TR', gender: 'm',
    name: { tr: 'Türkiye Basketbol Ligi', en: 'Turkish Basketball League' },
    periodMinutes: 10, periods: 4, court: 'fiba', order: 3, logo: TBF_LOGO + 'tblrenkli.svg',
  },
  {
    id: 'tkbl', source: 'tbf', tbfPrefix: 'tkbl', short: 'TKBL', region: 'tr', flag: 'TR', gender: 'w',
    name: { tr: 'Türkiye Kadınlar Basketbol Ligi', en: 'Turkish Women’s Basketball League' },
    periodMinutes: 10, periods: 4, court: 'fiba', order: 4, logo: TBF_LOGO + 'tkblrenkli.svg',
  },
  {
    id: 'tb2l', source: 'tbf', tbfPrefix: 'tb2l', short: 'TB2L', region: 'tr', flag: 'TR', gender: 'm',
    name: { tr: 'Türkiye Basketbol 2. Ligi', en: 'Turkish Basketball 2nd League' },
    periodMinutes: 10, periods: 4, court: 'fiba', order: 5, logo: TBF_LOGO + 'tb2lrenkli.svg',
  },
  {
    id: 'bgl', source: 'tbf', tbfPrefix: 'bgl', short: 'BGL', region: 'tr', flag: 'TR', gender: 'm',
    name: { tr: 'Basketbol Gençler Ligi', en: 'Turkish Youth League' },
    periodMinutes: 10, periods: 4, court: 'fiba', order: 6, logo: TBF_LOGO + 'BGL_lkerlogorenklicropped1.svg',
  },
  {
    id: 'bglk', source: 'tbf', tbfPrefix: 'bglk', short: 'BGLK', region: 'tr', flag: 'TR', gender: 'w',
    name: { tr: 'Basketbol Gençler Ligi Kızlar', en: 'Turkish Girls’ Youth League' },
    periodMinutes: 10, periods: 4, court: 'fiba', order: 7, logo: TBF_LOGO + 'BGL_lkerlogorenklicropped1.svg',
  },
  {
    id: 'ebbl', source: 'tbf', tbfPrefix: 'ebbl', short: 'EBBL', region: 'tr', flag: 'TR', gender: 'm',
    name: { tr: 'Erkekler Bölgesel Basketbol Ligi', en: 'Men’s Regional League' },
    periodMinutes: 10, periods: 4, court: 'fiba', order: 8, logo: TBF_LOGO + 'ebbl-renkli.svg',
  },
  {
    id: 'kbbl', source: 'tbf', tbfPrefix: 'kbbl', short: 'KBBL', region: 'tr', flag: 'TR', gender: 'w',
    name: { tr: 'Kadınlar Bölgesel Basketbol Ligi', en: 'Women’s Regional League' },
    periodMinutes: 10, periods: 4, court: 'fiba', order: 9, logo: TBF_LOGO + 'kbbl-renkli.svg',
  },
  {
    id: 'euroleague', source: 'euroleague', elCode: 'E', short: 'EuroLeague', region: 'eu', flag: 'EU', gender: 'm',
    name: { tr: 'EuroLeague', en: 'EuroLeague' },
    periodMinutes: 10, periods: 4, court: 'fiba', order: 10,
  },
  {
    id: 'eurocup', source: 'euroleague', elCode: 'U', short: 'EuroCup', region: 'eu', flag: 'EU', gender: 'm',
    name: { tr: 'EuroCup', en: 'EuroCup' },
    periodMinutes: 10, periods: 4, court: 'fiba', order: 11,
  },
  {
    id: 'nba', source: 'espn', espnSlug: 'nba', short: 'NBA', region: 'us', flag: 'US', gender: 'm',
    name: { tr: 'NBA', en: 'NBA' },
    periodMinutes: 12, periods: 4, court: 'nba', order: 12, logo: espnLogo('teamlogos/leagues/500/nba.png'),
  },
  {
    id: 'wnba', source: 'espn', espnSlug: 'wnba', short: 'WNBA', region: 'us', flag: 'US', gender: 'w',
    name: { tr: 'WNBA', en: 'WNBA' },
    periodMinutes: 10, periods: 4, court: 'fiba', order: 13, logo: espnLogo('teamlogos/leagues/500/wnba.png'),
  },
  {
    id: 'gleague', source: 'espn', espnSlug: 'nba-development', short: 'G League', region: 'us', flag: 'US', gender: 'm',
    name: { tr: 'NBA G League', en: 'NBA G League' },
    periodMinutes: 12, periods: 4, court: 'nba', order: 14,
  },
  {
    id: 'ncaam', source: 'espn', espnSlug: 'mens-college-basketball', short: 'NCAA', region: 'us', flag: 'US', gender: 'm',
    name: { tr: 'NCAA Erkekler', en: 'NCAA Men' },
    periodMinutes: 20, periods: 2, court: 'ncaa', order: 15, logo: espnLogo('espn/misc_logos/500/ncaa.png'),
  },
  {
    id: 'ncaaw', source: 'espn', espnSlug: 'womens-college-basketball', short: 'NCAAW', region: 'us', flag: 'US', gender: 'w',
    name: { tr: 'NCAA Kadınlar', en: 'NCAA Women' },
    periodMinutes: 10, periods: 4, court: 'ncaa', order: 16, logo: espnLogo('espn/misc_logos/500/ncaa.png'),
  },
  {
    id: 'nbl', source: 'espn', espnSlug: 'nbl', short: 'NBL', region: 'world', flag: 'AU', gender: 'm',
    name: { tr: 'NBL (Avustralya)', en: 'NBL (Australia)' },
    periodMinutes: 10, periods: 4, court: 'fiba', order: 17, logo: espnLogo('teamlogos/leagues/500/nbl.png'),
  },
  {
    id: 'fiba', source: 'espn', espnSlug: 'fiba', short: 'FIBA', region: 'world', flag: 'WORLD', gender: 'm',
    name: { tr: 'FIBA Milli Takımlar', en: 'FIBA National Teams' },
    periodMinutes: 10, periods: 4, court: 'fiba', order: 18, logo: espnLogo('teamlogos/leagues/500/fiba.png'),
  },
];

/** The leagues on the site: everything whose source is not paused. */
export const LEAGUES: LeagueDef[] = ALL_LEAGUES.filter((l) => !PAUSED_SOURCES.has(l.source));

export const isSourcePaused = (source: SourceId) => PAUSED_SOURCES.has(source);

/** Leagues Turkish Wikipedia keeps an up-to-date table for (src/data/wiki.ts). */
const WIKI_TABLES = ['bsl', 'kbsl', 'tbl'];

/** Leagues with a table and results only: no live scores, game, team or player pages. */
export const TABLE_LEAGUES: LeagueDef[] = ALL_LEAGUES.filter((l) => PAUSED_SOURCES.has(l.source) && WIKI_TABLES.includes(l.id)).map((l) => ({ ...l, logo: undefined }));

export const getTableLeague = (id: string | undefined) => TABLE_LEAGUES.find((l) => l.id === id);

/** Every league with a page, for menus and search. */
export const LISTED_LEAGUES: LeagueDef[] = [...LEAGUES, ...TABLE_LEAGUES].sort((a, b) => a.order - b.order);

/** A known league that is hidden for now, so old links can say why. */
export function getPausedLeague(id: string | undefined): LeagueDef | undefined {
  return ALL_LEAGUES.find((l) => l.id === id && PAUSED_SOURCES.has(l.source));
}

const byId = new Map(LEAGUES.map((l) => [l.id, l]));

export function getLeague(id: string | undefined): LeagueDef | undefined {
  return id ? byId.get(id) : undefined;
}

export const REGIONS: Region[] = (['tr', 'eu', 'us', 'world'] as const).filter((r) => LISTED_LEAGUES.some((l) => l.region === r));

export function leaguesByRegion(region: Region): LeagueDef[] {
  return LEAGUES.filter((l) => l.region === region);
}
