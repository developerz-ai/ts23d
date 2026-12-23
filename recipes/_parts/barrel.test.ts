// The cask's staves are one painting, enlarged both ways alike. Failure first: far, ten staves were
// drawn at the width of sixteen, which pulled the grain half as wide again as it was long.

import { expect, it } from 'bun:test';
import { compile, defineAsset, type Mesh, materialOf, stripRect } from '@developerz.ai/ts23d';
import { cornersOf } from '../_lib/hull/bands.ts';
import { LONG_BOARDS } from '../_lib/wood/long-boards.ts';
import { barrel } from './index.ts';

/** Metres of cask to a metre of strip, up the staves and across them at the bilge. */
function scales(m: Mesh, height: number): { up: number; across: number } {
  const r = stripRect(LONG_BOARDS);
  const deep = materialOf(LONG_BOARDS).recipe.scaleMetres;
  const [up, across]: [number[], number[]] = [[], []];
  for (let t = 0; t < m.indices.length; t += 3) {
    const q = cornersOf(m, t);
    if (q.some(({ uv }) => uv[1] < r.v0 || uv[1] > r.v1)) continue;
    for (const [i, j] of [
      [0, 1],
      [1, 2],
      [2, 0],
    ] as const) {
      const [a, b] = [q[i], q[j]];
      const [dx, dy, dz] = [b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]];
      const long = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const u = (Math.abs(b.uv[0] - a.uv[0]) / (r.u1 - r.u0)) * r.metres;
      const v = (Math.abs(b.uv[1] - a.uv[1]) / (r.v1 - r.v0)) * deep;
      if (v < 1e-6 && u > 1e-6) up.push(long / u);
      if (Math.abs(dz) < 1e-6 && Math.abs(a.p[2] - height / 2) < 1e-6 && v > 1e-6)
        across.push(long / v);
    }
  }
  const mean = (of: readonly number[]): number => of.reduce((s, x) => s + x, 0) / of.length;
  return { up: mean(up), across: mean(across) };
}

for (const lod of [0, 1, 2] as const)
  it(`a cask's grain is as long as it is wide at LOD${lod}`, () => {
    const height = 0.95;
    const m = compile(
      defineAsset({
        name: 'cask',
        kind: 'prop',
        budget: { triangles: [3000, 3000, 3000] },
        build: (ctx) =>
          ctx.part('cask', barrel.mesh({ style: 'wood', height, diameter: 0.58 }, ctx.lod)),
      }),
      { lod },
    ).parts[0]?.mesh;
    if (!m) throw new Error('no cask');
    const { up, across } = scales(m, height);
    expect(across / up).toBeWithin(0.9, 1.1);
  });
