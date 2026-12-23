// The six-sided roof in split shingles: near, every course is a shallow wedge standing 12 mm proud
// at its butt, broken into runs with their own tone; at LOD1 two courses a row, no butts; far,
// three rows a side. One strip band pulled over a whole side smeared the shingles into wedges
// running to the apex.

import {
  defineMaterial,
  dmath,
  type Lod,
  type Mesh,
  MeshBuilder,
  mappedOnto,
  type Rng,
  stripRect,
  type Vec3,
} from '@developerz.ai/ts23d';

/** Shingles 0.2 m to the weather, four courses to the strip. */
const COURSE = 0.2;
const BAND = 4;

const SPLIT = {
  kind: 'slate',
  roughness: 0.88,
  params: { course: COURSE, length: 0.14, gap: 0.006, thick: 0.012, variation: 0.35 },
  description: 'Split wooden shingles (vertex colour = wood): 0.2 m courses, random narrow widths.',
} as const;

export const SHINGLES = defineMaterial({
  ...SPLIT,
  id: 'water_tower_shingles',
  scaleMetres: BAND * COURSE,
});

/** The far roof's rows are 1.3 m tall: more courses to the strip, so they keep their size. */
const FAR_BAND = 12;
export const SHINGLES_FAR = defineMaterial({
  ...SPLIT,
  id: 'water_tower_shingles_far',
  scaleMetres: FAR_BAND * COURSE,
});

export interface Side {
  /** Eave corners, left to right seen from outside, and the apex. */
  readonly a: Vec3;
  readonly b: Vec3;
  readonly apex: Vec3;
}

const lerp = (p: Vec3, q: Vec3, t: number): Vec3 => [
  p[0] + (q[0] - p[0]) * t,
  p[1] + (q[1] - p[1]) * t,
  p[2] + (q[2] - p[2]) * t,
];
const lift = (p: Vec3, n: Vec3, h: number): Vec3 => [
  p[0] + n[0] * h,
  p[1] + n[1] * h,
  p[2] + n[2] * h,
];

/** The courses of one side, laid on its plane. */
export function shingleSide(rng: Rng, s: Side, lod: Lod, color: Vec3): Mesh {
  const b = new MeshBuilder();
  const strip = lod === 2 ? SHINGLES_FAR : SHINGLES;
  const r = stripRect(strip);
  const mid = lerp(s.a, s.b, 0.5);
  const fall = dmath.hypot(s.apex[0] - mid[0], s.apex[1] - mid[1], s.apex[2] - mid[2]);
  const eave = dmath.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
  const run = dmath.hypot(s.apex[0] - mid[0], s.apex[1] - mid[1]);
  const out: Vec3 = [(mid[0] - s.apex[0]) / run, (mid[1] - s.apex[1]) / run, 0];
  // Unit normal of the side: up, tipped outward by its slope.
  const n: Vec3 = [
    (out[0] * (s.apex[2] - mid[2])) / fall,
    (out[1] * (s.apex[2] - mid[2])) / fall,
    run / fall,
  ];
  const rows = lod === 2 ? 3 : Math.round(fall / (lod === 0 ? COURSE : 2 * COURSE));
  // Far, a row is six or seven courses, never a part of one: they meet where near courses do.
  const courses = Math.round(fall / COURSE);
  const join = (k: number): number =>
    lod === 2 ? Math.round((k * courses) / rows) / courses : k / rows;
  const proud = lod === 0 ? 0.012 : 0;
  for (let k = 0; k < rows; k++) {
    const [t0, t1] = [join(k), join(k + 1)];
    const [la, lb] = [lerp(s.a, s.apex, t0), lerp(s.b, s.apex, t0)];
    const [ua, ub] = [lerp(s.a, s.apex, t1), lerp(s.b, s.apex, t1)];
    const width = eave * (1 - t0);
    const runs = lod === 0 ? Math.max(1, Math.round(width / 1.4)) : 1;
    // The strip's middle courses: its first and last are half smear.
    const v0 = lod === 0 ? (1 + (k % 2)) / BAND : 1 / 4;
    const v1 = v0 + ([1 / BAND, 2 / BAND, ((t1 - t0) * courses) / FAR_BAND] as const)[lod];
    const shift = rng.range(0, 4);
    const v = (f: number): number => r.v0 + f * (r.v1 - r.v0);
    for (let i = 0; i < runs; i++) {
      const [f0, f1] = [i / runs, (i + 1) / runs];
      const tone = lod === 2 ? 1 : rng.range(0.82, 1.16);
      const c: Vec3 = [color[0] * tone, color[1] * tone, color[2] * tone];
      // U in metres from the side's centre line, so gaps run straight up the fall.
      const u = (f: number, w: number): number =>
        r.u0 + ((shift + (f - 0.5) * w) / r.metres) * (r.u1 - r.u0);
      const w1 = eave * (1 - t1);
      const vert = (p: Vec3, uu: number, vv: number, nn: Vec3): number =>
        b.vertex({ p, n: nn, uv: [uu, vv], color: c });
      const [p0, p1] = [lift(lerp(la, lb, f0), n, proud), lift(lerp(la, lb, f1), n, proud)];
      const [q0, q1] = [lerp(ua, ub, f0), lerp(ua, ub, f1)];
      const top = [
        vert(p0, u(f0, width), v(v0), n),
        vert(p1, u(f1, width), v(v0), n),
        vert(q1, u(f1, w1), v(v1), n),
      ] as const;
      b.tri(...top);
      if (k + 1 < rows) b.tri(top[0], top[2], vert(q0, u(f0, w1), v(v1), n));
      if (proud === 0) continue;
      // The butt: a dark 12 mm step down to the course below (over the eave board on the first).
      const [d0, d1] = [lift(p0, n, -proud - 0.004), lift(p1, n, -proud - 0.004)];
      const foot = v(v0 + 0.01);
      const down = [
        vert(d0, u(f0, width), foot, out),
        vert(d1, u(f1, width), foot, out),
        vert(p1, u(f1, width), v(v0 + 0.03), out),
        vert(p0, u(f0, width), v(v0 + 0.03), out),
      ] as const;
      b.quad(...down);
    }
  }
  return mappedOnto(b.build(), strip);
}
