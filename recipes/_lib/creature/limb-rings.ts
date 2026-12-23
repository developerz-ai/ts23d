// A ring round a limb at one place of its axis, cast on the limb's own field: far LODs are sleeves of a few
// rings, and one that touches the near sculpt where the eye reads the limb by (wrist, hock, the thin of the
// shaft) keeps its outline for eight corners. Corner 0 looks ahead (+X), 2 out (+Y), 4 back.

import type { Vec3 } from '@developerz.ai/ts23d';
import { v3 } from './curve.ts';

type Field = (p: Vec3) => number;

/** How far from `from` along `dir` the field turns positive, at most `max`. */
function reach(f: (p: Vec3) => number, from: Vec3, dir: Vec3, max: number): number {
  let t = 0;
  for (let i = 0; i < 48 && t < max; i++) {
    const d = f(v3.add(from, v3.mul(dir, t)));
    if (d > -2e-4) return t;
    t += Math.max(-d * 0.6, 3e-4);
  }
  return Math.min(t, max);
}

/** Ahead, then round over the outer (+Y) side by eighths of a turn: ahead, outward. */
const D = Math.SQRT1_2;
export const ROUND: readonly (readonly [number, number])[] = [
  [1, 0],
  [D, D],
  [0, 1],
  [-D, D],
  [-1, 0],
  [-D, -D],
  [0, -1],
  [D, -D],
];

export interface LimbRing {
  readonly at: Vec3;
  /** The limb's surface at each eighth of a turn (`ROUND`). */
  readonly points: readonly Vec3[];
}

/** The ring at sample `s` of the axis `path` (a limb near a plane of constant y): square to the axis over
 *  `stretch` samples either way, so at a joint it halves the bend. No corner further out than `max`;
 *  `grown` is laid on top, metres: the hair on the skin that `field` is. */
export function castRing(
  field: Field,
  path: readonly Vec3[],
  s: number,
  o: { readonly stretch: number; readonly max: number; readonly grown: number },
): LimbRing {
  const point = (u: number): Vec3 => {
    const k = Math.max(0, Math.min(path.length - 2, Math.floor(u)));
    const [a, b] = [path[k] ?? [0, 0, 0], path[k + 1] ?? [0, 0, 0]] as [Vec3, Vec3];
    return v3.lerp(a, b, Math.min(1, Math.max(0, u - k)));
  };
  const at = point(s);
  const down = v3.norm(v3.sub(point(s + o.stretch), point(s - o.stretch)));
  const ahead = v3.norm(v3.cross(down, [0, 1, 0]));
  const out = v3.norm(v3.cross(ahead, down));
  const [x, y] = [ahead[0] < 0 ? -1 : 1, out[1] < 0 ? -1 : 1];
  return {
    at,
    points: ROUND.map(([u, v]) => {
      const dir = v3.add(v3.mul(ahead, u * x), v3.mul(out, v * y));
      return v3.add(at, v3.mul(dir, reach(field, at, dir, o.max) + o.grown));
    }),
  };
}
