// Records the source answers the browser tests replay (tests/e2e/fixtures).
// Run it only when a source changes its format:
//
//   node scripts/record-e2e.mjs
//
// Everything the app does not read (links, odds, videos, articles …) is cut, so
// the files stay small enough to review.
import { writeFile } from 'node:fs/promises';

const ESPN = 'https://site.api.espn.com/apis';
const FILES = {
  scoreboard: `${ESPN}/site/v2/sports/basketball/nba/scoreboard?dates=20260105&limit=200`,
  game: `${ESPN}/site/v2/sports/basketball/nba/summary?event=401810362`,
  standings: `${ESPN}/v2/sports/basketball/nba/standings?season=2026`,
  team: `${ESPN}/site/v2/sports/basketball/nba/teams/20`,
  roster: `${ESPN}/site/v2/sports/basketball/nba/teams/20/roster`,
  schedule: `${ESPN}/site/v2/sports/basketball/nba/teams/20/schedule?season=2026&seasontype=2`,
};
const DROP = new Set([
  'links', 'link', 'odds', 'pickcenter', 'againstTheSpread', 'predictor', 'winprobability', 'news', 'article', 'videos', 'highlights',
  'headlines', 'tickets', 'ticketsInfo', 'geoBroadcasts', 'broadcasts', 'wallclock', 'sequenceNumber', 'uid', 'guid', 'standings',
  'injuries', 'contracts', 'contract', 'college', 'birthPlace', 'collegeAthlete', 'hand', 'debutYear', 'experience', 'alternateIds', '$ref',
  'wallets', 'meta', 'leagues', 'seasonseries', 'lastFiveGames', 'franchise', 'nextEvent', 'gamecastAvailable', 'format', 'probables', 'playersInvolved',
]);
const slim = (v) => {
  if (Array.isArray(v)) return v.map((x) => slim(x));
  if (!v || typeof v !== 'object') return v;
  // The answer to /standings nests its own "standings" under every conference.
  return Object.fromEntries(Object.entries(v).filter(([k]) => !DROP.has(k) || (k === 'standings' && Array.isArray(v[k]?.entries))).map(([k, x]) => [k, slim(x)]));
};

for (const [name, url] of Object.entries(FILES)) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
  const data = slim(await res.json());
  // A dozen games around the recorded day are enough for the team page.
  if (name === 'schedule') data.events = data.events.filter((e) => e.date > '2025-12-22' && e.date < '2026-01-20');
  const text = JSON.stringify(data);
  await writeFile(new URL(`../tests/e2e/fixtures/${name}.json`, import.meta.url), text + '\n');
  console.log(name, `${Math.round(text.length / 1024)} KB`);
}
