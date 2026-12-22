// The salt flat is one unbroken skin facing the sky. Failure first: the ragged border pushed the outer
// row of the sheet past the next one, so the edge of the plate lay folded over, face down.

import { describe, expect, it } from 'bun:test';
import { compile, defineAsset, type Mesh, tiled } from '@developerz.ai/ts23d';
import { drift } from './drifts.ts';
import { ragged } from './flat.ts';

/** Share of the mesh's triangles, seen from above, that face the ground. */
function faceDown(m: Mesh): number {
  let down = 0;
  const p = (i: number, k: number): number => m.positions[(m.indices[i] ?? 0) * 3 + k] ?? 0;
  for (let t = 0; t < m.indices.length; t += 3) {
    const [ux, uy] = [p(t + 1, 0) - p(t, 0), p(t + 1, 1) - p(t, 1)];
    const [vx, vy] = [p(t + 2, 0) - p(t, 0), p(t + 2, 1) - p(t, 1)];
    if (ux * vy - uy * vx < -1e-9) down++;
  }
  return down / (m.indices.length / 3);
}

const RECT = [0, 0, 6, 6] as const;
/** Rows of 0.5 m, narrower than the 0.75 m the border breaks inward. */
const crust = (): Mesh =>
  tiled({
    origin: [0, 0, 0],
    u: [6, 0, 0],
    v: [0, 6, 0],
    color: [1, 1, 1],
    strip: 'concrete',
    segments: 12,
    vMetres: 0.5,
  });

describe('salt flat', () => {
  it('sees a border pushed past the next row', () => {
    const m = crust();
    const positions = m.positions.map((v, i) => (i % 3 === 1 && v < 1e-6 ? 0.75 : v));
    expect(faceDown({ ...m, positions })).toBeGreaterThan(0.05);
  });
  it('a border broken 0.75 m deep folds nothing over', () => {
    expect(faceDown(ragged(crust(), RECT, 0.75, () => 1))).toBe(0);
    expect(faceDown(ragged(crust(), RECT, 0.75, (p) => (p[0] % 1 < 0.5 ? 1 : 0)))).toBe(0);
  });
  it('drifts lie face up', () => {
    let m: Mesh | undefined;
    const bank = defineAsset({
      name: 'bank',
      budget: { triangles: [100, 50, 10] },
      kind: 'prop',
      build(ctx) {
        m = drift(ctx, 'bank', [0, 0], [6, 0], 0.7);
        ctx.part('bank', m);
      },
    });
    compile(bank, { lod: 0 });
    expect(m && faceDown(m)).toBe(0);
  });
});
