// Draws the letters for the link preview picture (deploy/worker/src/previewImage.ts) once, so
// the Worker needs no font engine: node scripts/make-preview-font.mjs
// Writes deploy/worker/src/previewFont.ts: each letter row by row as runs of one gray level.
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const DIGITS = '0123456789';
const TEXT =
  " 0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz.,:;-–'’&()/+·!" +
  'ÇĞİÖŞÜçğıöşüÂâÎîÛûÁÀÄÃÅÆÉÈÊËÍÌÏÑÓÒÔÕØÚÙÝáàäãåæéèêëíìïñóòôõøúùýß' +
  'ČĆĐŠŽčćđšžĄĘĖĮŲŪŁŃŚŹŻąęėįųūłńśźżĀĒĢĪĶĻŅāēģīķļņŘřĚěŮůŐőŰű';
const FACES = {
  score: { size: 300, weight: 800, width: 'condensed', chars: DIGITS },
  name: { size: 60, weight: 750, width: 'semi-condensed', chars: TEXT },
  text: { size: 34, weight: 600, width: 'normal', chars: TEXT },
};

const dir = new URL('../node_modules/@fontsource-variable/archivo/files/', import.meta.url);
const font = (subset) => readFileSync(new URL(`archivo-${subset}-wdth-normal.woff2`, dir)).toString('base64');
const browser = await chromium.launch();
const page = await browser.newPage();
const faces = await page.evaluate(
  async ({ faces, latin, ext }) => {
    const family = 'Archivo Preview';
    const load = async (data, unicodeRange) => {
      const face = new FontFace(family, `url(data:font/woff2;base64,${data})`, { weight: '100 900', stretch: '62% 125%', unicodeRange });
      document.fonts.add(await face.load());
    };
    await load(latin, 'U+0000-00FF, U+0131, U+0152-0153, U+2000-206F');
    await load(ext, 'U+0100-0130, U+0132-0151, U+0154-02BA');
    const out = {};
    for (const [name, f] of Object.entries(faces)) {
      const css = `${f.weight} ${f.width} ${f.size}px "${family}"`;
      await document.fonts.load(css, f.chars);
      const canvas = document.createElement('canvas');
      canvas.width = f.size * 2;
      canvas.height = f.size * 2;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const base = Math.round(f.size * 1.4);
      const pad = Math.round(f.size * 0.4);
      out[name] = [...f.chars].map((ch) => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.font = css;
        ctx.fillText(ch, pad, base);
        const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
        let [x0, y0, x1, y1] = [canvas.width, canvas.height, 0, 0];
        for (let y = 0; y < canvas.height; y++)
          for (let x = 0; x < canvas.width; x++)
            if (data[(y * canvas.width + x) * 4 + 3] > 8) [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x + 1), Math.max(y1, y + 1)];
        const [w, h] = x1 > x0 ? [x1 - x0, y1 - y0] : [0, 0];
        const px = [];
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.push(Math.round(data[((y0 + y) * canvas.width + x0 + x) * 4 + 3] / 17));
        return { ch, adv: Math.round(ctx.measureText(ch).width * 4) / 4, x: w ? x0 - pad : 0, y: h ? y0 - base : 0, w, h, px };
      });
    }
    return out;
  },
  { faces: FACES, latin: font('latin'), ext: font('latin-ext') },
);
await browser.close();

// One byte per run: gray level (0–15) in the high half, length minus one in the low half.
const index = {};
let total = 0;
for (const [name, glyphs] of Object.entries(faces)) {
  index[name] = {};
  for (const g of glyphs) {
    const runs = [];
    for (let y = 0; y < g.h; y++) {
      const row = g.px.slice(y * g.w, (y + 1) * g.w);
      for (let i = 0; i < g.w; ) {
        let n = 1;
        while (n < 16 && i + n < g.w && row[i + n] === row[i]) n++;
        runs.push((row[i] << 4) | (n - 1));
        i += n;
      }
    }
    total += runs.length;
    index[name][g.ch] = [g.adv, g.x, g.y, g.w, g.h, Buffer.from(runs).toString('base64')];
  }
}
const lines = Object.entries(index).map(([name, glyphs]) => `  ${name}: {\n${Object.entries(glyphs).map(([ch, g]) => `    ${JSON.stringify(ch)}: ${JSON.stringify(g)},`).join('\n')}\n  },`);
writeFileSync(
  new URL('../deploy/worker/src/previewFont.ts', import.meta.url),
  `// Made by scripts/make-preview-font.mjs from Archivo (SIL Open Font License 1.1). Do not edit.
/** advance, left, top (from the baseline), width, height, runs (base64) */
export type Glyph = readonly [number, number, number, number, number, string];
export const GLYPHS: Record<'score' | 'name' | 'text', Record<string, Glyph>> = {
${lines.join('\n')}
};
`,
);
console.log(`${total} runs`);
