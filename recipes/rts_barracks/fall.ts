// Where a collapsed wall ends up: at its own foot. A course that is gone lies in a heap a stride inside
// the wall it stood in, and here and there one went outwards, over the plinth's edge into the yard.

import { dmath, type Mesh, type Rng, type Vec2 } from '@developerz.ai/ts23d';
import { BREACH_X } from './blow.ts';
import { type Bay, COLS, HALF_X, HALF_Y, PLINTH_OUT, WALL_T } from './plan.ts';

export interface Fall {
  /** Middles of the heaps on the hall's floor and of those on the ground outside. */
  readonly inside: readonly Vec2[];
  readonly outside: readonly Vec2[];
}

/** Courses still standing in column `c` of a bay. */
const standing = (b: Bay, c: number): number => {
  let top = 0;
  b.cells.forEach((row, r) => {
    if (row[c]) top = r + 1;
  });
  return top;
};

/**
 * Heaps for a ruin whose walls once had `courses`: one for every second column that lost most of its
 * height, more where the blow (blow.ts) was, never in the gate's way.
 */
export function fallOf(list: readonly Bay[], courses: number, rng: Rng): Fall {
  const inside: Vec2[] = [];
  const outside: Vec2[] = [];
  let skip = 0;
  for (const b of list)
    for (let c = 0; c < COLS; c++) {
      if (b.door || standing(b, c) > courses * 0.4 || skip++ % 3 !== 0) continue;
      const t = ((c + 0.5) / COLS) * b.len;
      const [x, y] = [b.origin[0] + b.dir[0] * t, b.origin[1] + b.dir[1] * t];
      const from = WALL_T / 2;
      const inward = from + rng.range(0.5, 1.5);
      const at = (d: number, k = 0): Vec2 => [
        x - b.out[0] * d + b.dir[0] * k,
        y - b.out[1] * d + b.dir[1] * k,
      ];
      // The roof came down where the blow took its wall: a deep bank there, a thin line of stones where the
      // walls only followed.
      const near = dmath.hypot(x - BREACH_X, y + HALF_Y) < 4.2;
      if (near || rng.next() < 0.72) inside.push(at(inward));
      if (near) inside.push(at(from + 1.45, 0.9), at(from + rng.range(0.6, 1.2), -0.8));
      // Outwards over the long sides only: the tower stubs fill the back corners, the steps the front.
      if (Math.abs(b.out[1]) > 0.5 && x > -HALF_X + 2.5 && outside.length < 4) {
        const over = from + PLINTH_OUT + rng.range(0.15, 0.3);
        outside.push([x + b.out[0] * over, y + b.out[1] * over]);
      }
    }
  return { inside, outside };
}

/** Is (x, y) over the hall's plinth? */
export const onPlinth = (x: number, y: number, margin = 0): boolean =>
  Math.abs(x) < HALF_X + PLINTH_OUT - margin && Math.abs(y) < HALF_Y + PLINTH_OUT - margin;

/** Height of the uppermost face of `m` over the spot (x, y), or null beside it. */
export function topAt(m: Mesh, x: number, y: number): number | null {
  let best: number | null = null;
  const p = m.positions;
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => (m.indices[t + k] ?? 0) * 3) as [number, number, number];
    const [ax, ay] = [p[a] ?? 0, p[a + 1] ?? 0];
    const [ux, uy] = [(p[b] ?? 0) - ax, (p[b + 1] ?? 0) - ay];
    const [vx, vy] = [(p[c] ?? 0) - ax, (p[c + 1] ?? 0) - ay];
    const area = ux * vy - uy * vx;
    if (Math.abs(area) < 1e-9) continue;
    const s = ((x - ax) * vy - (y - ay) * vx) / area;
    const r = (ux * (y - ay) - uy * (x - ax)) / area;
    if (s < 0 || r < 0 || s + r > 1) continue;
    const az = p[a + 2] ?? 0;
    const z = az + s * ((p[b + 2] ?? 0) - az) + r * ((p[c + 2] ?? 0) - az);
    if (best === null || z > best) best = z;
  }
  return best;
}
