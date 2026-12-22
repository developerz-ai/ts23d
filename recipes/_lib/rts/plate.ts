// One armour plate: a few flat planes that break over a keel, a chamfer all round that catches the
// light, and a dark return under it, so a plate has an edge and stands off what it covers. Laid on
// the body's own stations like the soft gear in panel.ts, which stays for cloth and leather.

import {
  add,
  cross,
  dot,
  type Lod,
  type Mesh,
  MeshBuilder,
  normalize,
  scale,
  spanOf,
  stripRect,
  sub,
  type Vec3,
} from '@developerz.ai/ts23d';
import { onRing, type Surface } from './limb.ts';
import { framedOn, ringAt } from './panel.ts';
import { BONE_EDGE, SEAM } from './style.ts';

export interface PlateOptions {
  readonly lod: Lod;
  readonly on: Surface;
  /** Where along the body, in metres of centre line from the first station. */
  readonly from: number;
  readonly to: number;
  /** Half width as an angle at `from` and at `to`, about `centre` (0 = front, π/2 = outside). */
  readonly half: readonly [number, number];
  readonly centre?: number;
  /** How proud of the body the face stands, at `from` and at `to`. */
  readonly lift: readonly [number, number];
  /** Height of the ridge down the middle: the planes fall from it to the edges. */
  readonly keel?: number;
  /** Where along the plate (0..1) the ridge comes to a point, as on a knee; without it, a line. */
  readonly peak?: number;
  /** Width of the chamfer (m). Near only. Default 6 mm. */
  readonly rim?: number;
  /** How far the face is lit as one curved shell, broken only at its keel and its edge: 1 a moulded
   *  dome, 0 (default) every quad its own flat facet, which on two or three quads reads as a raw
   *  block-out. In between, planes that turn softly. */
  readonly moulded?: number;
  readonly rows: number;
  /** Even, so a column falls on the keel. */
  readonly cols: number;
  readonly color: Vec3;
  /** The chamfer's colour: worn paler than the face. Default `BONE_EDGE`. */
  readonly edge?: Vec3;
  /** The return's: the shadow under the plate. Default `SEAM`. */
  readonly under?: Vec3;
}

/** A place on the plate: 0..1 along it, −1..1 across it. */
type Spot = readonly [number, number];

export function plate(o: PlateOptions): Mesh {
  const placed = framedOn(o.on);
  const near = o.lod === 0;
  const rim = near ? (o.rim ?? 0.006) : 0;
  const mid = ringAt(placed, (o.from + o.to) / 2);
  const reach = Math.sqrt(dist2(onRing(mid, o.centre ?? 0, o.lift[0]), mid.s.at));
  // The chamfer's width as shares of the plate's length and of its half width.
  const inT = rim / Math.abs(o.to - o.from);
  const inS = rim / Math.max(1e-3, reach * Math.min(o.half[0], o.half[1]));
  const point = ([t, s]: Spot, drop: number): Vec3 => {
    const half = o.half[0] + (o.half[1] - o.half[0]) * t;
    const along = o.peak === undefined ? 1 : 1 - 0.75 * tent(t, o.peak);
    const rise = (o.keel ?? 0) * (1 - Math.abs(s)) * along;
    const lift = o.lift[0] + (o.lift[1] - o.lift[0]) * t + rise;
    const ring = ringAt(placed, o.from + (o.to - o.from) * t);
    return onRing(ring, (o.centre ?? 0) + half * s, drop === Infinity ? -0.006 : lift - drop);
  };
  const steps = (n: number, a: number, b: number): number[] =>
    Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
  const ts = steps(o.rows, inT, 1 - inT);
  if (o.peak !== undefined && o.rows > 1) ts[nearest(ts, o.peak)] = o.peak;
  const ss = steps(o.cols, inS - 1, 1 - inS);

  const b = new MeshBuilder();
  const rect = stripRect('plain');
  /** One flat piece, wound to face `away`, its own two axes for UVs. */
  const flat = (
    pts: readonly Vec3[],
    away: Vec3,
    color: Vec3,
    lit?: (i: number) => Vec3 | undefined,
  ): void => {
    const [p0 = away, p1 = away, p2 = away, p3 = p1] = pts;
    const n0 = pts.length === 4 ? cross(sub(p2, p0), sub(p3, p1)) : cross(sub(p1, p0), sub(p2, p0));
    const flip = dot(n0, away) < 0;
    const n = normalize(flip ? scale(n0, -1) : n0);
    const u = normalize(sub(p1, p0));
    const w = cross(n, u);
    const ids = pts.map((p, i) => {
      const d = sub(p, p0);
      const v = 0.5 + Math.max(-0.45, Math.min(0.45, 1.96 * dot(d, w)));
      const uv: [number, number] = [
        rect.u0 + dot(d, u) / spanOf('plain'),
        rect.v0 + v * (rect.v1 - rect.v0),
      ];
      return b.vertex({ p, n: lit?.(i) ?? n, uv, color });
    });
    const [i = 0, ...rest] = flip ? [ids[0] ?? 0, ...ids.slice(1).reverse()] : ids;
    for (let k = 0; k + 1 < rest.length; k++) b.tri(i, rest[k] ?? 0, rest[k + 1] ?? 0);
  };
  /** Four corners as one facet, or as two where they are too twisted to share a normal. */
  const facet = (
    q: readonly [Vec3, Vec3, Vec3, Vec3],
    away: Vec3,
    color: Vec3,
    lit?: readonly Vec3[],
    round = 1,
  ): void => {
    const [n1, n2] = [
      normalize(cross(sub(q[1], q[0]), sub(q[2], q[0]))),
      normalize(cross(sub(q[2], q[0]), sub(q[3], q[0]))),
    ];
    const mean = normalize(add(n1, n2));
    const own = dot(mean, away) < 0 ? scale(mean, -1) : mean;
    const soft = (i: number): Vec3 | undefined => {
      const n = lit?.[i];
      return n && normalize(add(scale(own, 1 - round), scale(n, round)));
    };
    if (dot(n1, n2) > 0.7) {
      flat(q, away, color, soft);
      return;
    }
    const turn = dot(add(n1, n2), away) < 0 ? -1 : 1;
    flat([q[0], q[1], q[2]], scale(n1, turn), color, soft);
    flat([q[0], q[2], q[3]], scale(n2, turn), color, (i) => soft(i === 0 ? 0 : i + 1));
  };
  /** The shell's own normal at a place, taken on the side of the keel (and of a peak) that `to` is. */
  const shellNormal = (p: Spot, to: Spot, away: Vec3): Vec3 => {
    const [dt, ds] = [to[0] < p[0] ? -0.04 : 0.04, to[1] < p[1] ? -0.04 : 0.04];
    const here = point(p, 0);
    const n = normalize(
      cross(
        scale(sub(point([p[0] + dt, p[1]], 0), here), dt < 0 ? -1 : 1),
        scale(sub(point([p[0], p[1] + ds], 0), here), ds < 0 ? -1 : 1),
      ),
    );
    return dot(n, away) < 0 ? scale(n, -1) : n;
  };
  const out = sub(point([0.5, 0], 0), mid.s.at);
  for (let r = 0; r < o.rows; r++)
    for (let c = 0; c < o.cols; c++) {
      const [t0 = 0, t1 = 1] = [ts[r], ts[r + 1]];
      const [s0 = -1, s1 = 1] = [ss[c], ss[c + 1]];
      const corners = [
        [t0, s0],
        [t0, s1],
        [t1, s1],
        [t1, s0],
      ] as const;
      const q = corners.map((p) => point(p, 0)) as [Vec3, Vec3, Vec3, Vec3];
      const ring = ringAt(placed, o.from + ((o.to - o.from) * (t0 + t1)) / 2).s.at;
      const away = sub(scale(add(q[0], q[2]), 0.5), ring);
      const middle: Spot = [(t0 + t1) / 2, (s0 + s1) / 2];
      const round = o.moulded ?? 0;
      const lit = round > 0 ? corners.map((p) => shellNormal(p, middle, away)) : undefined;
      facet(q, away, o.color, lit, round);
    }
  if (o.lod === 2) return b.build();

  // Round the face: chamfer down to the plate's edge, then its return into the body.
  const loop: Spot[] = [
    ...ss.map((s): Spot => [ts[0] ?? 0, s]),
    ...ts.slice(1).map((t): Spot => [t, ss.at(-1) ?? 1]),
    ...ss
      .toReversed()
      .slice(1)
      .map((s): Spot => [ts.at(-1) ?? 1, s]),
    ...ts
      .toReversed()
      .slice(1, -1)
      .map((t): Spot => [t, ss[0] ?? -1]),
  ];
  const toEdge = ([t, s]: Spot): Spot => [
    t <= inT + 1e-9 ? 0 : t >= 1 - inT - 1e-9 ? 1 : t,
    s <= inS - 1 + 1e-9 ? -1 : s >= 1 - inS - 1e-9 ? 1 : s,
  ];
  const middle = point([0.5, 0], 0);
  loop.forEach((a, i) => {
    const c = loop[(i + 1) % loop.length] ?? a;
    const [ea, ec] = [toEdge(a), toEdge(c)];
    const lip: [Vec3, Vec3] = [point(ea, 0.7 * rim), point(ec, 0.7 * rim)];
    const side = sub(scale(add(...lip), 0.5), middle);
    if (near)
      facet([point(a, 0), point(c, 0), lip[1], lip[0]], add(side, out), o.edge ?? BONE_EDGE);
    facet([lip[0], lip[1], point(ec, Infinity), point(ea, Infinity)], side, o.under ?? SEAM);
  });
  return b.build();
}

const dist2 = (a: Vec3, b: Vec3): number => {
  const d = sub(a, b);
  return dot(d, d);
};

/** 0 at `peak`, 1 at the end furthest from it. */
const tent = (t: number, peak: number): number => Math.abs(t - peak) / Math.max(peak, 1 - peak);

/** The inner step nearest to `at`. */
const nearest = (ts: readonly number[], at: number): number => {
  let best = 1;
  for (let i = 1; i + 1 < ts.length; i++)
    if (Math.abs((ts[i] ?? 0) - at) < Math.abs((ts[best] ?? 0) - at)) best = i;
  return best;
};
