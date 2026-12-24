import { readFileSync } from 'node:fs';
import { AxeBuilder } from '@axe-core/playwright';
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

/** Every rule of the axe accessibility checker, as one readable line per problem. */
const accessibilityProblems = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}`));
};

for (const colorScheme of ['light', 'dark'] as const) {
  test(`accessibility, ${colorScheme} theme`, async ({ app }) => {
    test.slow();
    await app.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    const pages: Array<[string, string]> = [
      ['/?tarih=2026-01-06', 'a[href="/mac/nba/401810362"]'],
      ['/mac/nba/401810362', 'main section'],
      ['/mac/nba/401810362/box-score', 'main table'],
      ['/mac/nba/401810362/mac-akisi', 'main :text("Embiid")'],
      ['/mac/nba/401810362/sut-haritasi', 'main svg circle, main svg path'],
      ['/lig/nba/puan-durumu', 'main table'],
      ['/takim/nba/20', 'main a[href^="/mac/nba/"]'],
      ['/takim/nba/20/kadro', 'main table'],
      ['/ligler', 'h1'],
      ['/favoriler', 'h1'],
      ['/haberler', 'h1'],
      ['/karsilastir', 'h1'],
    ];
    for (const [path, ready] of pages) {
      await app.goto(path);
      await expect(app.locator(ready).first()).toBeAttached();
      expect.soft(await accessibilityProblems(app), path).toEqual([]);
    }
    await app.getByRole('button', { name: 'Ayarlar' }).filter({ visible: true }).click();
    await expect(app.getByRole('dialog')).toBeVisible();
    expect.soft(await accessibilityProblems(app), 'settings').toEqual([]);
    await app.keyboard.press('Escape');
    await app.keyboard.press('Control+k');
    expect.soft(await accessibilityProblems(app), 'empty search').toEqual([]);
    await app.getByRole('combobox').fill('nba');
    await expect(app.getByRole('option').first()).toBeVisible();
    expect.soft(await accessibilityProblems(app), 'search').toEqual([]);
    await app.getByRole('combobox').fill('zz');
    await expect(app.getByRole('option')).toHaveCount(0);
    expect.soft(await accessibilityProblems(app), 'search without results').toEqual([]);
  });
}

test('screen readers hear the names on screen, and a live score when it changes', async ({ app }) => {
  await app.goto('/?tarih=2026-01-06');
  await expect(app.getByRole('link', { name: /Philadelphia 76ers 124\s?, Denver Nuggets 125/ }).first()).toBeVisible();

  let score = '98';
  await app.route('**/nba/summary**', (route) => {
    const game = JSON.parse(fixture('game'));
    const competition = game.header.competitions[0];
    competition.status = { period: 4, displayClock: '5:12', type: { id: '2', name: 'STATUS_IN_PROGRESS', state: 'in', completed: false } };
    for (const c of competition.competitors) {
      c.winner = false;
      c.linescores = c.linescores.slice(0, 4);
      if (c.homeAway === 'home') c.score = score;
      else c.score = '97';
    }
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify(game) });
  });
  await app.goto('/mac/nba/401810362');
  const spoken = app.getByRole('status').filter({ hasText: 'Philadelphia 76ers' });
  await expect(spoken).toHaveText('Philadelphia 76ers 98, Denver Nuggets 97, 4. çeyrek');
  score = '101';
  await expect(spoken).toHaveText('Philadelphia 76ers 101, Denver Nuggets 97, 4. çeyrek', { timeout: 20_000 });
});

test('share: the result of a finished game as a picture', async ({ app }) => {
  // One logo arrives, the other is refused: the card falls back to that team's letters.
  const asked: string[] = [];
  await app.route('https://a.espncdn.com/**card=1**', (route) => {
    asked.push(route.request().url());
    if (!route.request().url().includes('phi')) return route.abort();
    return route.fulfill({
      headers: { 'access-control-allow-origin': '*', 'content-type': 'image/svg+xml' },
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400" fill="#06c"/></svg>',
    });
  });
  await app.addInitScript(() => {
    const shared: unknown[] = [];
    Object.assign(window, { shared });
    navigator.canShare = () => true;
    navigator.share = async (d) => void shared.push({ text: d?.text, files: d?.files?.map((f) => [f.name, f.type, f.size > 20_000]) });
  });
  await app.goto('/mac/nba/401810362');
  const open = app.getByRole('button', { name: 'Paylaş' });
  await open.click();
  const dialog = app.getByRole('dialog', { name: 'Maç sonucunu paylaş' });
  const picture = dialog.getByRole('img', { name: 'Philadelphia 76ers 124 – 125 Denver Nuggets · NBA' });
  await expect(picture).toBeVisible();
  expect(await picture.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])).toEqual([1080, 1350]);
  expect(asked).toHaveLength(2);
  await fitsTheScreen(app);
  expect(await accessibilityProblems(app)).toEqual([]);

  const name = 'philadelphia-76ers-124-125-denver-nuggets.png';
  await dialog.getByRole('button', { name: 'Paylaş' }).click();
  expect(await app.evaluate(() => (window as unknown as { shared: unknown }).shared)).toEqual([
    { text: 'Philadelphia 76ers 124 – 125 Denver Nuggets · NBA\nhttp://localhost:4190/mac/nba/401810362', files: [[name, 'image/png', true]] },
  ]);
  const [download] = await Promise.all([app.waitForEvent('download'), dialog.getByRole('link', { name: 'Resmi indir' }).click()]);
  expect(download.suggestedFilename()).toBe(name);

  await app.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();
});
