import { expect, it } from 'vitest';
import { parsePreview } from '../deploy/worker/src/preview';
import { shareLink } from '../src/lib/shareLink';

const WORKER = 'https://proxy.example';
const SITE = 'https://site.example/pota';
const at = (proxy: string | undefined, lang = 'tr') => shareLink('nba', '401909097', lang, proxy, SITE);

it('shares the preview page on the hosted site, in an address the Worker knows', () => {
  expect(at(`${WORKER}/proxy`)).toBe(`${WORKER}/mac/nba/401909097`);
  expect(at(`${WORKER}/proxy`, 'en')).toBe(`${WORKER}/mac/nba/401909097?l=en`);
  for (const lang of ['tr', 'en']) expect(parsePreview(new URL(at(`${WORKER}/proxy`, lang)))).toMatchObject({ gameId: '401909097', lang });
});

it('shares the plain address where there is no Worker', () => {
  expect(at(undefined)).toBe(`${SITE}/mac/nba/401909097`);
  expect(at('/proxy')).toBe(`${SITE}/mac/nba/401909097`);
});
