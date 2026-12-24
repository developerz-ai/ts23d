// The last thing that hit it. Failure first (D1432): each asteroid had a fresh crater in its colours, but it lay
// wherever chance put it: on one it passed for sunlit rock, on two it was out of sight.
import { describe, expect, it } from 'bun:test';
import { dmath, type Mesh, type Vec3 } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { asteroid, asteroid_b, asteroid_c, LENS } from './asteroid.ts';

/** Of the rock that faces the lens, the share that is paler than `light`: ground no dust has lain on. */
function pale(m: Mesh, light: number): number {
  let [some, all] = [0, 0];
  const at = (a: Float32Array, v: number): Vec3 => [
    a[v * 3] ?? 0,
    a[v * 3 + 1] ?? 0,
    a[v * 3 + 2] ?? 0,
  ];
  for (let t = 0; t < m.indices.length; t += 3) {
    const v = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
    const [a, b, c] = v.map((i) => at(m.positions, i)) as [Vec3, Vec3, Vec3];
    const [u, w] = [
      [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      [c[0] - a[0], c[1] - a[1], c[2] - a[2]],
    ] as [Vec3, Vec3];
    const n: Vec3 = [
      u[1] * w[2] - u[2] * w[1],
      u[2] * w[0] - u[0] * w[2],
      u[0] * w[1] - u[1] * w[0],
    ];
    const seen = (n[0] * LENS[0] + n[1] * LENS[1] + n[2] * LENS[2]) / 2;
    if (seen < 0.35 * (dmath.norm(n) / 2)) continue;
    all += seen;
    const g = v.reduce((s, i) => s + at(m.colors, i)[1] / 3, 0);
    if (g > light) some += seen;
  }
  return some / all;
}

describe.each([
  ['asteroid', asteroid],
  ['asteroid_b', asteroid_b],
  ['asteroid_c', asteroid_c],
] as const)('%s', (_, asset) => {
  it.each([
    [0, 0.4],
    [1, 0.4],
    [2, 0.3],
  ] as const)('shows its youngest crater to the lens, pale, at LOD%i', (lod, light) => {
    const rock = compiled(asset, lod).parts.find((p) => p.name === 'rock')?.mesh;
    if (!rock) throw new Error('no rock');
    expect(pale(rock, light)).toBeWithin(0.04, 0.25);
  });
});
