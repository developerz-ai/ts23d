// Cards for thin leaves: a `Cards` buffer that a plant fills with bent blades, folded leaves and
// quads, all one-sided (a cutout surface is double-sided). Normals lean toward the sky and out of the
// plant by `soft`, so a tuft shades as one rounded mass instead of a flicker of facets.
// `settle` grows a plant near its published size from any seed; `fitted` scales it the rest of the way
// and stands it exactly on z = 0.

import {
  boundsOf,
  dmath,
  type Mesh,
  MeshBuilder,
  mappedOnto,
  type Rng,
  type StripId,
  Ts23dError,
  type Vec3,
} from '@developerz.ai/ts23d';

export const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [
  a[0] + b[0] * k,
  a[1] + b[1] * k,
  a[2] + b[2] * k,
];
export const sub = (a: Vec3, b: Vec3): Vec3 => add(a, b, -1);
export const mul = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
export const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => add(mul(a, 1 - t), b, t);
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const unit = (a: Vec3): Vec3 => mul(a, 1 / (dmath.hypot(a[0], a[1], a[2]) || 1));

type Uv = readonly [number, number];
/** One cross-line of a blade: its middle, the unit direction across it, its width, how far along. */
export interface Rib {
  readonly at: Vec3;
  readonly across: Vec3;
  readonly width: number;
  readonly along: number;
}

export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const flat = (a: Vec3): Vec3 => unit([a[0], a[1], 0]);

export interface LeafCard {
  readonly root: Vec3;
  readonly tip: Vec3;
  readonly half: Vec3;
  readonly lift: Vec3;
  readonly uv: (along: number, across: number) => Uv;
  readonly dark: Vec3;
  readonly light: Vec3;
}

export class Cards {
  private readonly mb = new MeshBuilder();
  private readonly at: Vec3[] = [];
  private readonly normals: Vec3[] = [];
  private readonly soft: number;
  /** Where the plant's mass sits: normals lean away from it. */
  private readonly heart: Vec3;

  constructor(soft: number, heart: Vec3 = [0, 0, 0]) {
    this.soft = soft;
    this.heart = heart;
  }

  /**
   * The front of a leaf at `p`: the side a walker sees, out of the plant and a little down on it, so
   * the near half of a plant never shows him its dark backs (glTF turns a back's normal round).
   * Asked once per leaf: a leaf that changed sides half-way would shade black past the change.
   */
  front(p: Vec3, facing: Vec3): 1 | -1 {
    const away = flat(sub(p, this.heart));
    return dot(facing, [away[0] * 0.8, away[1] * 0.8, 0.6]) < 0 ? -1 : 1;
  }

  /** One vertex; `n` is its leaf's front. The normal leans up and out of the plant by `soft`. */
  vertex(p: Vec3, n: Vec3, uv: Uv, color: Vec3): number {
    const away = flat(sub(p, this.heart));
    const lean = unit([away[0] * 0.6, away[1] * 0.6, 0.8]);
    const soft = unit(add(mul(n, 1 - this.soft), lean, this.soft));
    this.at.push(p);
    this.normals.push(soft);
    return this.mb.vertex({ p, n: soft, uv, color });
  }

  /** A triangle wound to agree with its vertices' normals. */
  tri(a: number, b: number, c: number): void {
    const [p, q, r] = [a, b, c].map((i) => this.at[i] ?? this.heart);
    if (!p || !q || !r) return;
    const n = [a, b, c].reduce((t: Vec3, i) => add(t, this.normals[i] ?? [0, 0, 0]), [0, 0, 0]);
    if (dot(cross(sub(q, p), sub(r, p)), n) >= 0) this.mb.tri(a, b, c);
    else this.mb.tri(a, c, b);
  }

  private facing(p: Vec3, n: Vec3): Vec3 {
    return mul(unit(n), this.front(p, n));
  }

  /** A pointed scale: base, widest line, tip. Two triangles. */
  kite(
    base: Vec3,
    mid: Vec3,
    tip: Vec3,
    half: Vec3,
    uv: (along: number, across: number) => Uv,
    color: Vec3,
  ): void {
    const n = this.facing(mid, cross(half, sub(tip, base)));
    const a = this.vertex(base, n, uv(0.35, 0.5), mul(color, 0.7));
    const l = this.vertex(sub(mid, half), n, uv(0.5, 0.05), color);
    const r = this.vertex(add(mid, half), n, uv(0.5, 0.95), color);
    const b = this.vertex(tip, n, uv(0.72, 0.5), color);
    this.tri(a, r, l);
    this.tri(l, r, b);
  }

  /** A flat blade bent through `ribs`; a last rib of zero width closes it to a point. */
  blade(
    ribs: readonly Rib[],
    uv: (along: number, across: number) => Uv,
    color: (along: number) => Vec3,
  ): void {
    let prev: readonly number[] = [];
    const normals = ribs.map((r, i) => {
      const a = ribs[Math.max(0, i - 1)] ?? r;
      const b = ribs[Math.min(ribs.length - 1, i + 1)] ?? r;
      return unit(cross(r.across, sub(b.at, a.at)));
    });
    const mid = Math.floor(ribs.length / 2);
    const side = this.front(ribs[mid]?.at ?? this.heart, normals[mid] ?? [0, 0, 1]);
    ribs.forEach((r, i) => {
      const facing = mul(normals[i] ?? [0, 0, 1], side);
      const c = color(r.along);
      const row =
        r.width <= 1e-6
          ? [this.vertex(r.at, facing, uv(r.along, 0.5), c)]
          : [-0.5, 0.5].map((s) =>
              this.vertex(add(r.at, r.across, s * r.width), facing, uv(r.along, s + 0.5), c),
            );
      const [p0 = 0, p1 = 0] = prev;
      const [q0 = 0, q1 = q0] = row;
      if (i > 0) {
        this.tri(p0, p1, q1);
        if (row.length > 1) this.tri(p0, q1, q0);
      }
      prev = row;
    });
  }

  /** A leaf creased along its midrib: root, tip, `half` out to one edge, `lift` raising the edges. */
  leaf(o: LeafCard): void {
    const along = sub(o.tip, o.root);
    const side = this.front(lerp(o.root, o.tip, 0.5), cross(o.half, along));
    const row = (p: Vec3, t: number, c: Vec3): readonly [number, number, number] => {
      const put = (q: Vec3, over: Vec3, x: number): number =>
        this.vertex(q, mul(unit(cross(over, along)), side), o.uv(t, x), c);
      return [
        put(add(sub(p, o.half), o.lift), sub(o.half, o.lift), 0),
        put(p, o.half, 0.5),
        put(add(add(p, o.half), o.lift), add(o.half, o.lift), 1),
      ];
    };
    const [a, b, c] = row(o.root, 0, o.dark);
    const [d, e, f] = row(o.tip, 1, o.light);
    this.tri(a, b, e);
    this.tri(a, e, d);
    this.tri(b, c, f);
    this.tri(b, f, e);
  }

  /** A quad from its corner `o` along `u` and `v`. */
  quad(o: Vec3, u: Vec3, v: Vec3, uv: (x: number, y: number) => Uv, low: Vec3, high: Vec3): void {
    const n = this.facing(add(o, add(u, v), 0.5), cross(u, v));
    const at = (x: number, y: number): number =>
      this.vertex(add(add(o, u, x), v, y), n, uv(x, y), y ? high : low);
    const [a, b, c, d] = [at(0, 0), at(1, 0), at(1, 1), at(0, 1)];
    this.tri(a, b, c);
    this.tri(a, c, d);
  }

  build(strip?: StripId): Mesh {
    const m = this.mb.build();
    return strip ? mappedOnto(m, strip) : m;
  }
}

/** Furthest a plant may be scaled along one axis to its declared size. */
const MAX_FIT = 0.1;

/** Per-axis factors that bring `m` to `size` (length, width, height), its lowest point to z = 0. */
export interface Fit {
  readonly scale: Vec3;
  readonly shift: Vec3;
}
export function fitOf(meshes: readonly Mesh[], size: Vec3): Fit {
  const bs = meshes.filter((m) => m.positions.length > 0).map(boundsOf);
  const lo = [0, 1, 2].map((k) => Math.min(...bs.map((b) => b.min[k] ?? 0)));
  const hi = [0, 1, 2].map((k) => Math.max(...bs.map((b) => b.max[k] ?? 0)));
  const s = [0, 1, 2].map((k) => (size[k] ?? 1) / Math.max(1e-6, (hi[k] ?? 0) - (lo[k] ?? 0)));
  const [sx = 1, sy = 1, sz = 1] = s;
  // More than this and the leaves themselves are stretched off their published proportions.
  if (s.some((k) => Math.abs(k - 1) > MAX_FIT))
    throw new Ts23dError('T3D_RECIPE_INVALID', {
      cause: `the plant grew to ${lo.map((v, k) => ((hi[k] ?? 0) - v).toFixed(2)).join(' × ')} m but declares ${size.join(' × ')} m`,
      fix: 'change its lengths, lean or arch until the two agree within 10%, or declare the grown size',
    });
  return {
    scale: [sx, sy, sz],
    // The plant stays centred on its crown (x, y about the origin); only its foot is grounded.
    shift: [0, 0, -(lo[2] ?? 0) * sz],
  };
}
/** Plants a seed may grow before giving up: at worst about half of them miss their size. */
const TRIES = 40;

/**
 * Grows a plant on the stream `name` and, while it misses `size` by more than `fitOf` allows, again on
 * the next stream, `TRIES` in all; if none fits, the last `fitOf` error stops the build. `rng` is the
 * stream that fitted.
 */
export function settle<T extends { readonly meshes: readonly Mesh[] }>(
  rng: Rng,
  name: string,
  size: Vec3,
  grow: (rng: Rng) => T,
): T & { readonly fit: Fit; readonly rng: Rng } {
  for (let k = 0; ; k++) {
    const stream = rng.fork(k === 0 ? name : `${name}_${k}`);
    const plant = grow(stream);
    try {
      return { ...plant, fit: fitOf(plant.meshes, size), rng: stream };
    } catch (e) {
      if (k + 1 >= TRIES) throw e;
    }
  }
}
export function fitted(m: Mesh, f: Fit): Mesh {
  const positions = new Float32Array(m.positions);
  for (let i = 0; i < positions.length; i++)
    positions[i] = (positions[i] ?? 0) * (f.scale[i % 3] ?? 1) + (f.shift[i % 3] ?? 0);
  // Divided by the scale, a normal stays square to the surface it was square to.
  const normals = new Float32Array(m.normals);
  for (let i = 0; i < normals.length; i += 3) {
    const at = (k: 0 | 1 | 2): number => (normals[i + k] ?? 0) / f.scale[k];
    normals.set(unit([at(0), at(1), at(2)]), i);
  }
  return { ...m, positions, normals };
}
