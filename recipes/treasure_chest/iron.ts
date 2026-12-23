// Forged iron: straps that follow the wood, their nails, staples, knuckles and rings. Nothing here
// is straight: a strap's two edges wander on their own by a millimetre or two and its face rises
// and falls under the hammer, which is what separates wrought iron from a rubber band.

import {
  add,
  applyAffine,
  cross,
  dmath,
  dot,
  frame,
  lathe,
  type Mesh,
  MeshBuilder,
  mappedOnto,
  merge,
  normalize,
  place,
  type Rng,
  scale,
  stripRect,
  sub,
  sweep,
  type Vec2,
  type Vec3,
  weightedNormals,
} from '@developerz.ai/ts23d';
import { hash } from '../_lib/surface/noise.ts';
import { type Board, rowUv } from '../_lib/surface/sheet-map.ts';
import { IRON, IRON_RUBBED } from './materials.ts';

/** A point the strap passes over: on the surface, with the surface's outward normal. */
export interface Knot {
  readonly p: Vec3;
  readonly n: Vec3;
  /** No cuts between here and the next knot: a straight stretch nobody sees (under the floor). */
  readonly plain?: boolean;
}

export interface StrapOptions {
  readonly path: readonly Knot[];
  /** Which way across the strap is "right"; constant for every strap on this chest. */
  readonly side: Vec3;
  /** Left and right edge (metres from the centre line) at arc length `d` of `len`. */
  readonly edges: (d: number, len: number) => Vec2;
  readonly thickness: number;
  /** Raises the strap over a band it crosses; its edges still reach down to the wood. */
  readonly lift?: number;
  /** Longest step along the strap, metres. */
  readonly step: number;
  /** It hangs free and is seen from behind as well: far, where a strap is one sheet, it gets a back. */
  readonly loose?: boolean;
  /** Arc length this piece starts at, when a strap is built in several: its marks run on. */
  readonly start?: number;
  /** 0 full section with bevels and hammer marks · 1 plain box · 2 top face only. */
  readonly lod: number;
  readonly seed: number;
  readonly tint: Vec3;
  readonly board?: Board;
}

/** Smooth random walk along a strap, −1..1, features `size` metres long. */
export function wander(d: number, size: number, seed: number): number {
  const i = Math.floor(d / size);
  const f = d / size - i;
  const t = f * f * (3 - 2 * f);
  return 2 * (hash(i, 7, seed) * (1 - t) + hash(i + 1, 7, seed) * t) - 1;
}

interface Station extends Knot {
  readonly d: number;
}

/** The path cut into steps no longer than `step`, with arc length. */
export function stations(path: readonly Knot[], step: number): Station[] {
  const out: Station[] = [];
  let d = 0;
  path.forEach((a, i) => {
    const b = path[i + 1];
    if (!b) {
      out.push({ ...a, d });
      return;
    }
    const e = sub(b.p, a.p);
    const len = dmath.hypot(...e);
    const n = a.plain ? 1 : Math.max(1, Math.ceil(len / step - 1e-6));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const mixed = add(scale(a.n, 1 - t), scale(b.n, t));
      out.push({ p: add(a.p, scale(e, t)), n: normalize(mixed), d: d + len * t });
    }
    d += len;
  });
  return out;
}

export const lengthOf = (path: readonly Knot[]): number => stations(path, 9).at(-1)?.d ?? 0;

export function strap(o: StrapOptions): Mesh {
  const b = new MeshBuilder();
  const row = (o.board ?? IRON).rows[0] ?? 'iron';
  const band = (o.board ?? IRON).band;
  const r = stripRect(row);
  const list = stations(o.path, o.step);
  const len = list.at(-1)?.d ?? 1;
  const [t, lift] = [o.thickness, o.lift ?? 0];
  const u0 = hash(o.seed, 1, 9);
  const start = o.start ?? 0;
  const rings = list.map((s, i) => {
    const d = s.d + start;
    const [l0, r0] = o.edges(d, len);
    const rough = o.lod === 0 ? 1 : 0;
    const l =
      l0 + rough * (0.0011 * wander(d, 0.034, o.seed) + 0.0006 * wander(d, 0.011, o.seed + 1));
    const q =
      r0 + rough * (0.0011 * wander(d, 0.034, o.seed + 2) + 0.0006 * wander(d, 0.011, o.seed + 3));
    const h = lift + t + rough * 0.0004 * wander(d, 0.019, o.seed + 4);
    const bevel = 0.0011;
    const cut: Vec2[] =
      o.lod === 0
        ? [
            [l, -0.0006],
            [l, h - bevel],
            [l + bevel, h],
            [(l + q) / 2, h + 0.0004 + 0.0003 * wander(d, 0.013, o.seed + 5)],
            [q - bevel, h],
            [q, h - bevel],
            [q, -0.0006],
          ]
        : o.lod === 1
          ? [
              [l, -0.0006],
              [l, h],
              [q, h],
              [q, -0.0006],
            ]
          : [
              // A band a pixel wide still has to win the depth test against the wood.
              [l, h + 0.0012],
              [q, h + 0.0012],
              // Its back lies half a millimetre behind: on the front itself the two would flicker.
              ...(o.loose ? [[q, h + 0.0007] as const, [l, h + 0.0007] as const] : []),
            ];
    // A bend shares one ring: tilt it into the mitre so the strap keeps its thickness round it.
    const prev = list[i - 1] ?? s;
    const next = list[i + 1] ?? s;
    const along = normalize(sub(next.p, prev.p));
    const up = normalize(sub(s.n, scale(along, dot(s.n, along))));
    let run = 0;
    return cut.map(([x, y], k) => {
      const before = cut[k - 1];
      if (before) run += dmath.hypot(x - before[0], y - before[1]);
      return {
        p: add(s.p, add(scale(o.side, x), scale(up, y))),
        uv: rowUv(r, u0 + d, run / band),
        // Hands and cartwheels polish the edges; dirt stays in the angle with the wood.
        shade: o.lod > 0 ? 1 : k === 0 || k === cut.length - 1 ? 0.62 : k === 3 ? 0.94 : 1.17,
      };
    });
  });
  type Point = { p: Vec3; uv: Vec2; shade: number };
  const put = (v: Point): number => {
    const [red, green, blue] = o.tint.map((c) => Math.min(1, c * v.shade));
    return b.vertex({ p: v.p, n: [0, 0, 1], uv: v.uv, color: [red ?? 1, green ?? 1, blue ?? 1] });
  };
  // Right-handed when side × along points out of the wood.
  const first = list[0];
  const second = list[1];
  const out = first && second ? dot(cross(o.side, sub(second.p, first.p)), first.n) > 0 : true;
  const face = (c: readonly Point[]): void => {
    const ids = c.map(put);
    if (!out) ids.reverse();
    for (let i = 1; i + 1 < ids.length; i++) b.tri(ids[0] ?? 0, ids[i] ?? 0, ids[i + 1] ?? 0);
  };
  for (let i = 0; i + 1 < rings.length; i++) {
    const [a = [], c = []] = [rings[i], rings[i + 1]];
    const m = a.length;
    // Far: the front and, of a loose one, the back; no sides.
    for (let k = 0; k < (o.lod === 2 ? m - 1 : m); k += o.lod === 2 ? 2 : 1) {
      const j = (k + 1) % m;
      const [p, q, s, w] = [a[k], a[j], c[j], c[k]];
      if (p && q && s && w) face([p, q, s, w]);
    }
  }
  if (o.lod < 2) {
    face([...(rings[0] ?? [])].reverse());
    face(rings.at(-1) ?? []);
  }
  return weightedNormals(mappedOnto(b.build(), row), { hardAngle: o.lod === 0 ? 48 : 30 });
}

/** A hand-headed nail, base on z = 0: a low faceted pyramid, no two alike. */
export function nailHeads(rng: Rng, lod: number, tint: Vec3, size = 0.0076): Mesh[] {
  const strip = IRON_RUBBED.rows[0] ?? 'iron';
  return Array.from({ length: lod === 0 ? 5 : 2 }, () => {
    const s = size * rng.range(0.9, 1.12);
    const h = lod === 0 ? rng.range(0.0042, 0.0056) : 0.0045;
    const head = lathe({
      profile:
        lod === 0
          ? [
              [s * 0.96, -0.001],
              [s, 0.001],
              [s * 0.5, h * 0.88],
              [0, h],
            ]
          : [
              [s, -0.001],
              [s * 0.7, h],
              [0, h],
            ],
      segments: lod === 0 ? rng.int(6, 7) : 5,
      faceted: true,
      uv: 'metres',
      strip,
      color: tint,
    });
    return place(head, { scale: [rng.range(0.93, 1.07), 1, 1], pitch: rng.range(-0.06, 0.06) });
  });
}

/** Drives a nail in at `at`, head along `n`, turned at random. */
export function drive(heads: readonly Mesh[], at: Vec3, n: Vec3, rng: Rng): Mesh {
  const ref: Vec3 = Math.abs(n[2]) > 0.8 ? [1, 0, 0] : [0, 0, 1];
  const a = rng.range(0, 6.28);
  const u0 = normalize(cross(ref, n));
  const v0 = cross(n, u0);
  const u = add(scale(u0, dmath.cos(a)), scale(v0, dmath.sin(a)));
  return applyAffine(rng.pick(heads), frame(u, cross(n, u), n, at));
}

/** A bent wire: staples and eyes. Ends are driven into the wood. */
export const wire = (path: readonly Vec3[], radius: number, segments: number, tint: Vec3): Mesh =>
  sweep({
    section: { radius, segments },
    path,
    color: tint,
    strip: IRON_RUBBED.rows[0] ?? 'iron',
    caps: false,
  });

/** Half-loop between two legs `spread` apart: from the wood at `at` out along `n`, across `s`. */
export function loop(
  at: Vec3,
  n: Vec3,
  s: Vec3,
  spread: number,
  out: number,
  bends: number,
): Vec3[] {
  const h = spread / 2;
  const p = (x: number, y: number): Vec3 => add(at, add(scale(s, x), scale(n, y)));
  const arc = Array.from({ length: bends + 1 }, (_, i): Vec3 => {
    const a = (i / bends) * Math.PI;
    return p(-h * dmath.cos(a), out - h + h * dmath.sin(a));
  });
  return [p(-h, -0.008), ...arc, p(h, -0.008)];
}

/** The barrel of a hinge along Y: knuckles side by side with a hair between them. */
export function knuckles(o: {
  readonly at: Vec3;
  readonly width: number;
  readonly radius: number;
  readonly which: 'middle' | 'outer';
  readonly segments: number;
  readonly tint: Vec3;
}): Mesh {
  const third = o.width / 3;
  const gap = 0.0005;
  const roll = (y: number, len: number, radius: number): Mesh =>
    lathe({
      profile: [
        [0, -len / 2],
        [radius, -len / 2],
        [radius, len / 2],
        [0, len / 2],
      ],
      segments: o.segments,
      axis: 'y',
      at: [o.at[0], o.at[1] + y, o.at[2]],
      color: o.tint,
      strip: IRON.rows[0] ?? 'iron',
      uv: 'metres',
    });
  if (o.which === 'middle') return roll(0, third - gap * 2, o.radius);
  const pair = [roll(-third, third, o.radius), roll(third, third, o.radius)];
  // Near, the pin runs through all three with its ends peened over.
  return merge(o.segments < 8 ? pair : [...pair, roll(0, o.width + 0.006, o.radius * 0.5)]);
}
