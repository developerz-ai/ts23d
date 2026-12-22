// What the crate is known by from far away. Failure first: at LOD2 it was a box in a dark frame, without
// the brace on each side, the lettering or the seams between its boards, and its corner posts stood open
// at the top. Each side is looked at square on, in the colours that are drawn there.

import { describe, expect, it } from 'bun:test';
import type { Mesh, Vec2, Vec3 } from '@developerz.ai/ts23d';
import { crateMesh } from './props.ts';

const SIZE = [0.55, 0.75, 0.6] as const;
const [X, Y, Z] = SIZE;
const FRAME = 0.06;

/** A side: which axis runs along it, which way it looks, and half its length. */
const SIDES = [
  { name: '+X', along: 1, out: 0, sign: 1, half: Y / 2 },
  { name: '-X', along: 1, out: 0, sign: -1, half: Y / 2 },
  { name: '+Y', along: 0, out: 1, sign: 1, half: X / 2 },
  { name: '-Y', along: 0, out: 1, sign: -1, half: X / 2 },
] as const;
type Side = (typeof SIDES)[number];

/** The light (0..1) of the outermost face at a place on a side, or nothing where it is open. */
function light(m: Mesh, side: Side, [a, z]: Vec2): number | undefined {
  let [far, value] = [-Infinity, 0];
  for (let t = 0; t < m.indices.length; t += 3) {
    const v = [0, 1, 2].map((k) => (m.indices[t + k] ?? 0) * 3);
    if ((m.normals[(v[0] ?? 0) + side.out] ?? 0) * side.sign < 0.5) continue;
    const [p, q, r] = v.map(
      (i): Vec3 => [
        m.positions[i + side.along] ?? 0,
        m.positions[i + 2] ?? 0,
        side.sign * (m.positions[i + side.out] ?? 0),
      ],
    );
    if (!p || !q || !r) continue;
    const det = (q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1]);
    if (Math.abs(det) < 1e-12) continue;
    const u = ((a - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (z - p[1])) / det;
    const w = ((q[0] - p[0]) * (z - p[1]) - (a - p[0]) * (q[1] - p[1])) / det;
    if (u < 0 || w < 0 || u + w > 1) continue;
    const d = p[2] + (q[2] - p[2]) * u + (r[2] - p[2]) * w;
    if (d <= far) continue;
    far = d;
    const g = v.map((i) => m.colors[i + 1] ?? 0);
    value = (g[0] ?? 0) * (1 - u - w) + (g[1] ?? 0) * u + (g[2] ?? 0) * w;
  }
  return far === -Infinity ? undefined : value;
}

/** Mean light over places, all of which must be covered. */
function mean(m: Mesh, side: Side, at: readonly Vec2[]): number {
  let sum = 0;
  for (const p of at) {
    const l = light(m, side, p);
    if (l === undefined) throw new Error(`${side.name}: open at ${p.join(', ')}`);
    sum += l;
  }
  return sum / at.length;
}
const steps = (from: number, to: number, n = 9): number[] =>
  Array.from({ length: n }, (_, i) => from + ((to - from) * (i + 0.5)) / n);

/** Down the middle of a brace, and on the boards a hand's breadth over it. */
const brace = (half: number, over: number): Vec2[] =>
  steps(0.25, 0.65).map((t) => {
    const reach = half - FRAME;
    return [-reach + 2 * reach * t, FRAME + (Z - 2 * FRAME) * t + over];
  });

describe('the crate far away', () => {
  for (const lod of [0, 1, 2] as const) {
    const m = crateMesh(lod, SIZE);
    for (const side of SIDES)
      it(`LOD${lod} ${side.name}: a brace darker than the boards crosses the side`, () => {
        const boards = mean(m, side, brace(side.half, 0.09));
        expect(mean(m, side, brace(side.half, 0)) / boards).toBeLessThan(0.75);
      });
  }

  it('LOD2 keeps the lettering as a bar as dark as the letters are together', () => {
    const front = SIDES[3];
    const letters = steps(-X / 2 + FRAME + 0.03, -X / 2 + FRAME + 0.18, 41).flatMap((a) =>
      steps(Z - FRAME - 0.073, Z - FRAME - 0.032, 11).map((z): Vec2 => [a, z]),
    );
    const beside = steps(-X / 2 + FRAME + 0.03, -X / 2 + FRAME + 0.18).map(
      (a): Vec2 => [a, Z - FRAME - 0.015],
    );
    const ink = ([0, 2] as const).map((lod) => {
      const m = crateMesh(lod, SIZE);
      return mean(m, front, letters) / mean(m, front, beside);
    });
    expect(ink[0] ?? 1).toBeLessThan(0.85);
    expect(Math.abs((ink[1] ?? 1) - (ink[0] ?? 1))).toBeLessThan(0.1);
  });

  it('LOD2 is closed at the top: nothing stands over the lid with its back to the eye', () => {
    const m = crateMesh(2, SIZE);
    // Every upright face is met by the lid's plane or by the lid's own edge.
    const top = Math.max(...m.positions.filter((_, i) => i % 3 === 2));
    let flat = 0;
    for (let t = 0; t < m.indices.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => (m.indices[t + k] ?? 0) * 3);
      if (a === undefined || b === undefined || c === undefined) continue;
      const z = [a, b, c].map((v) => m.positions[v + 2] ?? 0);
      if (Math.min(...z) < top - 0.006 || (m.normals[a + 2] ?? 0) < 0.9) continue;
      const at = (v: number, k: number): number => m.positions[v + k] ?? 0;
      flat = Math.max(
        flat,
        Math.abs(
          (at(b, 0) - at(a, 0)) * (at(c, 1) - at(a, 1)) -
            (at(b, 1) - at(a, 1)) * (at(c, 0) - at(a, 0)),
        ),
      );
    }
    // Half the outline of the crate, as twice one triangle's area: the lid reaches its corners.
    expect(flat).toBeGreaterThan(0.95 * X * Y);
  });
});
