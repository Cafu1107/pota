// Fits the win probability model in src/lib/winProbability.ts from finished games.
//
//   node scripts/fit-win-model.mjs [league ...]      (default: all)
//
// Model: from now to the end, the margin moves like a random walk with drift.
//   P(home wins) = Φ( (lead + home·min) / (spread·√(min + tail)) )
// `home` is the home team's edge per minute and `spread` the swing per √minute,
// both fitted by maximum likelihood on the score at the end of every quarter
// but the last. `tail` keeps the last seconds honest (a one point lead with
// five seconds left is not a sure win) and is fitted on play-by-play.
//
// Older games fit the model, newer ones check it: the table compares what the
// model said with what happened.
const get = async (url) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
  return res.json();
};

/** Runs `fn` over the list, a few at a time, skipping the ones that fail. */
async function pool(list, size, fn) {
  const out = [];
  let next = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    while (next < list.length) {
      const item = list[next++];
      try { out.push(await fn(item)); } catch (err) { console.error(String(err.message ?? err)); }
    }
  }));
  return out;
}

const YEAR = new Date().getUTCMonth() >= 6 ? new Date().getUTCFullYear() - 1 : new Date().getUTCFullYear() - 2; // last finished season

async function euroleague(code, year) {
  const j = await get(`https://api-live.euroleague.net/v2/competitions/${code}/seasons/${code}${year}/games?limit=1000`);
  const quarters = (s) => [1, 2, 3, 4].map((n) => s.partials?.[`partials${n}`]);
  return j.data.filter((g) => g.played).map((g) => ({
    id: g.gameCode, date: g.utcDate, home: quarters(g.local), away: quarters(g.road), final: g.local.score - g.road.score,
  }));
}

async function espn(slug, months, extra = '') {
  const pages = await pool(months, 3, ([y, m]) =>
    get(`https://site.api.espn.com/apis/site/v2/sports/basketball/${slug}/scoreboard?dates=${y}${String(m).padStart(2, '0')}&limit=1000${extra}`));
  return pages.flatMap((p) => p.events).flatMap((e) => {
    const c = e.competitions[0];
    if (!c.status.type.completed || c.neutralSite) return [];
    const side = (which) => c.competitors.find((x) => x.homeAway === which);
    const quarters = (s) => (s.linescores ?? []).map((l) => l.value);
    return [{
      id: e.id, date: e.date, home: quarters(side('home')), away: quarters(side('away')), final: side('home').score - side('away').score,
      plays: `https://site.api.espn.com/apis/site/v2/sports/basketball/${slug}/summary?event=${e.id}`,
    }];
  });
}

const season = (from, to) => { // months of one season, e.g. (10, 4) = Oct .. Apr
  const out = [];
  for (let y = YEAR, m = from; ; m++) {
    if (m > 12) { m = 1; y++; }
    out.push([y, m]);
    if (m === to) return out;
  }
};

const SETS = {
  // Two seasons of both European cups; also stands in for the leagues without open data.
  euroleague: { minutes: 10, periods: 4, load: async () => (await pool([['E', YEAR], ['E', YEAR - 1], ['U', YEAR], ['U', YEAR - 1]], 1, ([code, year]) => euroleague(code, year))).flat() },
  nba: { minutes: 12, periods: 4, load: () => espn('nba', season(10, 4)) },
  wnba: { minutes: 10, periods: 4, load: () => espn('wnba', [5, 6, 7, 8, 9].map((m) => [YEAR + 1, m])) },
  ncaam: { minutes: 20, periods: 2, load: () => espn('mens-college-basketball', season(11, 2), '&groups=50') },
  ncaaw: { minutes: 10, periods: 4, load: () => espn('womens-college-basketball', season(11, 2), '&groups=50') },
  nbl: { minutes: 10, periods: 4, load: () => espn('nbl', season(9, 2)) },
};

// ---------- maths ----------

/** Standard normal distribution function (Abramowitz & Stegun 26.2.17). */
function phi(z) {
  const k = 1 / (1 + 0.2316419 * Math.abs(z));
  const tail = 0.3989422804014327 * Math.exp((-z * z) / 2) * k * (0.31938153 + k * (-0.356563782 + k * (1.781477937 + k * (-1.821255978 + k * 1.330274429))));
  return z >= 0 ? 1 - tail : tail;
}
const predict = (r, p) => phi((r.lead + p.home * r.min) / (p.spread * Math.sqrt(r.min + p.tail)));
const logLoss = (rows, p) => rows.reduce((sum, r) => {
  const q = Math.min(0.9999, Math.max(0.0001, predict(r, p)));
  return sum - Math.log(r.won ? q : 1 - q);
}, 0) / rows.length;

/** Coordinate search: three smooth parameters do not need anything cleverer. */
function minimise(rows, start, keys) {
  let best = { ...start };
  let loss = logLoss(rows, best);
  for (let step = 0.5; step > 0.005; step /= 2) {
    for (let improved = true; improved; ) {
      improved = false;
      for (const key of keys) for (const dir of [1 + step, 1 / (1 + step)]) {
        const next = { ...best, [key]: best[key] * dir };
        const l = logLoss(rows, next);
        if (l < loss - 1e-9) { best = next; loss = l; improved = true; }
      }
    }
  }
  return best;
}

// ---------- rows ----------

function quarterRows(games, { minutes, periods }) {
  return games.flatMap((g) => {
    if (!g.final || g.home.length < periods || g.away.length < periods) return [];
    let lead = 0;
    return Array.from({ length: periods - 1 }, (_, i) => {
      lead += g.home[i] - g.away[i];
      return { lead, min: (periods - 1 - i) * minutes, won: g.final > 0 };
    });
  });
}

const seconds = (clock) => String(clock ?? '').split(':').reduce((a, b) => a * 60 + Number(b), 0);

/** The score every 15 seconds of the last three minutes of regulation. */
async function endRows(game, { periods }) {
  const j = await get(game.plays);
  const plays = (j.plays ?? []).filter((p) => p.period.number === periods).map((p) => ({ left: seconds(p.clock.displayValue), lead: p.homeScore - p.awayScore }));
  if (plays.length < 20) return [];
  return Array.from({ length: 12 }, (_, i) => 180 - i * 15).flatMap((at) => {
    const last = plays.filter((p) => p.left >= at).at(-1);
    return last && Number.isFinite(last.lead) ? [{ lead: last.lead, min: at / 60, won: game.final > 0 }] : [];
  });
}

function calibration(rows, p) {
  const bins = Array.from({ length: 5 }, () => ({ n: 0, said: 0, happened: 0 }));
  for (const r of rows) {
    const q = predict(r, p);
    const b = bins[Math.min(4, Math.floor(q * 5))];
    b.n++; b.said += q; b.happened += r.won;
  }
  return bins.map((b) => (b.n ? `${Math.round((100 * b.said) / b.n)}→${Math.round((100 * b.happened) / b.n)} (${b.n})` : '–')).join('  ');
}

// ---------- run ----------

const data = {};
const wanted = process.argv.slice(2);
for (const [name, set] of Object.entries(SETS)) {
  if (wanted.length && !wanted.includes(name)) continue;
  try {
    const games = (await set.load()).sort((a, b) => a.date.localeCompare(b.date));
    data[name] = { set, games };
    console.error(`${name}: ${games.length} games`);
  } catch (err) { console.error(`${name}: ${err.message}`); }
}

// The end of a game is played the same way everywhere, so `tail` is shared.
// Multiplicative search, so `home` starts above zero.
const start = { home: 0.06, spread: 2, tail: 0.1 };
const spreads = {};
const ends = [];
for (const [name, { set, games }] of Object.entries(data)) {
  spreads[name] = minimise(quarterRows(games.slice(0, Math.floor(games.length * 0.7)), set), start, ['home', 'spread']);
  if (name !== 'nba' && name !== 'wnba') continue; // ESPN has the play-by-play; EuroLeague limits requests
  const close = games.filter((g) => Math.abs(g.final) <= 12).slice(-140);
  const rows = (await pool(close, 5, (g) => endRows(g, set))).flat();
  ends.push({ name, rows });
}
const tails = [0.02, 0.05, 0.1, 0.15, 0.2, 0.3, 0.4, 0.6, 0.8, 1].map((tail) => ({
  tail, loss: ends.reduce((sum, e) => sum + logLoss(e.rows, { ...spreads[e.name], tail }), 0) / ends.length,
}));
// Without the NBA or WNBA in the run, keep the value the app uses.
const tail = ends.length ? tails.reduce((a, b) => (b.loss < a.loss ? b : a)).tail : 0.6;
if (ends.length) console.log('tail', tail, tails.map((x) => `${x.tail}:${x.loss.toFixed(4)}`).join(' '));
for (const e of ends) console.log(`last 3 minutes ${e.name.padEnd(11)} ${calibration(e.rows, { ...spreads[e.name], tail })}`);

console.log('\nThe first two columns come from every game; the check trains on the older 70% and tests on the rest.');
console.log('league       home/min  spread  test loss (coin flip 0.693)  said→happened % per fifth (games × quarters)');
for (const [name, { set, games }] of Object.entries(data)) {
  const train = games.slice(0, Math.floor(games.length * 0.7));
  const test = quarterRows(games.slice(train.length), set);
  const p = minimise(quarterRows(train, set), { ...start, tail }, ['home', 'spread']);
  const all = minimise(quarterRows(games, set), p, ['home', 'spread']);
  console.log(`${name.padEnd(12)} ${all.home.toFixed(3).padStart(8)}  ${all.spread.toFixed(2).padStart(6)}  ${logLoss(test, p).toFixed(3)}  ${calibration(test, p)}`);
}
