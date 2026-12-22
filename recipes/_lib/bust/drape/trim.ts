// What is sewn, laced or riveted onto a bust's clothes (cloth.ts): bands and bindings laid along a
// curve on the cloth, cords, stitches, studs and turned fittings. Each is its own small mesh with a
// real section, standing on the cloth's outer face, so a braid is a band with two straight edges
// and a rivet is round.

import { dmath, type Mesh, MeshBuilder, merge } from '@developerz.ai/ts23d';
import { add, cross, dot, mul, norm, sub, type V } from '../kit.ts';
import type { OnCloth } from './cloth.ts';

const TAU = 2 * Math.PI;

export interface CurveOnCloth {
  readonly on: OnCloth;
  /** The curve: the chart's angle and way down at `u` in 0 … 1. */
  readonly path: (u: number) => readonly [number, number];
  readonly closed?: boolean;
  /** Steps along it. */
  readonly n: number;
}

interface Station {
  readonly p: V;
  /** Along, across (to the left of the way along, seen from outside) and out. */
  readonly t: V;
  readonly b: V;
  readonly n: V;
  /** Metres from the start. */
  readonly s: number;
}

/** The curve's stations: points on the cloth with their frame. */
export function stations(c: CurveOnCloth): Station[] {
  const last = c.closed ? c.n : c.n - 1;
  const pts = Array.from({ length: c.n }, (_, i) => c.on(...c.path(i / last)));
  let s = 0;
  return pts.map((q, i) => {
    const near = (k: number): V =>
      (pts[c.closed ? (k + c.n) % c.n : Math.min(c.n - 1, Math.max(0, k))] ?? q).p;
    const along = sub(near(i + 1), near(i - 1));
    const t = norm(sub(along, mul(q.n, dot(along, q.n))));
    if (i > 0) s += dmath.norm(sub(q.p, near(i - 1)));
    return { p: q.p, t, b: norm(cross(q.n, t)), n: q.n, s };
  });
}

/** Section points of a band: across (half-widths), out (thicknesses), and the normal's lean. */
const BAND: readonly (readonly [number, number, number, number])[] = [
  [1, -0.6, 1, 0],
  [1, 0.45, 0.94, 0.34],
  [0.84, 1, 0.3, 0.95],
  [0, 1.06, 0, 1],
  [-0.84, 1, -0.3, 0.95],
  [-1, 0.45, -0.94, 0.34],
  [-1, -0.6, -1, 0],
];

export interface BandSpec extends CurveOnCloth {
  /** Half its width and its height off the cloth, metres. */
  readonly width: number | ((u: number) => number);
  readonly thick: number;
  readonly color: (u: number, across: number) => V;
}

/** A flat band (binding, braid, strap) along the curve; open ends are closed square. */
export function band(o: BandSpec): Mesh {
  const st = stations(o);
  const mb = new MeshBuilder();
  const S = BAND.length;
  st.forEach((q, i) => {
    const u = i / (o.closed ? o.n : o.n - 1);
    const w = typeof o.width === 'number' ? o.width : o.width(u);
    for (const [x, y, nx, ny] of BAND)
      mb.vertex({
        p: add(add(q.p, mul(q.b, x * w)), mul(q.n, y * o.thick)),
        n: norm(add(mul(q.b, nx), mul(q.n, ny))),
        uv: [0, 0],
        color: o.color(u, x),
      });
  });
  const rows = o.closed ? o.n : o.n - 1;
  for (let i = 0; i < rows; i++)
    for (let k = 0; k < S - 1; k++) {
      const [a, b] = [i * S, ((i + 1) % o.n) * S];
      mb.quad(a + k, a + k + 1, b + k + 1, b + k);
    }
  if (!o.closed)
    for (const end of [0, o.n - 1]) {
      const q = st[end];
      if (!q) continue;
      const out = mul(q.t, end === 0 ? -1 : 1);
      const w = typeof o.width === 'number' ? o.width : o.width(end === 0 ? 0 : 1);
      const ids = BAND.map(([x, y]) =>
        mb.vertex({
          p: add(add(q.p, mul(q.b, x * w)), mul(q.n, y * o.thick)),
          n: out,
          uv: [0, 0],
          color: o.color(end === 0 ? 0 : 1, x),
        }),
      );
      for (let k = 1; k < S - 1; k++) {
        const [a = 0, b = 0, c = 0] = [ids[0], ids[k], ids[k + 1]];
        if (end === 0) mb.tri(a, c, b);
        else mb.tri(a, b, c);
      }
    }
  return mb.build();
}

/** A round cord through `pts` (r metres), its strands twisted if `twist` metres per turn is given;
 *  `closed` joins its ends, else they are domed. */
export function cord(
  pts: readonly V[],
  r: number | ((u: number) => number),
  sides: number,
  color: (u: number, turn: number) => V,
  o: { readonly closed?: boolean; readonly twist?: number; readonly up?: V } = {},
): Mesh {
  const n = pts.length;
  const mb = new MeshBuilder();
  const up = o.up ?? [0, 0, 1];
  let s = 0;
  const near = (k: number): V =>
    pts[o.closed ? (k + n) % n : Math.min(n - 1, Math.max(0, k))] ?? [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const p = near(i);
    const t = norm(sub(near(i + 1), near(i - 1)));
    const b0 = cross(up, t);
    const b = dmath.norm(b0) < 1e-3 ? norm(cross([0, 1, 0], t)) : norm(b0);
    const v = cross(t, b);
    if (i > 0) s += dmath.norm(sub(p, near(i - 1)));
    const u = i / (o.closed ? n : n - 1);
    const rad = typeof r === 'number' ? r : r(u);
    for (let k = 0; k < sides; k++) {
      const g = (k / sides) * TAU;
      const turn = o.twist ? dmath.cos(3 * (g - (s / o.twist) * TAU)) : 0;
      const d = add(mul(b, dmath.cos(g)), mul(v, dmath.sin(g)));
      mb.vertex({
        p: add(p, mul(d, rad * (1 + (o.twist ? 0.12 * turn : 0)))),
        n: d,
        uv: [0, 0],
        color: color(u, turn),
      });
    }
  }
  const rows = o.closed ? n : n - 1;
  for (let i = 0; i < rows; i++)
    for (let k = 0; k < sides; k++) {
      const [a, b] = [i * sides, ((i + 1) % n) * sides];
      const k1 = (k + 1) % sides;
      mb.quad(a + k, a + k1, b + k1, b + k);
    }
  if (!o.closed)
    for (const end of [0, n - 1]) {
      const p = near(end);
      const out = norm(sub(p, near(end === 0 ? 1 : n - 2)));
      const rad = typeof r === 'number' ? r : r(end === 0 ? 0 : 1);
      const tip = mb.vertex({
        p: add(p, mul(out, rad * 0.6)),
        n: out,
        uv: [0, 0],
        color: color(end === 0 ? 0 : 1, 0),
      });
      for (let k = 0; k < sides; k++) {
        const [a, b] = [end * sides + k, end * sides + ((k + 1) % sides)];
        if (end === 0) mb.tri(tip, b, a);
        else mb.tri(tip, a, b);
      }
    }
  return mb.build();
}

/** Running stitches along the curve: `long` metres each, `gap` between, a low ridge of thread. */
export function stitches(
  o: CurveOnCloth & {
    readonly long: number;
    readonly gap: number;
    readonly width: number;
    readonly color: V;
    /** Turned out of the curve's direction, radians (a whipped edge leans). */
    readonly lean?: number;
  },
): Mesh {
  const st = stations(o);
  const mb = new MeshBuilder();
  const total = st[st.length - 1]?.s ?? 0;
  const step = o.long + o.gap;
  const [cl, sl] = [dmath.cos(o.lean ?? 0), dmath.sin(o.lean ?? 0)];
  let k = 0;
  for (let i = 0; i < Math.floor(total / step); i++) {
    const s = (i + 0.5) * step;
    while (k < st.length - 2 && (st[k + 1]?.s ?? 0) < s) k++;
    const [q, r] = [st[k], st[k + 1]];
    if (!q || !r) break;
    const f = (s - q.s) / Math.max(1e-9, r.s - q.s);
    const p = add(q.p, mul(sub(r.p, q.p), f));
    const t = add(mul(q.t, cl), mul(q.b, sl));
    const b = add(mul(q.b, cl), mul(q.t, -sl));
    const v = (x: number, y: number, z: number, n: V): number =>
      mb.vertex({
        p: add(add(add(p, mul(t, x * o.long * 0.5)), mul(b, y * o.width)), mul(q.n, z * o.width)),
        n: norm(n),
        uv: [0, 0],
        color: o.color,
      });
    const [l, rr] = [add(q.n, mul(b, 1.2)), add(q.n, mul(b, -1.2))];
    const [a0, a1] = [v(-1, 0, -0.3, sub(q.n, t)), v(1, 0, -0.3, add(q.n, t))];
    const [m0, m1] = [v(-0.5, 0, 0.9, q.n), v(0.5, 0, 0.9, q.n)];
    const [l0, l1] = [v(-0.5, 1, -0.3, l), v(0.5, 1, -0.3, l)];
    const [r0, r1] = [v(-0.5, -1, -0.3, rr), v(0.5, -1, -0.3, rr)];
    mb.quad(m0, m1, l1, l0);
    mb.quad(r0, r1, m1, m0);
    mb.tri(a0, m0, l0);
    mb.tri(a0, r0, m0);
    mb.tri(a1, l1, m1);
    mb.tri(a1, m1, r1);
  }
  return mb.build();
}

/** A turned fitting standing on the cloth at a point: `profile` radius and height, metres, from
 *  its rim to its middle (radius 0 closes it). */
export function boss(
  on: OnCloth,
  at: readonly [number, number],
  profile: readonly (readonly [number, number])[],
  sides: number,
  color: (i: number) => V,
): Mesh {
  const { p, n } = on(...at);
  const x = norm(cross(Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], n));
  const y = cross(n, x);
  const mb = new MeshBuilder();
  const ring = (i: number): number[] => {
    const [r, h] = profile[i] ?? [0, 0];
    const [r0, h0] = profile[Math.max(0, i - 1)] ?? [r, h];
    const [r1, h1] = profile[Math.min(profile.length - 1, i + 1)] ?? [r, h];
    // (The profile runs inward and up: out of it is its tangent turned a quarter.)
    const [nr, nz] = [h1 - h0, r0 - r1];
    const count = r === 0 ? 1 : sides;
    return Array.from({ length: count }, (_, k) => {
      const g = (k / sides) * TAU;
      const d = add(mul(x, dmath.cos(g)), mul(y, dmath.sin(g)));
      return mb.vertex({
        p: add(add(p, mul(d, r)), mul(n, h)),
        n: r === 0 ? n : norm(add(mul(d, nr), mul(n, nz))),
        uv: [0, 0],
        color: color(i),
      });
    });
  };
  let below = ring(0);
  for (let i = 1; i < profile.length; i++) {
    const above = ring(i);
    for (let k = 0; k < sides; k++) {
      const k1 = (k + 1) % sides;
      const [a = 0, b = 0] = [below[k], below[k1]];
      if (above.length === 1) mb.tri(a, b, above[0] ?? 0);
      else mb.quad(a, b, above[k1] ?? 0, above[k] ?? 0);
    }
    below = above;
  }
  return mb.build();
}

/** Studs of radius `r` every `step` metres along the curve. */
export function studs(
  o: CurveOnCloth & {
    readonly r: number;
    readonly step: number;
    readonly sides: number;
    readonly color: V;
  },
): Mesh {
  const st = stations(o);
  const total = st[st.length - 1]?.s ?? 0;
  const count = Math.max(1, Math.floor(total / o.step));
  const out: Mesh[] = [];
  const dark = mul(o.color, 0.6);
  let k = 0;
  for (let i = 0; i < count; i++) {
    const s = (i + 0.5) * (total / count);
    while (k < st.length - 2 && (st[k + 1]?.s ?? 0) < s) k++;
    const u = k + (s - (st[k]?.s ?? 0)) / Math.max(1e-9, (st[k + 1]?.s ?? 0) - (st[k]?.s ?? 0));
    out.push(
      boss(
        o.on,
        o.path(u / (o.closed ? o.n : o.n - 1)),
        [
          [o.r, -0.2 * o.r],
          [o.r * 0.96, 0.25 * o.r],
          [o.r * 0.6, 0.62 * o.r],
          [0, 0.75 * o.r],
        ],
        o.sides,
        (ring) => (ring === 0 ? dark : o.color),
      ),
    );
  }
  return merge(out);
}
