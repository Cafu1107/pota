// Draws public/onizleme.png, the picture WhatsApp, X and the like show for the site's address:
// node scripts/make-site-preview.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = new URL('../', import.meta.url);
const font = (subset) => readFileSync(new URL(`node_modules/@fontsource-variable/archivo/files/archivo-${subset}-wdth-normal.woff2`, root)).toString('base64');
const mark = readFileSync(new URL('public/favicon.svg', root), 'utf8').replace(/<rect[^>]*\/>/, '');
const face = (subset, range) =>
  `@font-face{font-family:Archivo;src:url(data:font/woff2;base64,${font(subset)});font-weight:100 900;font-stretch:62% 125%;unicode-range:${range}}`;

const html = `<!doctype html><meta charset="utf-8"><style>
${face('latin', 'U+0000-00FF, U+0131, U+2000-206F')}${face('latin-ext', 'U+0100-0130, U+0132-02BA')}
*{margin:0;box-sizing:border-box}
body{width:1200px;height:630px;display:grid;grid-template-columns:730px 470px;background:#101318;color:#fff;font-family:Archivo}
main{padding:0 0 0 72px;align-self:center}
h1{font-size:190px;line-height:1;font-weight:800;font-stretch:87%;letter-spacing:-.02em}
p{font-size:52px;line-height:1.2;font-weight:700;font-stretch:87%;margin-top:22px}
small{display:block;font-size:32px;line-height:1.4;font-weight:500;color:#b3bac6;margin-top:28px}
div{background:#ea580c;display:grid;place-items:center}
svg{width:390px;height:390px}
</style><main><h1>Pota</h1><p>Canlı basketbol skorları<br>ve istatistikler</p><small>EuroLeague · EuroCup · NBA · WNBA</small></main><div>${mark}</div>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: fileURLToPath(new URL('public/onizleme.png', root)) });
await browser.close();
