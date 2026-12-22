// The asteroid's body as one distance field: a rubble pile's lumps, broken along the fracture
// network into blocks that stand proud of each other with open cracks between, chipped by flat
// fractures, struck by craters (a bowl with a raised rim), and opened into pockets where the crystals grow.

import { type BuildContext, dmath, type Field, type Vec3, valueNoise } from '@developerz.ai/ts23d';
import { FractureNetwork } from './fractures.ts';

export type V = [number, number, number];

export const step = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const len = (x: number, y: number, z: number): number => Math.sqrt(x * x + y * y + z * z);
export const norm = (v: Vec3): V => {
  const l = len(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
/** `a` + `b` × `k`. */
export const along = (a: Vec3, b: Vec3, k: number): V => [
  a[0] + b[0] * k,
  a[1] + b[1] * k,
  a[2] + b[2] * k,
];
const smin = (a: number, b: number, k: number): number => {
  const h = Math.max(0, Math.min(1, 0.5 + (0.5 * (b - a)) / k));
  return b + (a - b) * h - k * h * (1 - h);
};
const smax = (a: number, b: number, k: number): number => -smin(-a, -b, k);
const ellipsoid = (p: Vec3, c: Vec3, r: Vec3): number => {
  const [x, y, z] = [(p[0] - c[0]) / r[0], (p[1] - c[1]) / r[1], (p[2] - c[2]) / r[2]];
  const k0 = len(x, y, z);
  const k1 = len(x / r[0], y / r[1], z / r[2]);
  return k1 === 0 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1;
};

export interface Crater {
  /** Where it struck, the surface normal there, and its radius at the rim, m. */
  readonly at: V;
  readonly n: V;
  readonly r: number;
}

/** A pocket in a filled fracture where crystals grow. */
export interface Pocket {
  readonly at: V;
  readonly n: V;
  /** Along the crack. */
  readonly t: V;
}

export interface Body {
  readonly field: Field;
  readonly cracks: FractureNetwork;
  readonly craters: readonly Crater[];
  readonly pockets: readonly Pocket[];
  readonly gradient: (p: Vec3) => V;
  /** Surface point along a ray from the core. */
  readonly surface: (dir: Vec3) => V;
  /** Half-extent of the body's bounds per axis, m. */
  readonly extent: V;
}

/** Depth under the old ground and rim height of a crater, as shares of its radius: a third of its
 * width from rim to floor, on the fresh side of what small bodies show (0.1–0.3), so it reads. */
const BOWL = 0.5;
const RIM = 0.17;

/** Height (m) a crater adds at distance `rho` from its axis: bowl, rim, and ejecta thinning out. */
const profile = (rho: number, r: number): number => {
  const u = rho / r;
  if (u < 1) return r * (-BOWL + (BOWL + RIM) * u * u * (0.55 + 0.45 * u * u));
  return u < 2.2 ? r * RIM * (1 / (u * u * u * u) - 0.043) : 0;
};

/** The body's field. Every draw comes from forks of `ctx.rng`, identical at every LOD. */
export function bodyOf(ctx: BuildContext, size: V, lens: Vec3): Body {
  const rng = ctx.rng.fork('shape');
  const big = valueNoise(rng.fork('big'), { scale: 3.2, octaves: 3 });
  const pits = valueNoise(rng.fork('pits'), { scale: 0.7, octaves: 2 });
  const fine = valueNoise(rng.fork('fine'), { scale: 0.32, octaves: 2 });
  const grain = ctx.lod === 0 ? 0.03 : 0;
  // Lobes scale with the body, so an elongated variant stays elongated.
  const lobes = Array.from({ length: 3 }, () => ({
    c: [
      rng.range(-0.5, 0.5) * size[0],
      rng.range(-0.45, 0.45) * size[1],
      rng.range(-0.2, 0.32) * size[2],
    ] as V,
    r: [
      rng.range(0.38, 0.56) * size[0],
      rng.range(0.42, 0.6) * size[1],
      rng.range(0.47, 0.7) * size[2],
    ] as V,
  }));
  const extent = [0, 1, 2].map(
    (k) => Math.max(size[k] ?? 0, ...lobes.map((l) => Math.abs(l.c[k] ?? 0) + (l.r[k] ?? 0))) + 1.1,
  ) as V;
  const cracks = new FractureNetwork(rng.fork('cracks'), {
    cell: 2.3,
    fill: 0.4,
    reach: Math.max(...extent),
  });
  // Every block's skin is itself broken into flat facets the size of a desk, finer than which the mesh
  // cannot follow: without them the rock between two cracks was smooth clay.
  const breaks = new FractureNetwork(rng.fork('breaks'), {
    cell: 0.95,
    fill: 0,
    reach: Math.max(...extent),
  });
  const facet = (p: Vec3): number => breaks.facet(p, 0.54, 0.3);
  // Flat breaks: half-spaces that take corners off the lumps.
  const chips = Array.from({ length: 16 }, () => {
    const a = rng.range(0, Math.PI * 2);
    const up = rng.range(-0.6, 0.95);
    const flat = Math.sqrt(1 - up * up);
    const m: V = [dmath.cos(a) * flat, dmath.sin(a) * flat, up];
    const reach = Math.abs(m[0]) * size[0] + Math.abs(m[1]) * size[1] + Math.abs(m[2]) * size[2];
    return { m, c: reach * rng.range(0.7, 0.88) };
  });
  const lump = (p: Vec3): number => {
    let d = ellipsoid(p, [0, 0, 0], size);
    for (const l of lobes) d = smin(d, ellipsoid(p, l.c, l.r), 0.9);
    d += 0.42 * big(p);
    for (const c of chips) d = smax(d, dot(p, c.m) - c.c, 0.05);
    return d;
  };
  // Far LODs have no cell to spare for facets.
  const broke = (p: Vec3): number => (ctx.lod === 0 ? facet(p) + grain * fine(p) : 0);
  const broken = (p: Vec3): number => {
    const d = lump(p);
    // Far from the skin the network does not matter, and the field is asked there most.
    if (d > 0.9 || d < -0.9) return d;
    cracks.seek(p);
    const [a, b, gap] = [cracks.block, cracks.next, cracks.gap];
    // Each block stands up to 16 cm proud or shy, the two levels meeting over 12 cm at the crack.
    const level = (q: number): number => 0.32 * (cracks.draw(q, 1) - 0.5);
    // A step or a groove narrower than a mesh cell (0.22 m) comes out as a row of scallops.
    const own = 0.5 + 0.5 * step(0, 0.22, gap);
    const open = cracks.filled(a, b) ? 0 : 0.14 * dmath.exp(-(gap * gap) / 0.03);
    return d - (level(a) * own + level(b) * (1 - own)) + open + 0.05 * pits(p) + broke(p);
  };
  const gradOf =
    (f: Field, e: number) =>
    (p: Vec3): V =>
      norm([
        f([p[0] + e, p[1], p[2]]) - f([p[0] - e, p[1], p[2]]),
        f([p[0], p[1] + e, p[2]]) - f([p[0], p[1] - e, p[2]]),
        f([p[0], p[1], p[2] + e]) - f([p[0], p[1], p[2] - e]),
      ]);
  const surfaceOf =
    (f: Field) =>
    (dir: Vec3): V => {
      const d = norm(dir);
      let [lo, hi] = [0, 16];
      for (let i = 0; i < 32; i++) {
        const t = (lo + hi) / 2;
        if (f([d[0] * t, d[1] * t, d[2] * t]) < 0) lo = t;
        else hi = t;
      }
      return [d[0] * lo, d[1] * lo, d[2] * lo];
    };
  // Struck in order: one basin turned toward the hero camera and lit across, one on top, one behind,
  // then ever smaller ones anywhere.
  const onLump = surfaceOf(lump);
  const turn = norm(cross(lens, [0, 0, 1]));
  const basins: V[] = [
    norm(along(along(lens, turn, 0.32), [0, 0, 1], 0.3)),
    norm(along([0, 0, 1], turn, rng.range(-0.7, 0.7))),
    norm(along([-lens[0], -lens[1], 0.2], turn, rng.range(-0.6, 0.6))),
  ];
  const scale = Math.min(size[1], size[2]) / 3;
  const craters = Array.from({ length: 13 }, (_, i): Crater => {
    const a = rng.range(0, Math.PI * 2);
    const up = rng.range(-0.55, 0.9);
    const flat = Math.sqrt(1 - up * up);
    const at = onLump(basins[i] ?? [dmath.cos(a) * flat, dmath.sin(a) * flat, up]);
    const r = [1.75, 1.45, 1.6][i] ?? 1.05 * dmath.pow(0.88, i - 3) * rng.range(0.8, 1.15);
    return { at, n: gradOf(lump, 0.5)(at), r: r * scale };
  });
  const wobble = valueNoise(rng.fork('rims'), { scale: 1.1, octaves: 2 });
  // The impact ground the blocks inside the bowl down: only the old surface round it stays stepped.
  const struck = (p: Vec3): number => {
    let calm = 0;
    for (const c of craters.slice(0, 3)) {
      const u = len(p[0] - c.at[0], p[1] - c.at[1], p[2] - c.at[2]) / c.r;
      calm = Math.max(calm, 1 - step(0.8, 1.25, u));
    }
    // Shattered less in the bowl than round it.
    const smooth = calm > 0 ? lump(p) + 0.05 * pits(p) + 0.6 * broke(p) : 0;
    let d = calm < 1 ? broken(p) : 0;
    d += (smooth - d) * calm;
    for (const c of craters) {
      const q: V = [p[0] - c.at[0], p[1] - c.at[1], p[2] - c.at[2]];
      if (dot(q, q) > c.r * c.r * 8) continue;
      const ax = dot(q, c.n);
      const near = 1 - step(c.r * 0.9, c.r * 1.7, Math.abs(ax));
      if (near <= 0) continue;
      const rho = Math.sqrt(Math.max(0, dot(q, q) - ax * ax)) * (1 + 0.1 * wobble(p));
      d -= profile(rho, c.r) * near;
    }
    return d;
  };
  const pockets = pocketsOn(rng.fork('pockets'), surfaceOf(struck), gradOf(struck, 0.35), cracks, {
    craters,
    lens,
  });
  const field: Field = (p) => {
    let d = struck(p);
    for (const k of pockets) {
      const q: V = [p[0] - k.at[0], p[1] - k.at[1], p[2] - k.at[2]];
      if (dot(q, q) > 4) continue;
      // A gash along the crack: 2 m long, 0.9 m wide, half a metre deep.
      const [u, w] = [dot(q, k.t) / 1.05, dot(q, k.n) / 0.55];
      const side = dot(q, cross(k.n, k.t)) / 0.46;
      d = smax(d, (1 - len(u, side, w)) * 0.5, 0.12);
    }
    return d;
  };
  return {
    field,
    cracks,
    craters,
    pockets,
    gradient: gradOf(field, 0.05),
    surface: surfaceOf(field),
    extent,
  };
}

/** Four pockets on filled cracks, on the upper half, clear of the basins and of each other; the
 * first where the hero camera sees it from the side. */
function pocketsOn(
  rng: { range: (a: number, b: number) => number },
  surface: (dir: Vec3) => V,
  gradient: (p: Vec3) => V,
  cracks: FractureNetwork,
  o: { readonly craters: readonly Crater[]; readonly lens: Vec3 },
): Pocket[] {
  const tries = Array.from({ length: 260 }, () => {
    const a = rng.range(0, Math.PI * 2);
    const up = rng.range(0.02, 0.85);
    const flat = Math.sqrt(1 - up * up);
    const at = surface([dmath.cos(a) * flat, dmath.sin(a) * flat, up]);
    cracks.seek(at);
    const clear = o.craters.every(
      (c) => len(at[0] - c.at[0], at[1] - c.at[1], at[2] - c.at[2]) > c.r * 1.15,
    );
    const ok = clear && cracks.filled(cracks.block, cracks.next);
    return { at, a: cracks.block, b: cracks.next, miss: ok ? cracks.gap : 9 };
  });
  const out: Pocket[] = [];
  for (let k = 0; k < 4; k++) {
    let [best, found] = [Infinity, tries[0]];
    for (const t of tries) {
      if (out.some((p) => len(p.at[0] - t.at[0], p.at[1] - t.at[1], p.at[2] - t.at[2]) < 3.2))
        continue;
      const facing = dot(norm(t.at), o.lens);
      const score = t.miss + (k === 0 ? 2.5 * Math.abs(facing - 0.62) : 0);
      if (score < best) [best, found] = [score, t];
    }
    if (!found) break;
    const at = found.at;
    const n = gradient(at);
    const e = 0.15;
    const side = (p: Vec3): number => cracks.side(p, found.a, found.b);
    const face = norm([
      side([at[0] + e, at[1], at[2]]) - side([at[0] - e, at[1], at[2]]),
      side([at[0], at[1] + e, at[2]]) - side([at[0], at[1] - e, at[2]]),
      side([at[0], at[1], at[2] + e]) - side([at[0], at[1], at[2] - e]),
    ]);
    out.push({ at, n, t: norm(cross(n, face)) });
  }
  return out;
}
