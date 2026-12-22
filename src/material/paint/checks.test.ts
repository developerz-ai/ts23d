// What is finer than a texel (a split, the gap between two boards) darkens it by its share, so
// weathered boards keep a few hairlines close up and no smudges further off.

import { describe, expect, it } from 'bun:test';
import { createCanvas } from './canvas.ts';
import { HOUSE_STRIPS } from './default-sheet.ts';
import { paintStrip } from './strip.ts';
import type { StripRecipe } from './types.ts';

const WEATHERED = HOUSE_STRIPS.wood_weathered as StripRecipe;
/** Without its rings the second colour shows where splits are, and nowhere else. */
const SPLITS: StripRecipe = { ...WEATHERED, params: { ...WEATHERED.params, rings: 0 } };

/** One strip row `rows` texels tall, `level` mips down: how much of each texel splits fill. */
function splits(rows: number, seed: number, level: number): Float32Array {
  const c = createCanvas(rows * 64, rows, 4, WEATHERED.scaleMetres, true);
  paintStrip(c, SPLITS, seed);
  const k = 1 << level;
  const [w, h] = [c.w / k, c.h / k];
  const out = new Float32Array(w * h);
  c.mix.forEach((m, i) => {
    const at = Math.floor(Math.floor(i / c.w) / k) * w + Math.floor((i % c.w) / k);
    out[at] = (out[at] ?? 0) + m / (k * k);
  });
  return out;
}

const SEEDS = [1, 2, 3, 4];
const all = (rows: number, level: number): number[] =>
  SEEDS.flatMap((s) => [...splits(rows, s, level)]);
const share = (v: readonly number[], over: number): number =>
  v.filter((x) => x > over).length / v.length;
const mean = (v: readonly number[]): number => v.reduce((a, b) => a + b, 0) / v.length;

describe('checks in weathered boards', () => {
  it('are gone two mips down: no dark blobs from a distance', () => {
    // As noise a texel row tall they still marked 12.5 % of the texels there, the worst half black.
    const far = all(32, 2);
    expect(share(far, 0.1)).toBeLessThan(0.02);
    expect(Math.max(...splits(32, 1, 2))).toBeLessThan(0.2);
  });

  it('are few, and fill as much of the wood at every sheet size', () => {
    const [half, house] = [mean(all(32, 0)), mean(all(64, 0))];
    for (const m of [half, house]) {
      expect(m).toBeGreaterThan(0.004);
      expect(m).toBeLessThan(0.015);
    }
    expect(half / house).toBeCloseTo(1, 1);
  });

  it('still show close up, as lines one texel tall and many long', () => {
    const v = splits(32, 1, 0);
    const w = 32 * 64;
    const worst = v.reduce((best, x, i) => (x > (v[best] ?? 0) ? i : best), 0);
    expect(v[worst] ?? 0).toBeGreaterThan(0.25);
    for (const beside of [worst - w, worst + w]) expect(v[beside] ?? 0).toBeLessThan(0.1);
    let long = 0;
    for (let x = worst; (v[x] ?? 0) > 0.05; x++) long++;
    for (let x = worst - 1; (v[x] ?? 0) > 0.05; x--) long++;
    expect(long).toBeGreaterThan(50);
  });
});

describe('the gap between two boards', () => {
  /** The darkest row of a strip 32 texels tall, against its usual row. */
  function darkest(id: 'oak' | 'pine' | 'wood', seed: number): number {
    const c = createCanvas(2048, 32, 4, 0.6, true);
    paintStrip(c, HOUSE_STRIPS[id] as StripRecipe, seed);
    const rows = Array.from({ length: c.h }, (_, y) =>
      mean([...c.tone.subarray(y * c.w, (y + 1) * c.w)]),
    ).sort((x, y) => x - y);
    return (rows[0] ?? 0) / (rows[c.h >> 1] ?? 1);
  }

  it('darkens a row by its share: never a black groove 19 mm wide, never missing', () => {
    // By where the texels fell it was either: 0.49 of the usual tone, or 0.96.
    for (const id of ['oak', 'pine', 'wood'] as const)
      for (const seed of SEEDS) {
        const tone = darkest(id, seed);
        expect({ id, seed, ok: tone > 0.66 && tone < 0.86 }).toEqual({ id, seed, ok: true });
      }
  });
});
