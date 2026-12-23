// Solid (non-hollow) mass of one part's shells. An open shell is filled to its rims (rims.ts), so
// every shell is closed and keeps its exact signed-volume integral, however it is turned. Where
// shells overlap a point counts once, for the first of them in rank: a closed one before an open one
// (its filling is a guess: a hoop is no disc through its barrel), then the densest, then the largest.
// The others lose what they share with those before them, sampled where they meet (occupancy.ts) and
// never more than they hold: the first in rank is exact, and shells that never meet are too. A shell
// may also run through itself, however closed it is (a bent tube): that is taken off first.

import type { Mesh, Vec3 } from '../core/index.ts';
import { eigenSym } from './linalg.ts';
import { type Bounds, forMeeting, groupsOf, meetingOf } from './meeting.ts';
import { accumulate, addTetra, emptyMoments, inertiaAboutCom, type Moments } from './moments.ts';
import { type Axes, type Corners, cornersOf, sharedBy, type Tri } from './occupancy.ts';
import { filled } from './rims.ts';
import type { Shell } from './shells.ts';

const vertexAt = (m: Mesh, i: number): Vec3 => [
  m.positions[i * 3] ?? 0,
  m.positions[i * 3 + 1] ?? 0,
  m.positions[i * 3 + 2] ?? 0,
];

export const triangle = (m: Mesh, t: number): [Vec3, Vec3, Vec3] => [
  vertexAt(m, m.indices[t * 3] ?? 0),
  vertexAt(m, m.indices[t * 3 + 1] ?? 0),
  vertexAt(m, m.indices[t * 3 + 2] ?? 0),
];

export interface SolidResult {
  readonly moments: Moments;
  readonly volume: number;
  /** Estimated volume error of the occupancy integration (m³); 0 when exact. */
  readonly error: number;
  readonly open: number;
  readonly inverted: number;
}

interface Prepared extends Bounds {
  /** Closed, facing outwards. */
  readonly corners: Corners;
  readonly exact: Moments;
  /** Every point as often as the shell winds around it (m³). */
  readonly volume: number;
  /** Closed by caps across its rims, not by its own triangles. */
  readonly open: boolean;
  readonly inverted: boolean;
  readonly rho: number;
}

function prepare(mesh: Mesh, s: Shell, rho: number): Prepared {
  const own = s.triangles.map((t): Tri => triangle(mesh, t));
  const rims = s.rims.map((rim) => rim.map((i) => vertexAt(mesh, i)));
  const tris = s.balanced ? own : filled(own, rims);
  const signed = emptyMoments();
  const lo: [number, number, number] = [Infinity, Infinity, Infinity];
  const hi: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  let volume = 0;
  for (const tri of tris) {
    volume += addTetra(signed, ...tri, rho);
    for (const p of tri)
      for (const k of [0, 1, 2] as const) {
        lo[k] = Math.min(lo[k], p[k]);
        hi[k] = Math.max(hi[k], p[k]);
      }
  }
  const inward = volume < 0;
  const exact = emptyMoments();
  accumulate(exact, signed, inward ? -1 : 1);
  return {
    corners: cornersOf(inward ? tris.map(([a, b, c]): Tri => [a, c, b]) : tris),
    exact,
    volume: Math.abs(volume),
    lo,
    hi,
    open: !s.balanced,
    inverted: inward && s.balanced,
    rho,
  };
}

interface Frame {
  readonly axes: Axes;
  readonly thin: number;
}

/** Its principal axes, and how far it spreads along the shortest of them (m²). */
function frameOf(p: Prepared): Frame {
  const { values, axes } = eigenSym(inertiaAboutCom(p.exact).inertia);
  const spread = (values[1] + values[2] - values[0]) / 2 / p.exact.mass;
  return { axes, thin: p.exact.mass > 0 ? spread : Infinity };
}

/** Mass moments of `shells` of `mesh` filled solid, overlaps counted once. */
export function solidMass(
  mesh: Mesh,
  shells: readonly Shell[],
  rhos: readonly number[],
): SolidResult {
  const all = shells.map((s, i) => prepare(mesh, s, rhos[i] ?? 0));
  const ps = [...all].sort(
    (a, b) => Number(a.open) - Number(b.open) || b.rho - a.rho || b.volume - a.volume,
  );
  const moments = emptyMoments();
  let [volume, error] = [0, 0];
  for (const p of all) {
    accumulate(moments, p.exact);
    volume += p.volume;
  }
  const whole = volume;
  /** What each of `ps` still holds (m³). */
  const left = ps.map((p) => p.volume);
  const frames = new Map<Prepared, Frame>();
  const frame = (p: Prepared): Frame => {
    const f = frames.get(p) ?? frameOf(p);
    frames.set(p, f);
    return f;
  };
  let turn = 0;
  /** Takes what `ps[i]` shares with `others`, or counts twice, off the sum: at most `most` m³. */
  const take = (i: number, others: readonly Prepared[], most: number): void => {
    const p = ps[i];
    if (!p) return;
    const { axes } = [p, ...others].map(frame).reduce((a, b) => (b.thin < a.thin ? b : a));
    const cap = Math.min(most, left[i] ?? 0);
    const s = sharedBy(
      p.corners,
      others.map((o) => o.corners),
      axes,
      cap / whole,
      turn++,
    );
    const k = s.moments.mass > cap ? cap / s.moments.mass : 1;
    accumulate(moments, s.moments, -k * p.rho);
    volume -= k * s.moments.mass;
    error += k * s.error;
    left[i] = (left[i] ?? 0) - k * s.moments.mass;
  };
  ps.forEach((p, i) => {
    if (p.corners.length > 0) take(i, [], Infinity);
  });
  const before = ps.map((): number[] => []);
  forMeeting(ps, (a, b) => before[Math.max(a, b)]?.push(Math.min(a, b)));
  // What each holds before it gives way to others: no more of it can lie in another.
  const once = [...left];
  before.forEach((js, i) => {
    const p = ps[i];
    if (!p || js.length === 0) return;
    js.sort((a, b) => a - b);
    for (const group of groupsOf(js.map((j) => meetingOf(p, ps[j] ?? p)))) {
      const members = group.map((k) => js[k] ?? 0);
      const held = members.reduce((sum, j) => sum + (once[j] ?? 0), 0);
      take(
        i,
        members.flatMap((j) => ps[j] ?? []),
        held,
      );
    }
  });
  return {
    moments,
    volume,
    error,
    open: all.filter((p) => p.open).length,
    inverted: all.filter((p) => p.inverted).length,
  };
}
