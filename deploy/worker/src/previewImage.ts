// The picture of a link preview: a 1200×630 PNG with a palette.
//
// A Worker has no canvas and only a few milliseconds per request, so nothing here touches
// single pixels: the letters were drawn beforehand and stored as runs of one color
// (previewFont.ts), and the PNG's deflate stream is written straight from those runs.
import { hexToRgb, teamColors } from '../../../src/lib/color';
import { dayText, statusText, type PreviewGame, type PreviewLang } from './preview';
import { GLYPHS } from './previewFont';

export const IMAGE_W = 1200;
export const IMAGE_H = 630;
const BAR_Y = 520;
const MID = IMAGE_W / 2;
const EDGE = 40;
const COLUMN = MID - EDGE * 2;

type Face = keyof typeof GLYPHS;

// ---------- packing ----------

const ROW = IMAGE_W + 1; // every row starts with its filter type (0)

const reversed = (code: number, bits: number) => {
  let out = 0;
  for (let i = 0; i < bits; i++) out |= ((code >> i) & 1) << (bits - 1 - i);
  return out;
};
/** Codes of the byte values the palette uses. */
const LITERAL = Uint8Array.from({ length: 48 }, (_, value) => reversed(0x30 + value, 8));
/** For "repeat n bytes" (3–258): the code with its extra bits, and how many bits that is. */
const REPEAT = new Uint16Array(259);
const REPEAT_BITS = new Uint8Array(259);
for (let n = 3, i = 0; i < 28; i++) {
  const extra = i < 8 ? 0 : (i >> 2) - 1;
  const bits = i < 23 ? 7 : 8;
  const code = i < 23 ? reversed(i + 1, 7) : reversed(0b11000000 + i - 23, 8);
  for (let k = 0; k < 1 << extra; k++, n++) {
    REPEAT[n] = code | (k << bits);
    REPEAT_BITS[n] = bits + extra;
  }
}
REPEAT[258] = reversed(0b11000101, 8);
REPEAT_BITS[258] = 8;

/** A zlib stream (fixed codes) that is told runs of equal bytes instead of the bytes. */
export class RunDeflate {
  private out = new Uint8Array(128 * 1024);
  private size = 0;
  private acc = 0;
  private bits = 0;
  private value = -1;
  private length = 0;
  private a = 1;
  private b = 0;

  constructor() {
    this.put(0x0178, 16); // zlib header
    this.put(0b011, 3); // one last block, fixed codes
  }

  private put(value: number, bits: number) {
    this.acc |= value << this.bits;
    this.bits += bits;
    if (this.size + 4 > this.out.length) {
      const more = new Uint8Array(this.size * 2);
      more.set(this.out);
      this.out = more;
    }
    while (this.bits >= 8) {
      this.out[this.size++] = this.acc & 255;
      this.acc >>>= 8;
      this.bits -= 8;
    }
  }

  private checksum(value: number, n: number) {
    this.b = (this.b + n * this.a + (value * n * (n + 1)) / 2) % 65521;
    this.a = (this.a + n * value) % 65521;
  }

  private flush() {
    let n = this.length;
    if (!n) return;
    this.length = 0;
    this.checksum(this.value, n);
    const literal = LITERAL[this.value];
    this.put(literal, 8);
    n--;
    while (n >= 3) {
      const k = Math.min(n, 258);
      this.put(REPEAT[k], REPEAT_BITS[k] + 5); // from one byte ago: distance code 0, five bits
      n -= k;
    }
    for (; n > 0; n--) this.put(literal, 8);
  }

  /** `n` bytes of one palette color. */
  run(value: number, n: number) {
    if (value !== this.value) this.flush();
    this.value = value;
    this.length += n;
  }

  /** The last row again: a filter byte, then `left` and `right` in equal halves. */
  repeatRow(left: number, right: number) {
    this.flush();
    this.checksum(0, 1);
    this.checksum(left, MID);
    this.checksum(right, MID);
    for (let n = ROW; n > 0; n -= 258) {
      const k = Math.min(n, 258);
      this.put(REPEAT[k], REPEAT_BITS[k]);
      // One row (1201) back lies in distance code 20: 1025 and 9 more bits.
      this.put(reversed(20, 5) | ((ROW - 1025) << 5), 14);
    }
  }

  end(): Uint8Array {
    this.flush();
    this.put(0, 7); // end of block
    if (this.bits) this.put(0, 8 - this.bits);
    for (const half of [this.b, this.a]) {
      this.put(half >> 8, 8);
      this.put(half & 255, 8);
    }
    return this.out.subarray(0, this.size);
  }
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  let crc = 0xffffffff;
  for (let i = 4; i < 8 + data.length; i++) crc = CRC[(crc ^ out[i]) & 255] ^ (crc >>> 8);
  view.setUint32(8 + data.length, (crc ^ 0xffffffff) >>> 0);
  return out;
}

// ---------- text ----------

/** A letter the font lacks loses its accent; what is still unknown is left out. */
export function printable(s: string, face: Face): string {
  const has = (c: string) => Object.hasOwn(GLYPHS[face], c);
  return [...s.normalize('NFC')].map((c) => (has(c) ? c : [...c.normalize('NFD')].filter(has).join(''))).join('');
}

const width = (s: string, face: Face) => [...s].reduce((w, c) => w + GLYPHS[face][c][0], 0);

/** One line, or two of the most even length, in the largest face that fits. */
export function nameLines(name: string, max = COLUMN): { face: Face; lines: string[] } {
  const clean = printable(name, 'name').replace(/\s+/g, ' ').trim();
  if (width(clean, 'name') <= max) return { face: 'name', lines: [clean] };
  const words = clean.split(' ');
  const splits = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')]);
  for (const face of ['name', 'text'] as const) {
    const longest = (l: string[]) => Math.max(...l.map((x) => width(x, face)));
    const best = [...splits].sort((a, b) => longest(a) - longest(b))[0];
    if (best && longest(best) <= max) return { face, lines: best };
  }
  let cut = clean;
  while (cut && width(`${cut}...`, 'text') > max) cut = cut.slice(0, -1);
  return { face: 'text', lines: [cut === clean ? clean : `${cut.trimEnd()}...`] };
}

// ---------- drawing ----------

/**
 * From each ground to white in 16 steps: the home half, the away half and the bar.
 * teamColors only lets through colors that white (3:1, all letters here are large) reads on.
 */
function palette(home: string, away: string): Uint8Array {
  const out = new Uint8Array(48 * 3);
  [home, away, '#101318'].forEach((ground, r) => {
    const from = hexToRgb(ground)!;
    for (let i = 0; i < 16; i++) for (let k = 0; k < 3; k++) out[(r * 16 + i) * 3 + k] = Math.round(from[k] + ((255 - from[k]) * i) / 15);
  });
  return out;
}

/** One row of one letter: where it starts, its runs and the colors for the 16 levels. */
interface Strip {
  x: number;
  w: number;
  runs: string;
  at: number;
  colors: Uint8Array;
}

export function previewImage(g: PreviewGame, lang: PreviewLang): Uint8Array<ArrayBuffer> {
  const colors = teamColors({ id: '', ...g.home.team }, { id: '', ...g.away.team }, 'light');
  const rows: (Strip[] | undefined)[] = new Array(IMAGE_H).fill(undefined);

  // Text is added from left to right, so the strips of a row are in order.
  const draw = (s: string, face: Face, x: number, baseline: number, ramp: number, strength = 1) => {
    const levels = Uint8Array.from({ length: 16 }, (_, v) => ramp + Math.round(v * strength));
    for (const c of s) {
      const [adv, left, top, w, h, packed] = GLYPHS[face][c];
      const runs = atob(packed);
      for (let j = 0, at = 0; j < h; j++) {
        (rows[baseline + top + j] ??= []).push({ x: Math.round(x) + left, w, runs, at, colors: levels });
        for (let done = 0; done < w; at++) done += (runs.charCodeAt(at) & 15) + 1;
      }
      x += adv;
    }
  };

  const scored = (g.status === 'final' || g.status === 'live') && g.home.score !== null && g.away.score !== null;
  // Both halves lean on the middle, so a square crop keeps the names and the score.
  (['home', 'away'] as const).forEach((key, i) => {
    const side = g[key];
    const at = (w: number) => (i === 0 ? MID - EDGE - w : MID + EDGE);
    const { face, lines } = nameLines(side.team.name);
    const step = face === 'name' ? 66 : 44;
    const middle = scored ? 132 : 290;
    lines.forEach((l, n) => draw(l, face, at(width(l, face)), middle + step * (n - (lines.length - 1) / 2), i * 16));
    if (scored) {
      const lost = g.status === 'final' && side.score! < g[key === 'home' ? 'away' : 'home'].score!;
      const s = String(side.score);
      draw(s, 'score', at(width(s, 'score')), 455, i * 16, lost ? 0.65 : 1);
    }
  });
  draw('Pota', 'name', EDGE, BAR_Y + 76, 32);
  const facts = [g.league.name, statusText(g, lang), dayText(g.start, lang)].filter(Boolean).map((s) => printable(s, 'text')).join(' · ');
  draw(facts, 'text', IMAGE_W - EDGE - width(facts, 'text'), BAR_Y + 68, 32);

  const data = new RunDeflate();
  for (let y = 0; y < IMAGE_H; y++) {
    const [left, right] = y < BAR_Y ? [0, 16] : [32, 32];
    const strips = rows[y];
    if (!strips && y > 0 && y !== BAR_Y && !rows[y - 1]) {
      data.repeatRow(left, right);
      continue;
    }
    let x = 0;
    const ground = (to: number) => {
      if (x < MID) data.run(left, Math.min(to, MID) - x);
      if (to > MID) data.run(right, to - Math.max(x, MID));
      x = to;
    };
    data.run(0, 1);
    for (const strip of strips ?? []) {
      if (strip.x > x) ground(strip.x);
      let at = strip.x;
      for (let i = strip.at; at < strip.x + strip.w; i++) {
        const byte = strip.runs.charCodeAt(i);
        at += (byte & 15) + 1;
        // Letters may overlap by a pixel; the first one keeps it.
        const n = Math.min(at, IMAGE_W) - x;
        if (n <= 0) continue;
        data.run(strip.colors[byte >> 4], n);
        x += n;
      }
    }
    if (x < IMAGE_W) ground(IMAGE_W);
  }

  const head = new Uint8Array(13);
  const view = new DataView(head.buffer);
  view.setUint32(0, IMAGE_W);
  view.setUint32(4, IMAGE_H);
  head.set([8, 3, 0, 0, 0], 8); // 8 bits, palette
  const parts = [
    Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10),
    chunk('IHDR', head),
    chunk('PLTE', palette(colors.home, colors.away)),
    chunk('IDAT', data.end()),
    chunk('IEND', new Uint8Array(0)),
  ];
  const png = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    png.set(p, at);
    at += p.length;
  }
  return png;
}
