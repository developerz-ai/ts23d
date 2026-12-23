// The gantry's knee braces stand on a post member, and its mast-top wear reads the arms' real
// height. Failure first: LOD2's single knee foot sat between the far post's uprights, in the air,
// while a bounding-box check called it landed.

import { describe, expect, it } from 'bun:test';
import { backViews, boundsOf, compile, runQa } from '@developerz.ai/ts23d';
import { acrossStrips } from '../_lib/hull/stretch.ts';
import { signal_gantry, signal_gantry_4 } from './signal_gantry.ts';

describe('signal_gantry knees', () => {
  for (const asset of [signal_gantry, signal_gantry_4])
    for (const lod of [0, 1, 2] as const)
      it(`${asset.name} LOD${lod}: every knee foot touches a post member`, () => {
        const knees = runQa(compile(asset, { lod })).filter((f) => f.part?.startsWith('knee_'));
        expect(knees.map((f) => f.message)).toEqual([]);
      });
});

describe('signal_gantry arm wear', () => {
  /** Mean vertex colour of a part. */
  const mean = (lod: 0 | 1 | 2, name: string): [number, number, number] => {
    const m = compile(signal_gantry, { lod }).parts.find((p) => p.name === name)?.mesh;
    if (!m) throw new Error(`no part ${name} at LOD${lod}`);
    const out: [number, number, number] = [0, 0, 0];
    const n = m.colors.length / 3;
    for (let i = 0; i < n; i++)
      for (let k = 0; k < 3; k++) out[k as 0 | 1 | 2] += (m.colors[i * 3 + k] ?? 0) / n;
    return out;
  };
  it('reads the blade at its height up the mast: no ground mud or splash rust on the red paint', () => {
    // LOD2's blade is all signal red (linear G ≈ 0.02). Read pivot-local (z ≈ 0), the mud line
    // (0.6 m) and the ballast-splash rust (below 2.2 m) muddied it to G ≈ 0.13.
    expect(mean(2, 'arm_0_home_blade')[1]).toBeLessThan(0.08);
  });
});

describe('signal_gantry posts', () => {
  it('no triangle runs from one strip to another', () => {
    // Grime on the post feet went on before the paint was matched by colour: the feet stayed on
    // the plain strip and the angles above them were banded black and rust all the way up.
    for (const asset of [signal_gantry, signal_gantry_4])
      for (const lod of [0, 1, 2] as const)
        for (const p of compile(asset, { lod }).parts)
          if (p.mesh) expect([p.name, lod, acrossStrips(p.mesh)]).toEqual([p.name, lod, 0]);
  });

  // LOD2's lacing bars faced outward alone, so an engine left out those of the far faces: up to an
  // eighth of the picture, and two sides of every post bare.
  for (const asset of [signal_gantry, signal_gantry_4])
    for (const lod of [0, 1, 2] as const)
      it(`${asset.name} LOD${lod}: the lacing on a post's far side is seen through it`, () => {
        for (const { view, share } of backViews(compile(asset, { lod })))
          expect([view, share < 0.002]).toEqual([view, true]);
      });

  // LOD2's posts were four bare angles: nothing between them but one batten.
  for (const asset of [signal_gantry, signal_gantry_4])
    for (const lod of [0, 1, 2] as const)
      it(`${asset.name} LOD${lod}: both posts are laced on all four faces, all the way up`, () => {
        const { parts } = compile(asset, { lod });
        for (const name of ['post_l', 'post_r']) {
          const m = parts.find((p) => p.name === name)?.mesh;
          if (!m) throw new Error(`no ${name}`);
          const b = boundsOf(m);
          for (const [across, along] of [
            [0, 1],
            [1, 0],
          ] as const)
            for (const side of [-1, 1]) {
              const face = side < 0 ? -b.min[across] : b.max[across];
              /** Heights the lacing bars of this face span: far wider than a corner angle's leg. */
              const bars: (readonly [number, number])[] = [];
              for (let t = 0; t < m.indices.length; t += 3) {
                const v = [0, 1, 2].map((k) => {
                  const i = (m.indices[t + k] ?? 0) * 3;
                  return [0, 1, 2].map((q) => m.positions[i + q] ?? 0);
                });
                const range = (q: number): [number, number] => {
                  const of = v.map((p) => p[q] ?? 0);
                  return [Math.min(...of), Math.max(...of)];
                };
                const flat = v.every((p) => side * (p[across] ?? 0) > face - 0.1);
                const [lo, hi] = range(along);
                if (flat && hi - lo > 0.25) bars.push(range(2));
              }
              for (let z = 0.6; z < 8; z += 0.2) {
                const laced = bars.some(([lo, hi]) => lo <= z && z <= hi);
                expect([name, across, side, z, laced]).toEqual([name, across, side, z, true]);
              }
            }
        }
      });
});
