// A head as a loft: cross-sections along the skull (top, bottom, half-width, how square, how much
// narrower at the top), one smooth field edit through them. A chain of balls and cones cannot hold
// a muzzle's flat bridge and upright sides or the steep plane under the eye; a loft can, and its
// numbers are read straight off a side and a front photograph. Head-local: +X to the nose, left
// = +Y, mirrored by the sculpt. The field is kept 1-Lipschitz where the mesher and blends read it.

import type { Vec3 } from '../core/index.ts';
import { dmath } from '../core/index.ts';
import type { Field, SculptFieldEdit } from '../primitives/index.ts';

export interface HeadStation {
  /** Along the skull, metres. */
  readonly x: number;
  /** Heights of the section's top and bottom, metres. */
  readonly top: number;
  readonly bottom: number;
  /** Half-width at mid height, metres. */
  readonly half: number;
  /** 0 an ellipse … 1 a rounded box. */
  readonly square: number;
  /** Narrower at the top, wider at the bottom by this share of the half-width. */
  readonly taper: number;
}

/** Section numbers in evaluation order: middle, half height, half width, square, taper. */
type Row = readonly [number, number, number, number, number];

const row = (s: HeadStation): Row => [
  (s.top + s.bottom) / 2,
  (s.top - s.bottom) / 2,
  s.half,
  s.square,
  s.taper,
];

/** The section at x: cubic Hermite through the stations (slopes from their neighbours, C1), the
 *  end sections held outside them. */
export function sectionAt(stations: readonly HeadStation[]): (x: number) => Row {
  const xs = stations.map((s) => s.x);
  const rows = stations.map(row);
  const n = xs.length;
  const slope = rows.map((_, i) => {
    const [a, z] = [Math.max(0, i - 1), Math.min(n - 1, i + 1)];
    const run = (xs[z] ?? 0) - (xs[a] ?? 0) || 1;
    return [0, 1, 2, 3, 4].map((k) => ((rows[z]?.[k] ?? 0) - (rows[a]?.[k] ?? 0)) / run);
  });
  const first = rows[0] ?? [0, 0, 0, 0, 0];
  const last = rows[n - 1] ?? first;
  return (x) => {
    if (x <= (xs[0] ?? 0)) return first;
    if (x >= (xs[n - 1] ?? 0)) return last;
    let i = 0;
    while (i < n - 2 && x > (xs[i + 1] ?? 0)) i++;
    const x0 = xs[i] ?? 0;
    const h = (xs[i + 1] ?? 0) - x0;
    const t = (x - x0) / h;
    const [t2, t3] = [t * t, t * t * t];
    const at = (k: number): number =>
      (2 * t3 - 3 * t2 + 1) * (rows[i]?.[k] ?? 0) +
      (t3 - 2 * t2 + t) * h * (slope[i]?.[k] ?? 0) +
      (3 * t2 - 2 * t3) * (rows[i + 1]?.[k] ?? 0) +
      (t3 - t2) * h * (slope[i + 1]?.[k] ?? 0);
    return [at(0), at(1), at(2), at(3), at(4)];
  };
}

/** Share of the distance counted past `near` (a quarter of the widest half-width or so). */
const FAR = 0.4;

/** The loft through `stations` with its front and rear edges rounded by `round` metres. */
export function headLoft(
  stations: readonly HeadStation[],
  round: number,
  blend = 0,
): SculptFieldEdit {
  const at = sectionAt(stations);
  const x0 = stations[0]?.x ?? 0;
  const x1 = stations[stations.length - 1]?.x ?? 0;
  const eps = (x1 - x0) / 200;
  const near = 0.22 * Math.max(...stations.map((s) => s.half));
  const field: Field = (p) => {
    const x = Math.max(x0, Math.min(x1, p[0]));
    const [zc, high, wide, square, taper] = at(x);
    const [hz, hy] = [Math.max(1e-4, high), Math.max(1e-4, wide)];
    const v = (p[2] - zc) / hz;
    const u = p[1] / (hy * (1 - taper * Math.max(-1, Math.min(1, v))));
    const [u2, v2] = [u * u, v * v];
    const oval = Math.sqrt(u2 + v2);
    const size = oval + (Math.sqrt(Math.sqrt(u2 * u2 + v2 * v2)) - oval) * square;
    // A closing wall's slant distance is shorter than its section's; the sections' own scale grows
    // with the distance, and the slope with it.
    const from = Math.min(x, x1 - eps);
    const [z0, h0, w0] = from === x ? [zc, high, wide] : at(from);
    const [z1, h1, w1] = at(from + eps);
    const run = (Math.max(Math.abs(h1 - h0), Math.abs(w1 - w0)) + Math.abs(z1 - z0)) / eps;
    const far = Math.max(1, size);
    const across =
      ((size - 1) * Math.min(hy, hz)) / Math.sqrt(1 + far * far * (run * run + taper * taper));
    const along = Math.max(x0 - p[0], p[0] - x1);
    // Walls and end caps meet over a rounded edge; everywhere else the skin is the section itself.
    const [a, b] = [across + round, along + round];
    const d = Math.min(0, Math.max(a, b)) + dmath.hypot(Math.max(0, a), Math.max(0, b)) - round;
    // Far from the skin only the sign and a safe under-estimate matter: there the changing slant
    // above would make the field steeper than the mesher allows.
    return Math.abs(d) <= near ? d : Math.sign(d) * (near + (Math.abs(d) - near) * FAR);
  };
  const lo: [number, number, number] = [Infinity, 0, Infinity];
  const hi: [number, number, number] = [-Infinity, 0, -Infinity];
  for (const s of stations) {
    lo[0] = Math.min(lo[0], s.x);
    hi[0] = Math.max(hi[0], s.x);
    // A Hermite overshoots its stations a little; the wider half, whichever it is, leans out by the
    // taper. (Too narrow a box planes the sides flat: the sculpt clamps the field to it.)
    const pad = 0.08 * (s.top - s.bottom);
    lo[2] = Math.min(lo[2], s.bottom - pad);
    hi[2] = Math.max(hi[2], s.top + pad);
    hi[1] = Math.max(hi[1], s.half * (1.08 + Math.abs(s.taper)));
  }
  lo[1] = -hi[1];
  const bounds: [Vec3, Vec3] = [lo, hi];
  return { field, bounds, ...(blend > 0 ? { blend, kernel: 'cubic' as const } : {}) };
}
