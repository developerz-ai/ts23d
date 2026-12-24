// The fern far off. Failure first (D1426): last year's frond was the green one's picture under a brown tint,
// a broad olive paddle; the crown was not drawn; and LOD2 cut every frond to a point at its tip, so that it
// was a triangle.
import { describe, expect, it } from 'bun:test';
import { cross, dmath, type Mesh, type StripId, stripRect, type Vec3 } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { sub } from './cards.ts';
import { CROWN_SCALES, DRY_CELLS, DRY_FERN, DRY_FROND } from './dry-fern.ts';
import { fern_male, fern_male_young } from './ground_cover.ts';
import { FROND, FROND_CELLS } from './strips.ts';

interface Face {
  readonly ps: readonly [Vec3, Vec3, Vec3];
  readonly cell: number;
  /** Where its middle lies along the cell, 0..1. */
  readonly along: number;
  readonly area: number;
}

/** The faces that wear `strip`. */
function facesOn(m: Mesh, strip: StripId, cells: number): Face[] {
  const r = stripRect(strip);
  return Array.from({ length: m.indices.length / 3 }, (_, t) => {
    const ids = [0, 1, 2].map((k) => m.indices[t * 3 + k] ?? 0);
    const [a, b, c] = ids.map(
      (v): Vec3 => [
        m.positions[v * 3] ?? 0,
        m.positions[v * 3 + 1] ?? 0,
        m.positions[v * 3 + 2] ?? 0,
      ],
    );
    const mean = (of: 0 | 1): number => ids.reduce((s, v) => s + (m.uvs[v * 2 + of] ?? 0) / 3, 0);
    if (!a || !b || !c || mean(1) < r.v0 || mean(1) > r.v1) return [];
    const u = ((mean(0) - r.u0) / (r.u1 - r.u0)) * cells;
    const area = dmath.norm(cross(sub(b, a), sub(c, a))) / 2;
    return [{ ps: [a, b, c] as const, cell: Math.floor(u), along: u - Math.floor(u), area }];
  }).flat();
}

describe.each([
  ['fern_male', fern_male],
  ['fern_male_young', fern_male_young],
] as const)('%s far off', (_, asset) => {
  const meshOf = (lod: 1 | 2): Mesh => {
    const m = compiled(asset, lod).parts.find((p) => p.name === 'fronds')?.mesh;
    if (!m) throw new Error('no fronds');
    return m;
  };

  it.each([1, 2] as const)('keeps last year’s frond dry, on the ground, at LOD%d', (lod) => {
    const dry = facesOn(meshOf(lod), DRY_FERN, DRY_CELLS).filter((f) => f.cell === DRY_FROND);
    expect(dry.length).toBeGreaterThanOrEqual(4);
    for (const { ps } of dry) for (const p of ps) expect(p[2]).toBeLessThan(0.12);
  });

  it('stands on its brown crown at LOD1', () => {
    const crown = facesOn(meshOf(1), DRY_FERN, DRY_CELLS).filter((f) => f.cell === CROWN_SCALES);
    expect(crown.length).toBe(8);
    const all = crown.flatMap((f) => f.ps);
    expect(Math.max(...all.map((p) => p[2]))).toBeWithin(0.05, 0.1);
    expect(Math.max(...all.map((p) => dmath.hypot(p[0], p[1])))).toBeLessThan(0.06);
  });

  it('has fronds with a tip, not triangles, at LOD2', () => {
    const green = facesOn(meshOf(2), FROND, FROND_CELLS);
    const sum = (fs: readonly Face[]): number => fs.reduce((s, f) => s + f.area, 0);
    // A frond is broadest about its middle: 0.72 of its card lies in the upper half (cut at the tip, 0.30).
    expect(sum(green.filter((f) => f.along > 0.55)) / sum(green)).toBeGreaterThan(0.35);
  });
});
