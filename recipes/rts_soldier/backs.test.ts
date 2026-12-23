// The Warden far away, as an engine draws him. Failure first: one looked through his helmet's neck guard
// (33 cm²), through the thigh plates from across the other leg (44), into a boot and up both sleeves.

import { describe, expect, it } from 'bun:test';
import {
  backViews,
  cross,
  dmath,
  dot,
  type Lod,
  type Mesh,
  sub,
  triangleCount,
  type Vec3,
} from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { backsSeen } from '../_lib/backs.ts';
import { rts_soldier } from './rts_soldier.ts';

/** Part by part: the most back it may show, cm², from the worst side. */
const PARTS: readonly [Lod, string, number][] = [
  [2, 'helmet', 0.5],
  [2, 'tasset_l', 0.5],
  [2, 'tasset_r', 0.5],
  [2, 'boot_r', 5],
  [2, 'arm_l_fore', 3],
  [2, 'rifle', 1],
];

describe('no hole where an engine draws one side of a face', () => {
  for (const [lod, part, most] of PARTS)
    it(`LOD${lod}: ${part}`, () => {
      const asset = compiled(rts_soldier, lod);
      // A part that is not there shows no back either.
      const mesh = asset.parts.find((p) => p.name === part)?.mesh;
      expect(mesh ? triangleCount(mesh) : 0).toBeGreaterThan(0);
      for (const v of backViews(asset)) expect([v.view, v.share < 0.005]).toEqual([v.view, true]);
      expect((backsSeen(asset, 0.004).get(part) ?? 0) * 1e4).toBeLessThan(most);
    }, 120_000);
});

/** Pairs of faces that look opposite ways and share a stretch of one plane, however each is split. (A
 *  back is laid a tenth of a millimetre under its front: that is apart.) */
function onBack(m: Mesh): number {
  const p = (i: number): Vec3 => {
    const v = (m.indices[i] ?? 0) * 3;
    return [m.positions[v] ?? 0, m.positions[v + 1] ?? 0, m.positions[v + 2] ?? 0];
  };
  const faces = Array.from({ length: triangleCount(m) }, (_, t) => {
    const at = [p(t * 3), p(t * 3 + 1), p(t * 3 + 2)] as const;
    const n = cross(sub(at[1], at[0]), sub(at[2], at[0]));
    const l = dmath.norm(n) || 1;
    return { at, n: [n[0] / l, n[1] / l, n[2] / l] as Vec3 };
  });
  /** Does a point in the plane of `f` lie well inside it? */
  const holds = (f: (typeof faces)[number], q: Vec3): boolean =>
    f.at.every((a, k) => {
      const edge = sub(f.at[(k + 1) % 3] ?? a, a);
      return dot(cross(edge, sub(q, a)), f.n) > 1e-3 * dmath.norm(edge);
    });
  let pairs = 0;
  for (const [i, f] of faces.entries())
    for (const g of faces.slice(i + 1)) {
      if (dot(f.n, g.n) > -0.999 || g.at.some((q) => Math.abs(dot(sub(q, f.at[0]), f.n)) > 5e-5))
        continue;
      // Points all over the one, looked for in the other.
      let shared = false;
      for (let a = 1; a < 12; a++)
        for (let b = 1; a + b < 12; b++) {
          const on = (k: 0 | 1 | 2): number =>
            g.at[0][k] + ((g.at[1][k] - g.at[0][k]) * a + (g.at[2][k] - g.at[0][k]) * b) / 12;
          shared ||= holds(f, [on(0), on(1), on(2)]);
        }
      if (shared) pairs++;
    }
  return pairs;
}

it('lays no face on the back of another: where both sides are drawn, the thigh plates were striped', () => {
  const asset = compiled(rts_soldier, 2);
  for (const name of ['tasset_l', 'tasset_r']) {
    const mesh = asset.parts.find((p) => p.name === name)?.mesh;
    if (!mesh) throw new Error(`no ${name}`);
    expect(triangleCount(mesh)).toBeGreaterThan(0);
    expect(onBack(mesh)).toBe(0);
  }
});

it('sees a back laid on its front, split along the same diagonal or along the other', () => {
  const quad = (indices: readonly number[]): Mesh => ({
    positions: new Float32Array([0, 0, 0, 0, 0.1, 0, 0, 0.1, 0.2, 0, 0, 0.2]),
    normals: new Float32Array(12).fill(1),
    uvs: new Float32Array(8),
    colors: new Float32Array(12).fill(1),
    indices: new Uint32Array(indices),
  });
  expect(onBack(quad([0, 1, 2, 0, 2, 3]))).toBe(0);
  expect(onBack(quad([0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2]))).toBe(2);
  expect(onBack(quad([0, 1, 2, 0, 2, 3, 0, 3, 1, 1, 3, 2]))).toBe(4);
});
