# Changelog

All notable changes to Pota are listed here. Dates are in YYYY-MM-DD.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.6.0] - 2026-12-26

### Added
- The site's address now shows a picture and a description when it is sent in
  WhatsApp, on X and the like.
- So does a shared game: the link from the Share button shows both teams, the final
  score and the points per quarter, with the score as a picture in the team colors.

## [1.5.0] - 2026-12-25

### Added
- Share the result of a finished game as a picture: score, points per quarter and
  the top scorer of each team. It is drawn in the reader's own browser and nothing
  is uploaded. Phones open their share menu; elsewhere the picture can be saved or
  the link copied.

## [1.4.0] - 2026-12-24

### Added
- Table and week-by-week results for the Turkish Super League, the Women's Super
  League and TBL (table only), from Turkish Wikipedia. Not live: volunteers enter
  them after the games, and the page says when that last happened.
- Screen readers announce the score of an open live game when it changes.

### Removed
- Live scores, game, team and player pages of the nine Turkish leagues and TBF
  news, for now. The Turkish Basketball
  Federation refuses automated requests since December 2026, so they were only
  showing empty pages. Old links explain this, saved favorites are kept, and one
  line in `src/data/leagues.ts` brings everything back if the data opens again.

### Changed
- Scores load without waiting for a source that never answers.
- The health check lists TBF as paused instead of reporting it as down.
- League logos are downloaded at the size they are shown, about 80 % smaller.

### Fixed
- Breaks in EuroLeague and EuroCup games are named after the quarter that just
  ended. Half-time could show as "End of Quarter 3", because the feed already
  names the next quarter.
- Days, games and the search field are called by the same words on screen and in
  screen readers, so they also work with voice control.
- Team badges without a logo always have readable letters; headings no longer skip
  a level; search results are a valid list for screen readers.

## [1.3.1] - 2026-12-23

### Fixed
- EuroLeague and EuroCup games sometimes failed to load because their feed
  answered in XML for up to 30 seconds. Pota now notices and asks again.
- EuroLeague and EuroCup are back: their feed started refusing everything that
  comes through the proxy ("too many requests"). The hosted site now asks the
  feed directly when that happens.
- EuroLeague and EuroCup overtimes: plays of the first overtime were labelled
  as the second, and shots from every overtime were put in the first.
- The page of a finished NBA, WNBA, college or NBL game now knows it went to
  overtime.

## [1.3.0] - 2026-12-23

### Added
- Win probability on the game page: live percentages and a chart of how each
  team's chances moved. It looks only at the score and the time left, with
  numbers fitted on past seasons (`scripts/fit-win-model.mjs`), and says so.

## [1.2.0] - 2026-12-23

### Added
- "Clutch" badge on live games in the last two minutes within five points;
  those games move to the top of their league.
- "Add to calendar" on a team's games tab: downloads the remaining games as an
  .ics file (UTC times, venue, link back to the game page).
- Twice-daily data source health check (`npm run health`, `upstream-health`
  workflow). It opens a "Data source down" issue when an upstream breaks and
  closes it when everything answers again.
- Clear message when a source blocks the proxy (for example TBF's Cloudflare
  check): league pages, game pages and the scores page now say which source
  is blocked instead of a generic "something went wrong".
- Worker `/img/tbf` route for TBF crests and player photos.

### Changed
- The Worker answers `503` with `x-pota-upstream: blocked` when an upstream
  returns a Cloudflare challenge page, so the site can tell a block from an
  outage. Blocked requests are retried once instead of three times.
- ESPN athlete data is fetched directly from the hosted site.
- Proxy limit raised to 600 requests a minute.
- Dependencies updated with security fixes.

### Fixed
- Accessibility: muted text now meets WCAG AA contrast (4.5:1) on every
  background, league fixture headings follow the page outline, and the two
  side columns on the scores page have their own names. axe reports no
  issues on the main pages in light and dark mode.
- ESPN player pages crashed on day-first birth dates.
- EuroLeague table falls back to the previous round when the current one has
  no standings yet.

### Security
- The proxy only exposes the API and feed paths the app reads; every proxied
  answer carries a sandboxing CSP, nosniff and no-referrer.
- Rate limits on the proxy and comments, constant-time admin token check,
  stricter comment input checks, and a Content Security Policy on the site.

## [1.1.0] - 2026-10-03

### Added
- Head-to-head pages, game highlights and moderated comments.

## [1.0.0] - 2026-10-03

### Added
- First public release: live scores and stats for 18 leagues in Turkish and
  English, news, standings, team and player pages.
- Cloudflare Worker proxy with an edge cache for upstream answers.

[Unreleased]: https://github.com/cankaragoz11/pota/compare/v1.6.0...HEAD
[1.6.0]: https://github.com/cankaragoz11/pota/compare/v1.5.0...v1.6.0
[1.5.0]: https://github.com/cankaragoz11/pota/compare/v1.4.0...v1.5.0
[1.4.0]: https://github.com/cankaragoz11/pota/compare/v1.3.1...v1.4.0
[1.3.1]: https://github.com/cankaragoz11/pota/compare/v1.3.0...v1.3.1
[1.3.0]: https://github.com/cankaragoz11/pota/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/cankaragoz11/pota/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/cankaragoz11/pota/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/cankaragoz11/pota/releases/tag/v1.0.0
