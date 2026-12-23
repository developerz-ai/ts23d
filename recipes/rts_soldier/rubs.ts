// Edges rubbed bare. A low-poly plate has no vertices where it is really worn, so paint in its
// corners cannot show it: here a strip is laid along the edge itself, on both of its faces, bare on
// the edge and thinning out towards the plate's own colour at a ragged line. Where: the caller says which
// edges meet the ground, a wall or a hand.

import {
  add,
  cross,
  dmath,
  dot,
  length,
  type Mesh,
  MeshBuilder,
  merge,
  normalize,
  type Rng,
  scale,
  sub,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';

export interface RubOptions {
  /** How hard a point of an edge is used, 0..1, by its place, the edge's direction and the way it
   *  faces (the mean of its two faces). */
  readonly use: (p: Vec3, along: Vec3, out: Vec3) => number;
  /** Bare material. */
  readonly color: Vec3;
  /** How far the wear reaches from the edge at most, metres. */
  readonly depth: number;
  /** Mean length of one step of the ragged line, metres. */
  readonly step: number;
  /** Only edges that turn by this much, degrees, from and to (default 12 to 180). */
  readonly turn?: readonly [number, number];
}

/** How far the strip lies off the face: under anything a gap check measures, over z-fighting. */
const LIFT = 0.0006;
/** How bare the ragged line itself still is, 0..1: enough to end the scuff, too little to cut it out. */
const RIM = 0.4;

interface Side {
  readonly a: number;
  readonly b: number;
  readonly c: number;
  readonly n: Vec3;
}

/** `m` with the strips laid on it. */
export function rubbed(m: Mesh, rng: Rng, o: RubOptions): Mesh {
  const at = (v: number): Vec3 => [
    m.positions[v * 3] ?? 0,
    m.positions[v * 3 + 1] ?? 0,
    m.positions[v * 3 + 2] ?? 0,
  ];
  const of = (a: Float32Array, v: number): Vec3 => [
    a[v * 3] ?? 0,
    a[v * 3 + 1] ?? 0,
    a[v * 3 + 2] ?? 0,
  ];
  const key = (p: Vec3): string => p.map((c) => Math.round(c * 1e4)).join();
  const edges = new Map<string, Side[]>();
  for (let t = 0; t < m.indices.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const [a = 0, b = 0, c = 0] = [0, 1, 2].map((i) => m.indices[t + ((k + i) % 3)] ?? 0);
      const face = cross(sub(at(b), at(a)), sub(at(c), at(a)));
      if (length(face) < 1e-10) continue;
      const id = [key(at(a)), key(at(b))].sort().join('|');
      edges.set(id, [...(edges.get(id) ?? []), { a, b, c, n: normalize(face) }]);
    }
  const out = new MeshBuilder();
  const [least, most] = (o.turn ?? [12, 180]).map((d) => dmath.cos((d * Math.PI) / 180));
  for (const sides of edges.values()) {
    const [one, two] = sides;
    if (!one || !two || sides.length !== 2) continue;
    const turn = dot(one.n, two.n);
    if (turn > (least ?? 1) || turn < (most ?? -1)) continue;
    const [p, q] = [at(one.a), at(one.b)];
    // An edge that stands out: the other face falls away behind this one.
    if (dot(one.n, sub(at(two.c), p)) > -1e-6) continue;
    const along = sub(q, p);
    const n = Math.max(2, Math.round(length(along) / o.step));
    const way = normalize(along);
    const face = normalize(add(one.n, two.n));
    if (![0, 0.5, 1].some((t) => o.use(add(p, scale(along, t)), way, face) > 0)) continue;
    // One ragged line for both faces, its steps uneven, deep and shallow by turns: a scuff is a few
    // long tears, not a row of teeth.
    let deep = rng.next();
    const line = Array.from({ length: n + 1 }, (_, i) => {
      const t = i === 0 || i === n ? i / n : (i + rng.range(-0.38, 0.38)) / n;
      deep = 0.45 * deep + 0.55 * rng.next();
      const worn = (deep - 0.3) / 0.5;
      const use = o.use(add(p, scale(along, t)), way, face);
      return { t, want: o.depth * use * Math.max(0, Math.min(1, worn)) };
    });
    strip(one, line);
    strip(two, line.map(({ t, want }) => ({ t: 1 - t, want })).reverse());
  }
  function strip(s: Side, line: readonly { t: number; want: number }[]): void {
    const [p, q, r] = [at(s.a), at(s.b), at(s.c)];
    const e = sub(q, p);
    const dir = normalize(e);
    const foot = dot(sub(r, p), dir) / length(e);
    const up = sub(sub(r, p), scale(dir, foot * length(e)));
    const high = length(up);
    const inward = normalize(up);
    const uv = (v: number): Vec2 => [m.uvs[v * 2] ?? 0, m.uvs[v * 2 + 1] ?? 0];
    const row = line.map(({ t, want }) => {
      // Inside the face: its two other sides come down to the edge's ends.
      const room =
        high * Math.min(t / Math.max(foot, 1e-6), (1 - t) / Math.max(1 - foot, 1e-6), 1) * 0.9;
      const d = Math.min(want, Math.max(0, room));
      const share = d / high;
      const [wa, wb] = [1 - t, t];
      const blend = (a: Float32Array, w: number): Vec3 =>
        add(
          add(scale(of(a, s.a), wa * (1 - w)), scale(of(a, s.b), wb * (1 - w))),
          scale(of(a, s.c), w),
        );
      const [ua, ub, uc] = [uv(s.a), uv(s.b), uv(s.c)];
      const tex = (w: number): Vec2 => [
        (ua[0] * wa + ub[0] * wb) * (1 - w) + uc[0] * w,
        (ua[1] * wa + ub[1] * wb) * (1 - w) + uc[1] * w,
      ];
      const on = add(add(p, scale(e, t)), scale(s.n, LIFT));
      const normal = normalize(blend(m.normals, 0));
      return {
        d,
        edge: out.vertex({ p: on, n: normal, uv: tex(0), color: o.color }),
        rim: out.vertex({
          p: add(on, scale(inward, d)),
          n: normal,
          uv: tex(share),
          color: add(scale(blend(m.colors, share), 1 - RIM), scale(o.color, RIM)),
        }),
      };
    });
    for (let i = 1; i < row.length; i++) {
      const [x, y] = [row[i - 1], row[i]];
      if (!x || !y) continue;
      if (y.d > 1e-4) out.tri(x.edge, y.edge, y.rim);
      if (x.d > 1e-4) out.tri(x.edge, y.d > 1e-4 ? y.rim : y.edge, x.rim);
    }
  }
  const strips = out.build();
  return strips.indices.length ? merge([m, strips]) : m;
}
