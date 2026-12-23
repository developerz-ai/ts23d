// What the crate is known by from far away. Failure first: at LOD2 it was a box in a dark frame, without
// the brace on each side, the lettering or the seams between its boards, and its corner posts stood open
// at the top. Each side is looked at square on, in the colours that are drawn there.

import { describe, expect, it } from 'bun:test';
import type { Mesh, Vec2, Vec3 } from '@developerz.ai/ts23d';
import { braces, PROUD } from './crate-far.ts';
import { boardOf, crateMesh } from './props.ts';
import { splashed } from './splash.ts';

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

/** Which way a triangle looks along an axis, by the order of its corners `v`, as an engine culls it: its
 * normals may say otherwise. */
function looks(m: Mesh, v: readonly number[], axis: number): number {
  const [j, k] = [(axis + 1) % 3, (axis + 2) % 3];
  const edge = (to: number, c: number): number =>
    (m.positions[(v[to] ?? 0) + c] ?? 0) - (m.positions[(v[0] ?? 0) + c] ?? 0);
  return edge(1, j) * edge(2, k) - edge(1, k) * edge(2, j);
}

/** The light (0..1) of the outermost face at a place on a side, or nothing where it is open. */
function light(m: Mesh, side: Side, [a, z]: Vec2): number | undefined {
  let [far, value] = [-Infinity, 0];
  for (let t = 0; t < m.indices.length; t += 3) {
    const v = [0, 1, 2].map((k) => (m.indices[t + k] ?? 0) * 3);
    if (looks(m, v, side.out) * side.sign <= 0) continue;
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

  it('LOD2 keeps the two joints between the boards of each side, darker than the boards', () => {
    const m = crateMesh(2, SIZE);
    const seam = 0.01;
    const board = (Z - 2 * FRAME - 2 * seam) / 3;
    for (const side of SIDES)
      for (const joint of [1, 2]) {
        const z = FRAME + joint * board + (joint - 0.5) * seam;
        // On the half of the side where the brace does not cross this joint.
        const reach = (joint === 1 ? 1 : -1) * (side.half - FRAME);
        const row = (dz: number): Vec2[] => steps(0.2 * reach, 0.9 * reach).map((a) => [a, z + dz]);
        const boards = (mean(m, side, row(-seam)) + mean(m, side, row(seam))) / 2;
        expect(mean(m, side, row(0)) / boards).toBeLessThan(0.75);
      }
  });

  // It was gone at LOD1 and back at LOD2.
  it('LOD1 and LOD2 keep the lettering as a bar as dark as the letters are together', () => {
    const front = SIDES[3];
    const letters = steps(-X / 2 + FRAME + 0.03, -X / 2 + FRAME + 0.18, 41).flatMap((a) =>
      steps(Z - FRAME - 0.073, Z - FRAME - 0.032, 11).map((z): Vec2 => [a, z]),
    );
    const beside = steps(-X / 2 + FRAME + 0.03, -X / 2 + FRAME + 0.18).map(
      (a): Vec2 => [a, Z - FRAME - 0.015],
    );
    const ink = ([0, 1, 2] as const).map((lod) => {
      const m = crateMesh(lod, SIZE);
      return mean(m, front, letters) / mean(m, front, beside);
    });
    expect(ink[0] ?? 1).toBeLessThan(0.85);
    for (const far of [1, 2]) expect(Math.abs((ink[far] ?? 1) - (ink[0] ?? 1))).toBeLessThan(0.1);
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

// Up close, a sheet of mud stood in front of the battens and hid the braces' feet, whose square ends came
// through the corner posts.
describe('the crate up close', () => {
  it('no brace leaves the frame it is sawn into', () => {
    for (const far of [false, true])
      braces(SIZE, far).forEach((m, i) => {
        // Two for each of the two directions: across Y sides, then across X sides.
        const along = i % 2 === 0 ? 0 : 1;
        const reach = SIZE[along] / 2 - FRAME;
        for (let v = 0; v < m.positions.length; v += 3) {
          expect(Math.abs(m.positions[v + along] ?? 0)).toBeLessThan(reach + 1e-6);
          expect(m.positions[v + 2] ?? 0).toBeGreaterThan(FRAME - 1e-6);
          expect(m.positions[v + 2] ?? 0).toBeLessThan(Z - FRAME + 1e-6);
        }
      });
  });

  it('mud lies on the boards and on the posts, never in front of a brace', () => {
    for (const lod of [0, 1] as const) {
      const clean = crateMesh(lod, SIZE);
      const m = splashed(clean, SIZE, boardOf(SIZE), lod);
      let [boards, posts] = [0, 0];
      for (let v = clean.positions.length; v < m.positions.length; v += 3) {
        const out = [0, 1].map((k) => Math.abs(m.positions[v + k] ?? 0) - (SIZE[k] ?? 0) / 2);
        // The side it lies on: the one it is nearest to the outside of.
        const side = SIDES.find((s) => Math.abs((m.normals[v + s.out] ?? 0) - s.sign) < 1e-3);
        if (!side) throw new Error('a splash that looks along no side');
        const off = out[side.out] ?? 0;
        if (Math.abs(m.positions[v + side.along] ?? 0) < side.half - FRAME - 1e-3) {
          boards++;
          expect(off).toBeLessThan(-PROUD + 0.001);
        } else if (off > -PROUD / 2) posts++;
        expect(off).toBeLessThan(0.001);
      }
      expect([boards > 0, posts > 0]).toEqual([true, true]);
    }
  });
});
