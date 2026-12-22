// Team schedule as an iCalendar file. Built in the browser from the games the
// team page already loaded, so no server or account is involved.
import type { Game } from '../data/types';

/** Assumed length of a game when the source gives none. */
const GAME_MINUTES = 120;

const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/** RFC 5545 text escaping. */
export function icsText(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Fold lines longer than 75 octets, as RFC 5545 asks. */
export function foldLine(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let cur = '';
  let size = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (size + n > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = '';
      size = 0;
    }
    cur += ch;
    size += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}

export interface IcsOptions {
  calendarName: string;
  leagueName: string;
  /** Absolute link to a game page, shown in the event. */
  gameUrl: (g: Game) => string;
  now?: number;
}

/** Games that have not finished yet and have a confirmed start time. */
export function calendarGames(games: Game[], now = Date.now()): Game[] {
  return games.filter(
    (g) => (g.status === 'scheduled' || g.status === 'live') && !g.timeTbd && new Date(g.start).getTime() + GAME_MINUTES * 60_000 > now,
  );
}

export function teamCalendar(games: Game[], o: IcsOptions): string {
  const now = o.now ?? Date.now();
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Pota//Team schedule//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${icsText(o.calendarName)}`,
  ];
  for (const g of calendarGames(games, now)) {
    const start = new Date(g.start).getTime();
    const where = [g.venue, g.city].filter(Boolean).join(', ');
    lines.push(
      'BEGIN:VEVENT',
      `UID:${icsText(`${g.leagueId}-${g.id}`)}@pota`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART:${stamp(start)}`,
      `DTEND:${stamp(start + GAME_MINUTES * 60_000)}`,
      `SUMMARY:${icsText(`${g.home.team.name} – ${g.away.team.name} (${o.leagueName})`)}`,
      ...(where ? [`LOCATION:${icsText(where)}`] : []),
      `DESCRIPTION:${icsText([g.round, g.broadcast, o.gameUrl(g)].filter(Boolean).join('\n'))}`,
      `URL:${o.gameUrl(g)}`,
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

/** "Fenerbahce Beko" → "fenerbahce-beko". */
export function fileSlug(name: string): string {
  return (
    name
      .toLocaleLowerCase('tr')
      .replace(/ı/g, 'i')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'team'
  );
}

export function downloadCalendar(fileName: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
