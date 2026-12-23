// The holes of an open shell: the edges only one face runs along, joined to loops, and what volume
// closing them adds. For shell-sense.ts, which tells inside from outside by that volume.

import { dmath, type Vec3 } from '../core/index.ts';
import type { Shell } from './connections-shells.ts';
import { weld } from './connections-shells.ts';

/** Corners of a rim beyond which it is not zipped up: the work grows with their square. */
const ZIPPED = 2048;

/** Six times the volume that closing the holes adds, and by how much that may be off. */
export interface Closing {
  readonly six: number;
  readonly doubt: number;
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: Vec3): number => dmath.hypot(a[0], a[1], a[2]);

/** The rims in the order one walks round them, corners from the shell's first one. */
function loopsOf(s: Shell): Vec3[][] {
  const ids = weld(s.mesh);
  const n = ids.length;
  const once = new Set<number>();
  for (let t = 0; t < n; t += 3)
    for (let v = 0; v < 3; v++) {
      const a = ids[t + v] ?? 0;
      const b = ids[t + ((v + 1) % 3)] ?? 0;
      if (a !== b && !once.delete(b * n + a)) once.add(a * n + b);
    }
  const next = new Map<number, number[]>();
  for (const e of once) {
    const from = Math.floor(e / n);
    const list = next.get(from);
    if (list) list.push(e % n);
    else next.set(from, [e % n]);
  }
  const P = s.mesh.positions;
  const [ox = 0, oy = 0, oz = 0] = P;
  const at = (v: number): Vec3 => [
    (P[v * 3] ?? 0) - ox,
    (P[v * 3 + 1] ?? 0) - oy,
    (P[v * 3 + 2] ?? 0) - oz,
  ];
  const loops: Vec3[][] = [];
  for (const start of next.keys()) {
    const loop: Vec3[] = [];
    for (let v = next.get(start)?.pop(), from = start; v !== undefined; ) {
      loop.push(at(from));
      from = v;
      v = next.get(from)?.pop();
    }
    if (loop.length > 2) loops.push(loop);
  }
  return loops;
}

/**
 * Every hole closed as one zips it up: always the corner cut off whose neighbours stand nearest. A
 * slit along a bent pipe closes across, from edge to edge, where a fan from its middle would span
 * the whole bend. Each triangle may stand off the true skin by as much as it is wide, its shortest
 * side. Undefined when a rim has too many corners.
 */
export function zipped(s: Shell): Closing | undefined {
  let six = 0;
  let doubt = 0;
  for (const loop of loopsOf(s)) {
    if (loop.length > ZIPPED) return undefined;
    const left = [...loop];
    while (left.length > 2) {
      let best = 0;
      let short = Infinity;
      for (let i = 0; i < left.length; i++) {
        const [a, c] = [left.at(i - 1), left[(i + 1) % left.length]];
        const d = a && c ? len(sub(c, a)) : Infinity;
        if (d < short) {
          short = d;
          best = i;
        }
      }
      const [a, b, c] = [left.at(best - 1), left[best], left[(best + 1) % left.length]];
      if (!a || !b || !c) break;
      const [u, v] = [sub(b, a), sub(c, a)];
      const normal: Vec3 = [
        u[1] * v[2] - u[2] * v[1],
        u[2] * v[0] - u[0] * v[2],
        u[0] * v[1] - u[1] * v[0],
      ];
      // The cap runs its edges the other way than the rim does.
      six -= a[0] * normal[0] + a[1] * normal[1] + a[2] * normal[2];
      doubt += len(normal) * Math.min(len(u), len(v), len(sub(c, b)));
      left.splice(best, 1);
    }
  }
  return { six, doubt };
}
