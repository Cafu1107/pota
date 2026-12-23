import { readFileSync } from 'node:fs';
import { expect, test as base, type Page } from '@playwright/test';

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8');

/** Which recorded answer belongs to a request; `null` means "the source has nothing". */
function answer(url: URL): string | null {
  const path = url.pathname;
  if (path.endsWith('/nba/scoreboard')) return url.searchParams.get('dates') === '20260105' ? fixture('scoreboard') : '{"events":[]}';
  if (path.endsWith('/scoreboard')) return '{"events":[]}';
  if (path.endsWith('/nba/summary') && url.searchParams.get('event') === '401810362') return fixture('game');
  if (path.endsWith('/nba/standings')) return fixture('standings');
  if (path.endsWith('/nba/teams/20/roster')) return fixture('roster');
  if (path.endsWith('/nba/teams/20/schedule')) return fixture('schedule');
  if (path.endsWith('/nba/teams/20')) return fixture('team');
  return null;
}

/** A page that talks only to the recorded files and fails the test on any script error. */
const test = base.extend<{ app: Page }>({
  app: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route(
      (url) => url.hostname !== 'localhost',
      (route) => route.abort(),
    );
    await page.route('**/{proxy,api}/**', (route) => {
      const body = answer(new URL(route.request().url()));
      return body === null ? route.fulfill({ status: 404, body: '' }) : route.fulfill({ contentType: 'application/json', body });
    });
    await page.clock.setFixedTime(new Date('2026-01-06T09:00:00Z'));
    await use(page);
    expect(errors).toEqual([]);
  },
});

/** Nothing may stick out sideways, whatever the screen. */
const fitsTheScreen = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

test('scores of a day, then into a game', async ({ app }) => {
  // Played on the evening of January 5 in the US, which is already the 6th in Istanbul.
  await app.goto('/?tarih=2026-01-06');
  const game = app.locator('a[href="/mac/nba/401810362"]').first();
  await expect(game).toContainText('124');
  await expect(game).toContainText('125');
  await fitsTheScreen(app);
  await game.click();
  await expect(app).toHaveURL(/\/mac\/nba\/401810362/);
});

test('game page: summary, box score, plays and shot chart', async ({ app }) => {
  await app.goto('/mac/nba/401810362');
  await expect(app.getByRole('heading', { level: 1 })).toHaveText(/Philadelphia 76ers – Denver Nuggets/);
  await expect(app.getByRole('heading', { name: 'Skor farkı' })).toBeVisible();
  await expect(app.getByRole('img', { name: 'Kazanma olasılığı: PHI %0, DEN %100' })).toBeVisible();
  await fitsTheScreen(app);

  await app.getByRole('link', { name: 'Box Score' }).click();
  await expect(app.getByRole('table').filter({ hasText: 'Embiid' })).toBeVisible();
  await fitsTheScreen(app);

  await app.getByRole('link', { name: 'Maç Akışı' }).click();
  await expect(app).toHaveURL(/mac-akisi/);
  await expect(app.getByText('Embiid').first()).toBeVisible();

  await app.getByRole('link', { name: 'Şut Haritası' }).click();
  await expect(app).toHaveURL(/sut-haritasi/);
  await expect(app.locator('main svg circle, main svg path').first()).toBeVisible();
  await fitsTheScreen(app);
});

test('standings list every team', async ({ app }) => {
  await app.goto('/lig/nba/puan-durumu');
  await expect(app.locator('main a[href^="/takim/nba/"]').filter({ hasText: '76ers' }).first()).toBeVisible();
  const teams = await app.locator('main a[href^="/takim/nba/"]').evaluateAll((links) => new Set(links.map((a) => a.getAttribute('href'))).size);
  expect(teams).toBe(30);
  await fitsTheScreen(app);
});

test('team page: roster and games', async ({ app }) => {
  await app.goto('/takim/nba/20/kadro');
  await expect(app.getByText(/Embiid/).first()).toBeVisible();
  await app.goto('/takim/nba/20/maclar');
  await expect(app.locator('a[href="/mac/nba/401810362"]').first()).toBeVisible();
  await fitsTheScreen(app);
});

test('switching to English is remembered', async ({ app }) => {
  await app.goto('/mac/nba/401810362');
  await expect(app.getByRole('heading', { name: 'Skor farkı' })).toBeVisible();
  const english = app.getByRole('button', { name: /^EN$|English/ }).or(app.getByRole('radio', { name: /^EN$|English/ })).filter({ visible: true });
  if ((await english.count()) === 0) await app.getByRole('button', { name: /Ayarlar/ }).filter({ visible: true }).click();
  await english.first().click();
  await expect(app.getByRole('heading', { name: 'Lead tracker' })).toBeVisible();
  await app.reload();
  await expect(app.getByRole('heading', { name: 'Lead tracker' })).toBeVisible();
});

test('Turkish leagues: Wikipedia tables, old links explain the rest, nothing is asked from TBF', async ({ app }) => {
  await app.clock.setFixedTime(new Date('2026-12-23T18:00:00Z'));
  await app.route('https://tr.wikipedia.org/**', (route) =>
    route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: readFileSync(new URL('../fixtures/wiki-turkey.json', import.meta.url), 'utf8') }),
  );
  const tbf: string[] = [];
  app.on('request', (r) => /tbf/.test(r.url()) && tbf.push(r.url()));
  await app.addInitScript(() =>
    localStorage.setItem('pota:favorites', JSON.stringify({ teams: [{ leagueId: 'bsl', id: '1', name: 'Eski Favori' }], leagues: ['bsl'] })),
  );
  await app.goto('/lig/bsl/puan-durumu');
  await expect(app.getByRole('table').getByRole('row')).toHaveCount(17);
  await expect(app.getByRole('row').nth(1)).toContainText('Bahçeşehir Koleji');
  await expect(app.locator('main')).toContainText('21 Aralık 2026');
  const efes = app.getByRole('listitem').filter({ hasText: 'Anadolu Efes' }).filter({ hasText: 'Bahçeşehir' });
  await expect(efes).toContainText('87 – 83');
  await fitsTheScreen(app);
  await app.getByRole('button', { name: 'Sonraki hafta' }).click();
  await expect(app.getByText('Sonuç yok')).toHaveCount(8);
  await app.goto('/lig/tbl');
  await expect(app.getByRole('table').getByRole('row')).toHaveCount(18);
  await fitsTheScreen(app);
  await app.goto('/lig/tkbl');
  await expect(app.locator('main')).toContainText('şu an Pota’da yok');
  for (const path of ['/mac/bsl/1', '/takim/bsl/1', '/oyuncu/bsl/1']) {
    await app.goto(path);
    await expect(app.locator('main a[href="/lig/bsl"]')).toBeVisible();
  }
  await app.goto('/favoriler');
  await expect(app.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(app.getByText('Eski Favori')).toHaveCount(0);
  await app.goto('/ligler');
  await expect(app.locator('main a[href="/lig/euroleague"]')).toBeVisible();
  await expect(app.locator('main a[href="/lig/bsl"]')).toBeVisible();
  await expect(app.locator('main a[href="/lig/tkbl"]')).toHaveCount(0);
  await app.goto('/haberler');
  await expect(app.getByRole('heading', { level: 1 })).toBeVisible();
  await app.goto('/');
  await expect(app.getByText('Bu tarihte maç yok')).toBeVisible({ timeout: 15_000 });
  await fitsTheScreen(app);
  expect(tbf).toEqual([]);
});

test('a source that is down shows a message, not a broken page', async ({ app }) => {
  await app.goto('/mac/nba/1');
  await expect(app.locator('main')).toContainText('bulunamadı', { ignoreCase: true });
});
