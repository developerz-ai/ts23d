// Paint flakes (`chips`) and the noise under them: 0 is a whole film for every painter, flakes are
// drawn by more than one row of texels, and no octave is finer than the texels can hold.

import { describe, expect, it } from 'bun:test';
import { type Canvas, createCanvas, noiseAt } from './canvas.ts';
import { paintStrip } from './strip.ts';
import type { StripKind } from './types.ts';

// One row of the 2048² sheet: texels 2 mm long and 16 mm tall.
const row = (metresV = 0.5): Canvas => createCanvas(2048, 32, 4, metresV, true);

/** `mix` is how much of the second colour (rust, bare wood) shows: under a whole film, none. */
function film(kind: StripKind, chips: number, seed = 11): Canvas {
  const c = row();
  const params = { paint: 1, chips, rust: 0, streaks: 0, grain: 0, relief: 1 };
  paintStrip(c, { kind, scaleMetres: 0.5, roughness: 0.4, metalness: 1, params }, seed);
  return c;
}

const bareShare = (c: Canvas): number => c.mix.filter((m) => m > 0.5).length / c.mix.length;

/** Mean height, in texels, of the runs of bare texels up each column. */
function flakeRows(c: Canvas): number {
  let texels = 0;
  let runs = 0;
  for (let x = 0; x < c.w; x++)
    for (let y = 0; y < c.h; y++) {
      if ((c.mix[y * c.w + x] ?? 0) <= 0.5) continue;
      texels++;
      if (y === 0 || (c.mix[(y - 1) * c.w + x] ?? 0) <= 0.5) runs++;
    }
  return texels / runs;
}

describe('chips', () => {
  it('0 leaves the film whole, wherever the noise peaks', () => {
    for (const kind of ['metal', 'planks'] as const)
      for (const seed of [1, 2, 3, 4]) {
        const bare = bareShare(film(kind, 0, seed));
        expect({ kind, seed, bare }).toEqual({ kind, seed, bare: 0 });
      }
  });

  it('0 leaves riveted plates whole: a chip there shows as bare metal', () => {
    const bare = (chips: number): number => {
      const c = row();
      const params = { chips, rust: 0 };
      paintStrip(c, { kind: 'plates', scaleMetres: 0.5, roughness: 0.5, params }, 11);
      return c.metal.filter((m) => m > 0).length;
    };
    expect(bare(0.3)).toBeGreaterThan(0);
    expect(bare(0)).toBe(0);
  });

  it('riveted plates keep their paint on the row’s edges, which is all a thin part shows', () => {
    const c = row();
    const params = { chips: 1, rust: 0 };
    paintStrip(c, { kind: 'plates', scaleMetres: 0.5, roughness: 0.5, params }, 11);
    const bare = (y: number): number =>
      c.metal.subarray(y * c.w, (y + 1) * c.w).filter((m) => m > 0).length;
    expect([bare(0), bare(c.h - 1)]).toEqual([0, 0]);
    expect(bare(c.h / 2)).toBeGreaterThan(0);
  });

  it('flakes are more than a row of texels tall: one row reads as a dash on a big plate', () => {
    for (const chips of [0.1, 0.2, 0.38])
      expect(flakeRows(film('metal', chips))).toBeGreaterThan(1.7);
  });

  it('more chips bare more of the film, from a few flakes to most of it', () => {
    const share = [0, 0.1, 0.2, 0.38, 0.6, 1].map((chips) => bareShare(film('metal', chips)));
    for (let i = 1; i < share.length; i++) expect(share[i]).toBeGreaterThan(share[i - 1] ?? 1);
    expect(share[2]).toBeLessThan(0.05);
    expect(share[5]).toBeGreaterThan(0.5);
  });

  it('shows rust, not a metal of its colour, which mirrors black', () => {
    const c = film('metal', 0.38);
    const metal = c.metal.filter((m, i) => m > 0 && (c.mix[i] ?? 0) > 0.5).length;
    expect(metal).toBe(0);
  });
});

describe('noiseAt', () => {
  const ratios = (octaves: number, size: number): number[] => {
    const c = row();
    const out: number[] = [];
    for (let i = 1; i < 60; i++) {
      const at = [i * 0.0137, i * 0.0071, size, size, 5] as const;
      const base = noiseAt(c, ...at, 1);
      if (Math.abs(base) > 0.05) out.push(noiseAt(c, ...at, octaves) / base);
    }
    return out;
  };

  it('leaves out octaves finer than 1.5 texels, which only alias', () => {
    // 1.5 texels are 23 mm up the row: a 4 cm feature has no room for a second octave.
    const r = ratios(4, 0.04);
    expect(Math.max(...r) - Math.min(...r)).toBeLessThan(1e-9);
    expect(r[0]).toBeLessThan(1);
  });

  it('keeps every octave the texels can hold', () => {
    const r = ratios(4, 0.4);
    expect(Math.max(...r) - Math.min(...r)).toBeGreaterThan(0.1);
  });
});
