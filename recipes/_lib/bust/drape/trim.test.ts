import { describe, expect, it } from 'bun:test';
import { dmath, type Mesh } from '@developerz.ai/ts23d';
import { cross, dot, sub, type V } from '../kit.ts';
import type { OnCloth } from './cloth.ts';
import { buckle, chain, leaf, tooth } from './fittings.ts';
import { band, boss, cord, stitches, studs } from './trim.ts';

/** Cloth on a drum: the chart's t runs down it. */
const on: OnCloth = (a, t) => ({
  p: [0.1 * dmath.cos(a), 0.1 * dmath.sin(a), 0.2 * (1 - t)],
  n: [dmath.cos(a), dmath.sin(a), 0],
});
const path = (u: number): readonly [number, number] => [u, 0.4 + 0.1 * dmath.sin(3 * u)];
const round = (u: number): readonly [number, number] => [u * 2 * Math.PI, 0.4];
const grey = (): V => [0.5, 0.5, 0.5];

/** Share of `m`'s faces that look the way their corners' normals do. */
function agrees(m: Mesh): number {
  const at = (a: Float32Array, i: number): V => [
    a[i * 3] ?? 0,
    a[i * 3 + 1] ?? 0,
    a[i * 3 + 2] ?? 0,
  ];
  let [good, all] = [0, 0];
  for (let t = 0; t < m.indices.length; t += 3) {
    const v = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
    const [a, b, c] = v.map((i) => at(m.positions, i));
    if (!a || !b || !c) continue;
    const n = cross(sub(b, a), sub(c, a));
    if (dot(n, n) < 1e-20) continue;
    all++;
    if (v.reduce((s, i) => s + dot(n, at(m.normals, i)), 0) > 0) good++;
  }
  return good / all;
}

describe('trims and fittings', () => {
  const pieces: Record<string, Mesh> = {
    band: band({ on, path, n: 24, width: 0.005, thick: 0.002, color: grey }),
    'closed band': band({
      on,
      path: round,
      closed: true,
      n: 48,
      width: 0.005,
      thick: 0.002,
      color: grey,
    }),
    cord: cord(
      [0, 0.2, 0.4, 0.6].map((u) => on(...path(u)).p),
      0.002,
      6,
      grey,
      { twist: 0.01 },
    ),
    'closed cord': cord(
      Array.from({ length: 24 }, (_, i) => on(...round(i / 24)).p),
      0.002,
      6,
      grey,
      {
        closed: true,
      },
    ),
    stitches: stitches({
      on,
      path,
      n: 24,
      long: 0.004,
      gap: 0.003,
      width: 0.001,
      color: grey(),
      lean: 0.6,
    }),
    boss: boss(
      on,
      [0.3, 0.4],
      [
        [0.01, -0.002],
        [0.01, 0.002],
        [0.006, 0.004],
        [0, 0.005],
      ],
      12,
      grey,
    ),
    studs: studs({ on, path, n: 24, r: 0.002, step: 0.01, sides: 6, color: grey() }),
    chain: chain({ on, path, n: 24, long: 0.01, wire: 0.001, around: 8, sides: 5, color: grey }),
    buckle: buckle(on, [0.3, 0.4], {
      turn: 0.3,
      long: 0.03,
      wide: 0.02,
      bar: 0.002,
      sides: 6,
      color: grey(),
    }),
    leaf: leaf(on, [0.3, 0.4], {
      turn: 0.3,
      long: 0.03,
      wide: 0.012,
      high: 0.003,
      steps: 8,
      color: grey(),
    }),
    tooth: tooth(on, [0.3, 0.4], { long: 0.02, r: 0.003, lean: 0.1, sides: 8, color: grey() }),
  };
  for (const [name, m] of Object.entries(pieces))
    it(`${name}: every face looks outward (a renderer that culls back faces shows its inside)`, () => {
      expect(agrees(m)).toBeGreaterThan(0.97);
    });
});
