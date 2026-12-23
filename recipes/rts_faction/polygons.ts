// The salt polygons of the flat, as the ground has them and not as a net drawn on it: cells of very
// uneven size (0.5 to 3 m in the field, README.md), their ridges low, wandering, broken into runs
// and the colour of the crust they were squeezed out of, so what shows them is their two slopes in
// the light. Tracks and boots have trodden them out, and whole stretches lie under blown salt.

import {
  type BuildContext,
  dmath,
  type Mesh,
  MeshBuilder,
  type Rng,
  stripRect,
  sub,
  type Vec2,
  type Vec3,
  valueNoise,
} from '@developerz.ai/ts23d';
import { smooth, unitNoise } from '../_lib/finish/field.ts';

/** A share 0..1 at a point of the plate. */
export type Field = (p: Vec3) => number;

export interface PlateRect {
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
}

/** Distance between the middles of two cells (m): tight in some stretches, wide in others. */
const SPACING = { min: 1.3, max: 3.1 } as const;
/** A ridge at its strongest (m): half its foot's width, its height. */
const RIDGE = { half: 0.21, high: 0.05 } as const;
/** How much paler the crest is than the crust: fresh salt, a shade and not a painted line. */
export const CREST = 1.1;

/** Middles of the cells: thrown at random, kept where none stands nearer than the local spacing. */
function middles(rng: Rng, r: PlateRect): Vec2[] {
  const wide = unitNoise(valueNoise(rng.fork('spacing'), { scale: 6, octaves: 2 }));
  const out: Vec2[] = [];
  for (let tries = 0; tries < 5000; tries++) {
    const p: Vec2 = [rng.range(r.x0 - 2, r.x1 + 2), rng.range(r.y0 - 2, r.y1 + 2)];
    const need =
      SPACING.min + (SPACING.max - SPACING.min) * smooth(0.25, 0.75, wide([p[0], p[1], 0]));
    if (out.every((q) => dmath.hypot(q[0] - p[0], q[1] - p[1]) >= need)) out.push(p);
  }
  return out;
}

/** The cells' shared borders: every crack once, from corner to corner (Voronoi cells). */
export function cracks(rng: Rng, r: PlateRect): (readonly [Vec2, Vec2])[] {
  const at = middles(rng, r);
  const out: (readonly [Vec2, Vec2])[] = [];
  at.forEach((c, i) => {
    // The cell starts as a square past its reach and loses what lies nearer to each neighbour.
    const far = 2 * SPACING.max;
    let cell: { readonly p: Vec2; readonly past: number }[] = [
      [-far, -far],
      [far, -far],
      [far, far],
      [-far, far],
    ].map(([x = 0, y = 0]) => ({ p: [c[0] + x, c[1] + y], past: -1 }));
    at.forEach((q, j) => {
      const d: Vec2 = [q[0] - c[0], q[1] - c[1]];
      if (j === i || dmath.hypot(d[0], d[1]) > 2 * far) return;
      const mid: Vec2 = [(c[0] + q[0]) / 2, (c[1] + q[1]) / 2];
      const over = (p: Vec2): number => (p[0] - mid[0]) * d[0] + (p[1] - mid[1]) * d[1];
      const next: { readonly p: Vec2; readonly past: number }[] = [];
      cell.forEach((a, k) => {
        const b = cell[(k + 1) % cell.length] ?? a;
        const [sa, sb] = [over(a.p), over(b.p)];
        if (sa <= 0) next.push(a);
        if (sa <= 0 === sb <= 0) return;
        const t = sa / (sa - sb);
        const cut: Vec2 = [a.p[0] + (b.p[0] - a.p[0]) * t, a.p[1] + (b.p[1] - a.p[1]) * t];
        // `past` names the neighbour across the side that starts here.
        next.push({ p: cut, past: sa <= 0 ? j : a.past });
      });
      cell = next;
    });
    cell.forEach((a, k) => {
      const b = cell[(k + 1) % cell.length];
      if (b && a.past > i) out.push([a.p, b.p]);
    });
  });
  return out;
}

export interface RidgeGround {
  readonly plate: PlateRect;
  /** Trodden out here (0..1), under something here, under blown salt here. */
  readonly worn: Field;
  readonly taken: Field;
  readonly buried: Field;
  /** The crust's own colour at a point: a ridge is made of it. */
  readonly crust: (p: Vec3) => Vec3;
}

/** One station along a crack: where the crest runs and how strong the ridge is, 0 = gone. */
interface Station {
  readonly p: Vec2;
  readonly k: number;
}

const between = (p: Vec2, q: Vec2, t: number): Vec2 => [
  p[0] + (q[0] - p[0]) * t,
  p[1] + (q[1] - p[1]) * t,
];

/** The stretches (0..1) of a line where more than half the ground's own face shows: one far strip a
 * crack ran straight on over the gravel and the blown salt that lay across it. */
export function shown(p: Vec2, q: Vec2, bare: (p: Vec2) => number): (readonly [number, number])[] {
  const n = Math.max(2, Math.ceil(dmath.hypot(q[0] - p[0], q[1] - p[1]) / 0.2));
  const over = Array.from({ length: n + 1 }, (_, i) => bare(between(p, q, i / n)) - 0.5);
  const out: (readonly [number, number])[] = [];
  let from = (over[0] ?? 0) > 0 ? 0 : undefined;
  for (let i = 0; i < n; i++) {
    const [a, c] = [over[i] ?? 0, over[i + 1] ?? 0];
    if (a > 0 === c > 0) continue;
    let t = (i + a / (a - c)) / n;
    if (bare(between(p, q, t)) === 0) {
      // A sharp edge of the cover lies elsewhere between the two: an end left under it has no width,
      // and a short stretch would vanish between two of them. So it ends on the side that shows.
      let hidden = t;
      t = (a > 0 ? i : i + 1) / n;
      for (let k = 0; k < 5; k++) {
        const middle = (t + hidden) / 2;
        if (bare(between(p, q, middle)) > 0.5) t = middle;
        else hidden = middle;
      }
    }
    if (from === undefined) from = t;
    else {
      out.push([from, t]);
      from = undefined;
    }
  }
  if (from !== undefined) out.push([from, 1]);
  return out;
}

/** The ridges as low two-sided roofs along the cracks; far (LOD1) one flat strip a run. */
export function ridges(ctx: BuildContext, g: RidgeGround): Mesh {
  const rng = ctx.rng.fork('cracks');
  const run = valueNoise(rng.fork('run'), { scale: 0.8, octaves: 2 });
  const sway = valueNoise(rng.fork('sway'), { scale: 0.55, octaves: 2 });
  const { x0, x1, y0, y1 } = g.plate;
  /** How much of the ground's own face shows at a point, 0..1. */
  const bare = ([x, y]: Vec2): number => {
    const at: Vec3 = [x, y, 0];
    return Math.max(0, 1 - 1.5 * g.worn(at)) * (1 - g.taken(at)) * (1 - g.buried(at));
  };
  const strength = ([x, y]: Vec2, grade: number): number => {
    const at: Vec3 = [x, y, 0];
    const edge = Math.min(x - x0, x1 - x, y - y0, y1 - y);
    return grade * bare([x, y]) * smooth(0.5, 1.4, edge) * smooth(-0.45, 0.15, run(at));
  };
  /** A station `t` of the way from `a` to `c`. */
  const station = (a: Station, c: Station, t: number, grade: number): Station => {
    if (t === 0) return a;
    if (t === 1) return c;
    const p = between(a.p, c.p, t);
    return { p, k: strength(p, grade) };
  };
  const b = new MeshBuilder();
  for (const [p, q] of cracks(rng, g.plate)) {
    const grade = rng.range(0.5, 1);
    const len = dmath.hypot(q[0] - p[0], q[1] - p[1]);
    if (len < 0.25) continue;
    const side: Vec2 = [-(q[1] - p[1]) / len, (q[0] - p[0]) / len];
    const n = ctx.lod === 0 ? Math.max(2, Math.round(len / 0.36)) : 1;
    const line = Array.from({ length: n + 1 }, (_, i): Station => {
      const t = i / n;
      const c: Vec2 = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
      // Corners stay put, so the ridges that meet there still meet.
      const off = ctx.lod === 0 ? 0.22 * sway([c[0], c[1], 3]) * dmath.sin(Math.PI * t) : 0;
      const at: Vec2 = [c[0] + side[0] * off, c[1] + side[1] * off];
      return { p: at, k: strength(at, grade) };
    });
    for (let i = 0; i < n; i++) {
      const [a, c] = [line[i], line[i + 1]];
      if (a && c && Math.max(a.k, c.k) > ctx.pick([0.1, 0.5, 1]))
        if (ctx.lod === 0) roof(b, a, c, side, g, false);
        else
          for (const [from, to] of shown(a.p, c.p, bare))
            roof(b, station(a, c, from, grade), station(a, c, to, grade), side, g, true);
    }
  }
  return b.build();
}

/** One stretch of ridge between two stations: both slopes, or the far mesh's flat strip. */
function roof(
  b: MeshBuilder,
  a: Station,
  c: Station,
  side: Vec2,
  g: RidgeGround,
  far: boolean,
): void {
  const rect = stripRect('concrete');
  const len = dmath.hypot(c.p[0] - a.p[0], c.p[1] - a.p[1]);
  const foot = (e: Station, s: number): Vec3 => {
    const w = s * RIDGE.half * (0.35 + 0.65 * e.k) * (e.k > 0.02 ? 1 : 0);
    return [e.p[0] + side[0] * w, e.p[1] + side[1] * w, far ? 0.012 : 0.001];
  };
  const top = (e: Station): Vec3 => [e.p[0], e.p[1], 0.001 + RIDGE.high * e.k];
  const lit = (p: Vec3, k: number): Vec3 => {
    const own = g.crust([p[0], p[1], 0]);
    const s = 1 + (CREST - 1) * k;
    return [own[0] * s, own[1] * s, own[2] * s];
  };
  const face = (corners: readonly Vec3[], n: Vec3, crest: readonly number[]): void => {
    // Where the ridge has died out its corners meet: a triangle, not a quad with no width.
    const ids = corners.flatMap((p, j) => {
      const before = corners[(j + corners.length - 1) % corners.length] ?? p;
      if (dmath.hypot(...sub(p, before)) < 1e-4) return [];
      const uv: Vec2 = [
        rect.u0 + (j === 1 || j === 2 ? len : 0) / rect.metres,
        rect.v0 + (j < 2 ? 0.2 : 0.5) * (rect.v1 - rect.v0),
      ];
      return [b.vertex({ p, n, uv, color: lit(p, crest[j] ?? 0) })];
    });
    for (let j = 1; j + 1 < ids.length; j++) b.tri(ids[0] ?? 0, ids[j] ?? 0, ids[j + 1] ?? 0);
  };
  if (far) {
    face([foot(a, -0.8), foot(c, -0.8), foot(c, 0.8), foot(a, 0.8)], [0, 0, 1], [1, 1, 1, 1]);
    return;
  }
  // The slopes' own lean, a little steepened: at 4 cm over 20 the light has little else to say.
  const lean = 0.42 * Math.max(a.k, c.k);
  const up = Math.sqrt(1 - lean * lean);
  face(
    [foot(a, -1), foot(c, -1), top(c), top(a)],
    [-side[0] * lean, -side[1] * lean, up],
    [0, 0, 1, 1],
  );
  face(
    [foot(c, 1), foot(a, 1), top(a), top(c)],
    [side[0] * lean, side[1] * lean, up],
    [0, 0, 1, 1],
  );
}
