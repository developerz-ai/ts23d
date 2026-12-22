// Mips filled block by block equal the mips of the whole sheet wherever `sample` can look: rows and
// cells, opaque and cutout, at every level, whatever was asked for first.

import { describe, expect, it } from 'bun:test';
import type { PaintedSheet } from '../material/index.ts';
import { regionAt } from '../material/index.ts';
import { chain, type Decode } from './mips.ts';
import { SRGB, sheetMips } from './sheet-mips.ts';
import { sample } from './texture.ts';

/** A noisy sheet: rows and cells of every third region are cutouts, half their texels empty. */
function noisy(size: number): PaintedSheet {
  const map = (seed: number, alpha: boolean): Uint8Array => {
    const out = new Uint8Array(size * size * 4);
    for (let i = 0; i < size * size; i++) {
      const h = Math.imul(i + seed, 0x9e3779b1);
      for (let c = 0; c < 3; c++) out[i * 4 + c] = h >>> (8 * c);
      const cut =
        regionAt(((i % size) + 0.5) / size, (Math.floor(i / size) + 0.5) / size) % 3 === 0;
      out[i * 4 + 3] = alpha && cut ? (h >>> 24 > 127 ? 255 : 0) : 255;
    }
    return out;
  };
  return { size, albedo: map(1, true), normal: map(2, false), orm: map(3, false) };
}

describe('sheetMips', () => {
  // 64: smaller than a block. 512 and 1024: blocks of eight rows and of four.
  for (const size of [64, 512, 1024])
    it(`${size}²: a few regions sample as they do in the whole chain`, () => {
      const sheet = noisy(size);
      const a = new Float32Array(4);
      const b = new Float32Array(4);
      const albedo: Decode = (c, v) => (c === 3 ? v / 255 : (SRGB[v] ?? 0));
      const orm: Decode = (_c, v) => v / 255;
      for (const [map, decode] of [
        ['albedo', albedo],
        ['orm', orm],
      ] as const) {
        // The map filtered in one piece, not by blocks.
        const whole = chain(sheet[map], size, decode, map === 'albedo');
        for (const regions of [
          [33, 60],
          [6, 7],
          [87, 0, 33],
        ]) {
          const some = sheetMips(sheet, map, regions);
          for (const r of regions)
            for (let k = 0; k < 150; k++) {
              const [fu, fv] = [(k * 0.618) % 1, (k * 0.755) % 1];
              const u = r < 56 ? fu * 3 - 1 : (((r - 56) % 16) + fu) / 16;
              const v = r < 56 ? (r + fv) / 64 : 0.875 + (Math.floor((r - 56) / 16) + fv) / 16;
              for (let level = 0; level < 10; level++) {
                sample(whole, level, u, v, a);
                sample(some, level, u, v, b);
                expect(b).toEqual(a);
              }
            }
        }
      }
    });

  // 100 → 50 → 25 → 12.5: half a texel is no level.
  it('halves a hand-made sheet of any size as far as its levels are whole', () => {
    const sizes = (n: number): number[] => sheetMips(noisy(n), 'albedo').map((m) => m.size);
    expect(sizes(100)).toEqual([100, 50, 25]);
    expect(sizes(96)).toEqual([96, 48, 24, 12, 6, 3]);
    expect(sizes(64)).toEqual([64, 32, 16, 8, 4]);
  });

  it('leaves blocks nobody asked for empty, and fills them when somebody does', () => {
    const sheet = noisy(1024);
    const sum = (d: Float32Array): number => d.reduce((s, v) => s + v, 0);
    const [top] = sheetMips(sheet, 'orm', [0]);
    const some = sum(top?.data ?? new Float32Array());
    expect(sheetMips(sheet, 'orm')[0]).toBe(top);
    expect(sum(top?.data ?? new Float32Array())).toBeGreaterThan(some * 8);
  });
});
