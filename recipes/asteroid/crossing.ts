// Where a line meets the rock as it is drawn: what crystals and loose boulders are seated by.

import type { Mesh, Vec3 } from '@developerz.ai/ts23d';
import { along, cross, dot, norm, type V } from './vec.ts';

/** Where a line leaves a mesh: how far along it, and the way out of the face there. */
export interface Exit {
  readonly d: number;
  readonly n: V;
}
/**
 * The nearest place where the line `from` + t·`dir` (both ways, |t| ≤ `reach`) comes out of a mesh.
 * Where it goes in, under a ledge, is no ground to stand on.
 */
export type Crossing = (from: Vec3, dir: Vec3, reach: number) => Exit | undefined;

/** Side of the boxes the triangles are sorted into, m. */
const BOX = 0.75;

/** The crossings of one mesh, whose triangles are looked up by where they are: a rock has twelve thousand
 * and some three hundred lines to answer. */
export function crossings(m: Mesh): Crossing {
  const P = m.positions;
  const corner = (t: number, k: number): V => {
    const v = (m.indices[t + k] ?? 0) * 3;
    return [P[v] ?? 0, P[v + 1] ?? 0, P[v + 2] ?? 0];
  };
  const boxes = new Map<string, number[]>();
  /** Every box that the bounds of `points` touch. */
  const touched = (points: readonly Vec3[], visit: (key: string) => void): void => {
    const span = ([0, 1, 2] as const).map((c) => {
      const all = points.map((p) => p[c]);
      return [
        Math.floor(Math.min(...all) / BOX - 1e-6),
        Math.floor(Math.max(...all) / BOX + 1e-6),
      ] as const;
    });
    const [x, y, z] = [span[0] ?? [0, 0], span[1] ?? [0, 0], span[2] ?? [0, 0]];
    for (let i = x[0]; i <= x[1]; i++)
      for (let j = y[0]; j <= y[1]; j++) for (let k = z[0]; k <= z[1]; k++) visit(`${i},${j},${k}`);
  };
  for (let t = 0; t < m.indices.length; t += 3)
    touched([corner(t, 0), corner(t, 1), corner(t, 2)], (key) => {
      const box = boxes.get(key);
      if (box) box.push(t);
      else boxes.set(key, [t]);
    });
  return (from, dir, reach) => {
    const seen = new Set<number>();
    const steps = Math.max(1, Math.ceil((2 * reach) / BOX));
    for (let s = 0; s < steps; s++) {
      const at = (k: number): V => along(from, dir, reach * ((2 * k) / steps - 1));
      touched([at(s), at(s + 1)], (key) => {
        for (const t of boxes.get(key) ?? []) seen.add(t);
      });
    }
    let best: Exit | undefined;
    for (const t of seen) {
      const exit = through(corner(t, 0), corner(t, 1), corner(t, 2), from, dir);
      if (exit && Math.abs(exit.d) <= reach && Math.abs(exit.d) < Math.abs(best?.d ?? Infinity))
        best = exit;
    }
    return best;
  };
}

/** Where the line `from` + t·`dir` goes out through a triangle (Möller–Trumbore), if it does. */
function through(a: V, b: V, c: V, from: Vec3, dir: Vec3): Exit | undefined {
  const [e1, e2] = [along(b, a, -1), along(c, a, -1)];
  const h = cross(dir, e2);
  const det = dot(e1, h);
  // Its sign is that of the way in: only faces that look along the line.
  if (det > -1e-9) return undefined;
  const s = along(from, a, -1);
  const u = dot(s, h) / det;
  if (u < 0 || u > 1) return undefined;
  const q = cross(s, e1);
  const v = dot(dir, q) / det;
  return v < 0 || u + v > 1 ? undefined : { d: dot(e2, q) / det, n: norm(cross(e1, e2)) };
}
