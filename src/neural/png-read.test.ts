import { describe, expect, test } from 'bun:test';
import { constants, deflateSync } from 'node:zlib';
import { encodePng } from '../core/index.ts';
import { inflate } from './inflate.ts';
import { readPng } from './png-read.ts';

/** A PNG of `raw` (filter bytes included) declared as w × h of `type`, no CRCs. */
function png(w: number, h: number, type: number, raw: Uint8Array, more: Uint8Array[] = []) {
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, w);
  dv.setUint32(4, h);
  ihdr.set([8, type], 8);
  return new Uint8Array(
    Buffer.concat([
      Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10),
      chunk('IHDR', ihdr),
      ...more,
      chunk('IDAT', new Uint8Array(deflateSync(raw, { level: 9 }))),
    ]),
  );
}
function chunk(tag: string, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + body.length);
  new DataView(out.buffer).setUint32(0, body.length);
  out.set(new TextEncoder().encode(tag), 4);
  out.set(body, 8);
  return out;
}

describe('untrusted PNGs', () => {
  test('a small file that unpacks to gigabytes stops at the size its header names', () => {
    const bomb = new Uint8Array(deflateSync(new Uint8Array(64 << 20), { level: 9 }));
    expect(bomb.length).toBeLessThan(100_000);
    const before = process.memoryUsage().arrayBuffers;
    expect(() => inflate(bomb, 1000)).toThrow(/more than 1000 bytes/);
    expect(process.memoryUsage().arrayBuffers - before).toBeLessThan(1 << 20);
    expect(() => readPng(png(2, 2, 6, new Uint8Array(19)), 'x')).toThrow(/more than 18 bytes/);
  });

  test('a stream without its end mark is a truncated file, though every pixel is there', () => {
    const raw = new Uint8Array(18).fill(1);
    const open = deflateSync(raw, { finishFlush: constants.Z_SYNC_FLUSH });
    expect(() => inflate(new Uint8Array(open), 18)).toThrow(/ends early/);
    expect(inflate(new Uint8Array(deflateSync(raw)), 18)).toEqual(raw);
  });

  test('sides within the limit can still be too many pixels: refused before any is unpacked', () => {
    const wide = () => readPng(png(16384, 16384, 6, new Uint8Array(9)), 'x');
    expect(wide).toThrow(/16384×16384 pixels/);
    // A long strip is fine: here it is the data that is short.
    expect(() => readPng(png(16384, 2, 6, new Uint8Array(9)), 'x')).toThrow(/data is short/);
  });

  test('a header that claims more than any engine takes, or is cut short, is refused', () => {
    expect(() => readPng(png(16385, 1, 6, new Uint8Array(9)), 'x')).toThrow(/16385×1 pixels/);
    expect(() => readPng(png(0, 1, 6, new Uint8Array(9)), 'x')).toThrow(/0×1 pixels/);
    const cut = png(1, 1, 6, new Uint8Array(5));
    new DataView(cut.buffer).setUint32(8, 4);
    expect(() => readPng(cut, 'x')).toThrow(/cut short/);
  });

  test('impossible Huffman tables are refused, not decoded to noise', () => {
    // A dynamic block whose 19 code-length codes are all 1 bit long.
    const bits = ['1', '01', '00000', '00000', '1111', '100'.repeat(19)].join('');
    const bytes = (bits.match(/.{1,8}/g) ?? []).map((b) =>
      Number.parseInt([...b.padEnd(8, '0')].reverse().join(''), 2),
    );
    expect(() => inflate(Uint8Array.from([0x78, 0x01, ...bytes, 0, 0]))).toThrow(
      /more Huffman codes than fit/,
    );
  });
});

describe('inflate + readPng (pure TS, browser-safe)', () => {
  test('a bad stream / not a PNG → T3D_IMPORT_UNSUPPORTED', () => {
    expect(() => inflate(Uint8Array.from([0x78, 0x01, 0xff]))).toThrow('T3D_IMPORT_UNSUPPORTED');
    expect(() => readPng(new Uint8Array(40), 'x')).toThrow('T3D_IMPORT_UNSUPPORTED');
  });
  test('inflate matches zlib on stored, fixed and dynamic blocks', () => {
    const text = new TextEncoder().encode('ts23d '.repeat(400));
    const noise = Uint8Array.from({ length: 70000 }, (_, i) => (i * 2654435761) >>> 24);
    for (const data of [new Uint8Array(), text, noise])
      for (const level of [0, 1, 9]) {
        const z = new Uint8Array(deflateSync(data, { level }));
        expect(Buffer.from(inflate(z)).equals(Buffer.from(data))).toBe(true);
      }
  });
  test('codes longer than the lookup table, and every read limit, match zlib', () => {
    // Symbol i occurs 2^i times: code lengths run up to 15 bits.
    const skewed = Uint8Array.from(
      Array.from({ length: 17 }, (_, i) => new Array<number>(1 << i).fill(i)).flat(),
      (v, i) => ((i * 7919) % 131 === 0 ? 200 + (i % 50) : v),
    );
    const z = new Uint8Array(
      deflateSync(skewed, { level: 9, strategy: constants.Z_HUFFMAN_ONLY, memLevel: 9 }),
    );
    for (const max of [skewed.length, skewed.length + 1, 1e9, undefined])
      expect(Buffer.from(inflate(z, max)).equals(Buffer.from(skewed))).toBe(true);
    for (const max of [0, 1, 1023, 1024, 1025, skewed.length - 1])
      expect(() => inflate(z, max)).toThrow(/more than/);
  });
  test('all five row filters on 1 to 4 bytes per pixel, and the palette with alpha', () => {
    // 3 × 5 pixels, row y with filter y; expected values worked out from the PNG formulas.
    const [w, h] = [3, 5];
    for (const [type, c] of [
      [0, 1],
      [4, 2],
      [2, 3],
      [6, 4],
    ] as const) {
      const stride = w * c;
      const want = Uint8Array.from({ length: h * stride }, (_, i) => (i * 37 + (i >> 2) * 5) & 255);
      const raw = new Uint8Array(h * (stride + 1));
      for (let y = 0; y < h; y++) {
        raw[y * (stride + 1)] = y;
        for (let x = 0; x < stride; x++) {
          const v = (dx: number, dy: number): number =>
            x < dx || y < dy ? 0 : (want[(y - dy) * stride + x - dx] ?? 0);
          const [a, b, d] = [v(c, 0), v(0, 1), v(c, 1)];
          const near = [a, b, d].sort(
            (p, q) => Math.abs(a + b - d - p) - Math.abs(a + b - d - q),
          )[0];
          const guess = [0, a, b, (a + b) >> 1, near ?? 0][y] ?? 0;
          raw[y * (stride + 1) + 1 + x] = v(0, 0) - guess;
        }
      }
      const got = readPng(png(w, h, type, raw), 'x').data;
      for (let i = 0; i < w * h; i++) {
        const p = [...want.subarray(i * c, i * c + c)];
        const [r = 0, g = 0] = p;
        const rgba = c === 4 ? p : c === 3 ? [...p, 255] : c === 2 ? [r, r, r, g] : [r, r, r, 255];
        expect([...got.subarray(i * 4, i * 4 + 4)]).toEqual(rgba);
      }
    }
    const pal = [chunk('PLTE', Uint8Array.of(1, 2, 3, 4, 5, 6)), chunk('tRNS', Uint8Array.of(9))];
    expect([...readPng(png(2, 1, 3, Uint8Array.of(0, 0, 1), pal), 'x').data]).toEqual([
      1, 2, 3, 9, 4, 5, 6, 255,
    ]);
  });
  test('readPng round-trips encodePng (filtered, deflated RGBA)', () => {
    const w = 37;
    const h = 23;
    const rgba = Uint8Array.from({ length: w * h * 4 }, (_, i) => (i * 7 + (i >> 5)) & 255);
    const img = readPng(encodePng(w, h, rgba), 'x');
    expect([img.width, img.height]).toEqual([w, h]);
    expect(Buffer.from(img.data).equals(Buffer.from(rgba))).toBe(true);
  });
});
