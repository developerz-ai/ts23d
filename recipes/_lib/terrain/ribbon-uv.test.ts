// Rock at its real grain. Failure first: the folding projection, given a row that stands for less rock
// than a triangle is tall, lays both ends of the triangle on nearly the same texel and smears it.

import { describe, expect, it } from 'bun:test';
import { createRng, dmath, type Mesh, sdf, stripRect } from '@developerz.ai/ts23d';
import { ribbonUV } from './ribbon-uv.ts';
import { sliced } from './slice.ts';
import { projectStripUV, STRIP_INSET, trueBand } from './strip-inset.ts';
import { texelsPerMetre } from './texels.ts';

const STRIP = 'concrete';
const BAND = trueBand(stripRect(STRIP).metres / 64);
/** Texels a metre gets where the strip lies at its scale, on the exported 2048 sheet. */
const TRUE = (32 * (1 - 2 * STRIP_INSET)) / BAND;

const lump = (cell: number): Mesh =>
  sdf({
    field: (p) => Math.sqrt(p[0] * p[0] + p[1] * p[1] + p[2] * p[2]) - 4 * BAND,
    bounds: [
      [-5 * BAND, -5 * BAND, -5 * BAND],
      [5 * BAND, 5 * BAND, 5 * BAND],
    ],
    resolution: cell,
    color: [1, 1, 1],
    strip: STRIP,
  });

describe('ribbonUV', () => {
  const raw = lump(0.7 * BAND);
  const laid = ribbonUV(raw, STRIP, BAND, createRng(1));

  it('the folding projection smears a tenth of the rock to under a third of its grain', () => {
    expect(texelsPerMetre(projectStripUV(raw, STRIP, BAND), 0.1)).toBeLessThan(TRUE / 3);
  });
  it('keeps the grain on every face, give or take its tilt to the axes', () => {
    // A face turned to all three axes alike is seen at cos 54.7° = 0.58 of the true scale.
    expect(texelsPerMetre(laid, 0.02)).toBeGreaterThan(0.5 * TRUE);
  });
  it('stays inside the padded row and moves no point', () => {
    const r = stripRect(STRIP);
    const pad = STRIP_INSET * (r.v1 - r.v0) - 1e-6;
    for (let i = 1; i < laid.uvs.length; i += 2) {
      expect(laid.uvs[i] ?? 0).toBeGreaterThanOrEqual(r.v0 + pad);
      expect(laid.uvs[i] ?? 1).toBeLessThanOrEqual(r.v1 - pad);
    }
    const corner = (m: Mesh, k: number, c: number): number =>
      m.positions[(m.indices[k] ?? 0) * 3 + c] ?? 0;
    expect(laid.indices.length).toBe(raw.indices.length);
    for (let k = 0; k < raw.indices.length; k += 7)
      for (const c of [0, 1, 2]) expect(corner(laid, k, c)).toBe(corner(raw, k, c));
  });
  it('is the same for the same seed', () => {
    expect(ribbonUV(raw, STRIP, BAND, createRng(1)).uvs).toEqual(laid.uvs);
  });
});

describe('sliced', () => {
  const area = (m: Mesh): number => {
    let sum = 0;
    for (let t = 0; t < m.indices.length; t += 3) {
      const p = [0, 1, 2].map((k) =>
        [0, 1, 2].map((c) => m.positions[(m.indices[t + k] ?? 0) * 3 + c] ?? 0),
      );
      const e = (i: number, c: number): number => (p[i]?.[c] ?? 0) - (p[0]?.[c] ?? 0);
      const n = [0, 1, 2].map((c) => {
        const [i, j] = [(c + 1) % 3, (c + 2) % 3];
        return e(1, i) * e(2, j) - e(1, j) * e(2, i);
      });
      sum += dmath.hypot(n[0] ?? 0, n[1] ?? 0, n[2] ?? 0) / 2;
    }
    return sum;
  };
  const big = lump(3 * BAND);

  it('faces far taller than a row lose the grain; cut into courses they keep it', () => {
    const lay = (m: Mesh): number => texelsPerMetre(ribbonUV(m, STRIP, BAND, createRng(1)), 0.1);
    expect(lay(big)).toBeLessThan(0.45 * TRUE);
    expect(lay(sliced(big, BAND))).toBeGreaterThan(0.5 * TRUE);
  });
  it('covers the same surface', () => {
    expect(area(sliced(big, BAND))).toBeCloseTo(area(big), 4);
  });
  it('leaves alone what is low enough already', () => {
    expect(sliced(big, 100).indices.length).toBe(big.indices.length);
  });
});
