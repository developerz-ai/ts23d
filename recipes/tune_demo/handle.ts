// The jar's loop handles: a strap of clay pulled long, bent and pressed on, so both its ends widen into the
// wall and lie on it. As a round pipe with a disc at either end it had a ragged collar there instead.

import {
  dmath,
  type Mesh,
  MeshBuilder,
  mappedOnto,
  stripRect,
  type Vec3,
} from '@developerz.ai/ts23d';
import { spotOn, type Wall } from './lettering.ts';
import { TERRACOTTA } from './terracotta.ts';

/** Half the strap's breadth and half its thickness, m. */
const [BROAD, THICK] = [0.0175, 0.013];
/** How much broader and higher it is where it lies on the neck and on the shoulder, m. */
const ROOTS = [
  { broad: 0.013, high: 0.011 },
  { broad: 0.022, high: 0.02 },
] as const;
/** Share of its length in which it widens. */
const SPREAD = 0.17;
/** How deep its rim lies in the wall, m. */
const SEAT = 0.0002;

export interface Loop {
  /** Its middle line in the YZ plane, from the neck (0) to the shoulder (1). */
  readonly path: (t: number) => Vec3;
  /** Where along it the rings lie, both ends on the wall. */
  readonly rings: readonly number[];
  readonly sides: number;
  /** Heights of the two roots, and which side of the jar: +Y or −Y. */
  readonly roots: readonly [number, number];
  readonly side: 1 | -1;
  readonly color: Vec3;
}

export function handle(wall: Wall, o: Loop): Mesh {
  const rect = stripRect(TERRACOTTA);
  const ring = (t: number, i: number): { p: Vec3; n?: Vec3 }[] => {
    const end = i === 0 ? 0 : i === o.rings.length - 1 ? 1 : null;
    const root = ROOTS[t < 0.5 ? 0 : 1];
    const [a, b] = [o.path(Math.max(0, t - 0.01)), o.path(Math.min(1, t + 0.01))];
    const long = dmath.hypot(b[1] - a[1], b[2] - a[2]) || 1;
    /** Square to the strap in its own plane, outwards. */
    const n: Vec3 = [0, (-(b[2] - a[2]) * o.side) / long, ((b[1] - a[1]) * o.side) / long];
    const near = Math.max(0, 1 - Math.min(t, 1 - t) / SPREAD);
    const [broad, thick] = [BROAD + root.broad * near * near, THICK + root.high * near * near];
    const mid = o.path(t);
    return Array.from({ length: o.sides }, (_, k) => {
      const w = ((k + 0.5) / o.sides) * 2 * Math.PI;
      const [x, y] = [broad * dmath.cos(w), thick * dmath.sin(w)];
      if (end === null) return { p: [x, mid[1] + n[1] * y, mid[2] + n[2] * y] };
      const z = o.roots[end] + y * Math.sign(n[2]);
      const on = spotOn(wall, z, dmath.atan2(o.side * dmath.pow(mid[1] * mid[1] - x * x, 0.5), x));
      return {
        p: [on.at[0] - on.n[0] * SEAT, on.at[1] - on.n[1] * SEAT, on.at[2] - on.n[2] * SEAT],
        n: on.n,
      };
    });
  };
  const rows = o.rings.map(ring);
  /** The way out at a point of a ring, from its four neighbours. */
  const smooth = (i: number, k: number): Vec3 => {
    const at = (r: number, c: number): Vec3 =>
      rows[Math.min(rows.length - 1, Math.max(0, r))]?.[(c + o.sides) % o.sides]?.p ?? [0, 0, 0];
    const [u0, u1, v0, v1] = [at(i, k - 1), at(i, k + 1), at(i - 1, k), at(i + 1, k)];
    const u = [u1[0] - u0[0], u1[1] - u0[1], u1[2] - u0[2]] as const;
    const v = [v1[0] - v0[0], v1[1] - v0[1], v1[2] - v0[2]] as const;
    const c: Vec3 = [
      -o.side * (u[1] * v[2] - u[2] * v[1]),
      -o.side * (u[2] * v[0] - u[0] * v[2]),
      -o.side * (u[0] * v[1] - u[1] * v[0]),
    ];
    const l = dmath.hypot(c[0], c[1], c[2]) || 1;
    return [c[0] / l, c[1] / l, c[2] / l];
  };
  const b = new MeshBuilder();
  let along = 0;
  const ids = rows.map((row, i) => {
    const [here, last] = [o.path(o.rings[i] ?? 0), o.path(o.rings[i - 1] ?? o.rings[0] ?? 0)];
    along += dmath.hypot(here[1] - last[1], here[2] - last[2]);
    return row.map(({ p, n }, k) => {
      // The ridges of the strip run along the strap, there and back round it.
      const round = Math.abs((k + 0.5) / o.sides - 0.5) * 2;
      return b.vertex({
        p,
        n: n ?? smooth(i, k),
        uv: [
          rect.u0 + (along / rect.metres) * (rect.u1 - rect.u0),
          rect.v0 + (0.25 + 0.25 * round) * (rect.v1 - rect.v0),
        ],
        color: o.color,
      });
    });
  });
  for (let i = 0; i + 1 < ids.length; i++)
    for (let k = 0; k < o.sides; k++) {
      const [low = [], high = []] = [ids[i], ids[i + 1]];
      const next = (k + 1) % o.sides;
      const quad = [low[k], low[next], high[next], high[k]].map((v) => v ?? 0);
      const [q0 = 0, q1 = 0, q2 = 0, q3 = 0] = o.side > 0 ? quad.toReversed() : quad;
      b.quad(q0, q1, q2, q3);
    }
  return mappedOnto(b.build(), TERRACOTTA);
}
