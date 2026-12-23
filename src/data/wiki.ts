// Turkish league tables and week-by-week results from Turkish Wikipedia (CC BY-SA 4.0).
// Volunteers type them in after each round, usually the same day, so this is never live and
// has no dates or tip-off times. It stands in for TBF, which refuses requests from Pota.
// Browsers may call the API directly, so readers do not share the proxy's request limit.
import { queryOptions, useQuery } from '@tanstack/react-query';
import { TABLE_LEAGUES } from './leagues';
import { HttpError, retryOnce } from './http';
import type { StandingRow, TeamRef } from './types';

const API = 'https://tr.wikipedia.org/w/api.php';
const HALF_HOUR = 30 * 60_000;

export interface WikiGame {
  week: number;
  home: TeamRef;
  away: TeamRef;
  /** Null until it is played (or typed in). */
  score: [number, number] | null;
}

export interface WikiLeague {
  rows: StandingRow[];
  games: WikiGame[];
  /** Last edit of the table, ISO. */
  updated: string;
  /** The page people can read and correct. */
  url: string;
}

/** Seasons start in September: "2026-27". */
export function wikiSeason(now = new Date()): string {
  const y = now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() - 1;
  return `${y}-${String((y + 1) % 100).padStart(2, '0')}`;
}

/** Places that mean something, from the table's own "result" codes. Direct promotion has no legend entry here. */
const ZONES: Record<string, StandingRow['zone']> = { PO: 'playoff', PI: 'playin', R: 'down' };

const CODE = '[^\\s=|_]+';
const stripComments = (text: string) => text.replace(/<!--[\s\S]*?-->/g, '');

/** "[[Page|Shown]]" or "[[Page]]" or plain text -> what readers see. */
function teamNames(text: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of text.matchAll(new RegExp(`\\|\\s*name_(${CODE})\\s*=\\s*(?:\\[\\[(?:[^\\]|]*\\|)?([^\\]|]+)\\]\\]|([^\\n|{\\[]+))`, 'g'))) {
    const name = (m[2] ?? m[3]).trim();
    if (name) out.set(m[1], name);
  }
  return out;
}

export function parseTable(source: string): StandingRow[] {
  const text = stripComments(source);
  const names = teamNames(text);
  const num = (key: string, code: string) => {
    const m = new RegExp(`\\|\\s*${key}_${code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*=\\s*(\\d+)`).exec(text);
    return m ? Number(m[1]) : NaN;
  };
  const zones = new Map([...text.matchAll(/\|\s*result(\d+)\s*=\s*([^\s|]+)/g)].map((m) => [Number(m[1]), ZONES[m[2]]]));
  const rows: StandingRow[] = [];
  for (const [, place, code] of text.matchAll(new RegExp(`\\|\\s*team(\\d+)\\s*=\\s*(${CODE})`, 'g'))) {
    const [w, l, pf, pa] = ['win', 'loss', 'gf', 'ga'].map((k) => num(k, code));
    const name = names.get(code);
    // A half-typed row would show wrong numbers: leave the team out instead.
    if (!name || [w, l, pf, pa].some(Number.isNaN)) continue;
    const rank = Number(place);
    rows.push({ rank, team: { id: code, name, abbr: code }, gp: w + l, w, l, pts: 2 * w + l, pf, pa, diff: pf - pa, zone: zones.get(rank) });
  }
  return rows.sort((a, b) => a.rank - b.rank);
}

/** The results grid lists every game under a "<!-- 12. Hafta -->" comment: a score, or a placeholder. */
export function parseGames(source: string): WikiGame[] {
  const start = source.search(/#invoke:Spor sonuçları/);
  if (start < 0) return [];
  const names = teamNames(source.slice(start));
  const games: WikiGame[] = [];
  let week = 0;
  const token = new RegExp(`<!--\\s*(\\d+)\\.\\s*Hafta\\s*-->|\\|\\s*match_(${CODE})_(${CODE})\\s*=[ \\t]*(?:(\\d+)\\s*[-–−]\\s*(\\d+))?`, 'g');
  for (const m of source.slice(start).matchAll(token)) {
    if (m[1]) {
      week = Number(m[1]);
      continue;
    }
    const home = names.get(m[2]);
    const away = names.get(m[3]);
    // Unknown codes are byes ("XXX").
    if (!week || !home || !away) continue;
    games.push({
      week,
      home: { id: m[2], name: home, abbr: m[2] },
      away: { id: m[3], name: away, abbr: m[3] },
      score: m[4] ? [Number(m[4]), Number(m[5])] : null,
    });
  }
  return games.sort((a, b) => a.week - b.week);
}

/** Home and away records and the last five results, only when the grid agrees with the table. */
function addSplits(rows: StandingRow[], games: WikiGame[]) {
  for (const r of rows) {
    const split = { home: [0, 0], away: [0, 0] };
    const form: boolean[] = [];
    for (const g of games) {
      const side = g.home.id === r.team.id ? 'home' : g.away.id === r.team.id ? 'away' : null;
      if (!side || !g.score) continue;
      const won = side === 'home' ? g.score[0] > g.score[1] : g.score[1] > g.score[0];
      split[side][won ? 0 : 1]++;
      form.push(won);
    }
    if (split.home[0] + split.away[0] !== r.w || form.length !== r.gp) continue;
    r.home = split.home.join('-');
    r.away = split.away.join('-');
    r.form = form.slice(-5);
  }
}

const pageTitle = (name: string, season: string) => `${season} ${name}`;
const tableTitle = (name: string, season: string) => `Şablon:${season} ${name} puan durumu`;

export function parseAnswer(json: any, season: string): Record<string, WikiLeague> {
  const pages = new Map<string, { text: string; at: string }>();
  for (const p of json?.query?.pages ?? []) {
    const rev = p.revisions?.[0];
    if (rev) pages.set(p.title, { text: rev.slots?.main?.content ?? '', at: rev.timestamp });
  }
  const out: Record<string, WikiLeague> = {};
  for (const league of TABLE_LEAGUES) {
    const table = pages.get(tableTitle(league.name.tr, season));
    const rows = table ? parseTable(table.text) : [];
    if (!table || !rows.length) continue;
    const title = pageTitle(league.name.tr, season);
    const games = parseGames(pages.get(title)?.text ?? '');
    addSplits(rows, games);
    out[league.id] = { rows, games, updated: table.at, url: `https://tr.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}` };
  }
  return out;
}

/** All leagues in one request, which Wikipedia's CDN keeps for half an hour. */
async function fetchAll(season: string): Promise<Record<string, WikiLeague>> {
  const params = new URLSearchParams({
    action: 'query',
    prop: 'revisions',
    rvprop: 'content|timestamp',
    rvslots: 'main',
    format: 'json',
    formatversion: '2',
    origin: '*',
    maxage: '1800',
    smaxage: '1800',
    titles: TABLE_LEAGUES.flatMap((l) => [pageTitle(l.name.tr, season), tableTitle(l.name.tr, season)]).join('|'),
  });
  const url = `${API}?${params}`;
  const res = await fetch(url);
  if (!res.ok) throw new HttpError(res.status, url);
  const json = await res.json();
  if (json?.error) throw new Error(`Wikipedia: ${json.error.code}`);
  return parseAnswer(json, season);
}

const wikiOptions = (season: string) =>
  // "standings" keeps the last answer on the device (see lib/persist.ts).
  queryOptions({ queryKey: ['standings', 'wiki', season] as const, queryFn: () => fetchAll(season), staleTime: HALF_HOUR, retry: retryOnce });

export function useWikiLeague(leagueId: string) {
  const q = useQuery(wikiOptions(wikiSeason()));
  return { ...q, data: q.data?.[leagueId] };
}
