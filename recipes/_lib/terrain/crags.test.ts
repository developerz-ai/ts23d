// Bare rock on a terrain tile. Failure first: the ground material lies in plan, so a steep face is
// painted with half the texels up its slope, and cliffs came out blurred.

import { describe, expect, it } from 'bun:test';
import { createRng, heightfield, type Mesh, stripRect, type Vec3 } from '@developerz.ai/ts23d';
import { cragged, TERRAIN_CRAG } from './crags.ts';
import { groundUV } from './ground.ts';
import { ribbonUV } from './ribbon-uv.ts';
import { trueBand } from './strip-inset.ts';
import { squeeze, texelsPerMetre } from './texels.ts';

const ROCK: Vec3 = [0.3, 0.27, 0.24];
/** A slope of `rise` over run, 400 m square, in 8 m cells. */
const slope = (rise: number, color: Vec3): Mesh =>
  groundUV(
    heightfield({
      rect: [-200, -200, 200, 200],
      cells: [50, 50],
      height: (_x, y) => rise * y,
      color: () => color,
    }),
    [50, 50],
    [-200, -200, 200, 200],
  );
/** Share of the triangles on the crag strip. */
function onCrag(m: Mesh): number {
  const r = stripRect(TERRAIN_CRAG);
  let n = 0;
  for (let t = 0; t < m.indices.length; t += 3) {
    const v = m.uvs[(m.indices[t] ?? 0) * 2 + 1] ?? 0;
    if (v >= r.v0 && v <= r.v1) n++;
  }
  return n / (m.indices.length / 3);
}

describe('cragged', () => {
  const cliff = slope(2.5, ROCK);
  it('laid in plan, a 68° cliff keeps under half the texels of level ground', () => {
    expect(texelsPerMetre(cliff)).toBeLessThan(0.5 * texelsPerMetre(slope(0, ROCK)));
  });
  it('gives the cliff its grain back, and more', () => {
    const m = cragged(cliff, createRng(1));
    expect(onCrag(m)).toBe(1);
    expect(texelsPerMetre(m)).toBeGreaterThan(3 * texelsPerMetre(cliff));
  });
  it('lies at one scale both ways: left out along U, the map scale combed every wall with lines', () => {
    expect(squeeze(ribbonUV(cliff, TERRAIN_CRAG, trueBand(64), createRng(1)))).toBeGreaterThan(20);
    expect(squeeze(cragged(cliff, createRng(1)))).toBeLessThan(4);
  });
  it('leaves level rock, snow and plants on the ground material', () => {
    for (const m of [
      slope(0.3, ROCK),
      slope(2.5, [0.86, 0.88, 0.9]),
      slope(2.5, [0.08, 0.14, 0.06]),
    ])
      expect(onCrag(cragged(m, createRng(1)))).toBe(0);
  });
});
