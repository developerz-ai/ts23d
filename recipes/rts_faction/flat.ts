// The salt flat the compound stands on: a pale, mottled crust dried into polygons (polygons.ts),
// broken off in an irregular line at the edge of the plate. Where the garrison walks and drives the
// ridges are trodden out and the salt is dark. Everything lies on one trim-sheet surface with the
// rest of the static scene: no extra draw.

import {
  type BuildContext,
  dmath,
  hex,
  type Mesh,
  MeshBuilder,
  merge,
  type StripId,
  stripRect,
  tiled,
  type Vec2,
  type Vec3,
  valueNoise,
} from '@developerz.ai/ts23d';
import { smooth, tint, unitNoise } from '../_lib/finish/field.ts';
import { type Field, ridges } from './polygons.ts';

/** The plate (m): the hall stands on its −X half, the forecourt is +X. */
export const PLATE = { x0: -16.4, x1: 14.2, y0: -12.2, y1: 13.2 } as const;

/** Salt crust: warm off-white, under full albedo so the beauty light does not clip it. */
export const SALT = hex('#c6bda8');
/** Older, dirtier crust between the bright patches. */
const SALT_OLD = hex('#988e7c');
/** Trodden, damp salt: what boots and tracks leave. */
const TRODDEN = hex('#5b5144');
/** The broken edge: crust over brown silt. */
const SILT = hex('#6d5f4a');

/** A flat sheet of one strip at true scale: `band` m rows, each phased along U by the rng. */
export function sheet(
  ctx: BuildContext,
  key: string,
  [x0, y0, x1, y1]: readonly [number, number, number, number],
  z: number,
  strip: StripId,
  color: Vec3,
  cell: number,
): Mesh {
  const rng = ctx.rng.fork(key);
  // Far LODs stretch the strip over wider rows (fewer triangles; the grain is below a pixel).
  const band = ctx.pick([0.5, 1, 2.5]);
  const rows = Math.max(1, Math.round((y1 - y0) / band));
  const h = (y1 - y0) / rows;
  const segments = Math.max(1, Math.round((x1 - x0) / (cell * ctx.pick([1, 3, 5]))));
  return merge(
    Array.from({ length: rows }, (_, j) =>
      tiled({
        origin: [x0, y0 + j * h, z],
        u: [x1 - x0, 0, 0],
        v: [0, h, 0],
        color,
        strip,
        segments,
        uOffset: rng.range(0, 4),
        vMetres: h,
      }),
    ),
  );
}

type Rect = readonly [number, number, number, number];

/**
 * Where a point of the rectangle lies once its straight border is broken: the border itself moves inward
 * by up to `deep` metres, by a field sampled along it, and the ground behind it gives way to it over
 * twice that, so no row of the sheet folds over the next.
 */
function brokenIn([x0, y0, x1, y1]: Rect, deep: number, noise: Field): (p: Vec2) => Vec2 {
  // Toward a corner the two borders give way alike, by what the corner itself does: each pushed by its
  // own field there, the ground between them could turn over.
  const push = (d: number, rim: Vec3, corner: Vec3, along: number): number => {
    if (d >= 2 * deep) return 0;
    const own = Math.min(1, along / (2 * deep));
    return deep * (noise(corner) * (1 - own) + noise(rim) * own) * (1 - d / (2 * deep));
  };
  return ([x, y]) => {
    const [cx, cy] = [x - x0 < x1 - x ? x0 : x1, y - y0 < y1 - y ? y0 : y1];
    const [dx, dy] = [Math.abs(x - cx), Math.abs(y - cy)];
    return [
      x + push(x - x0, [x0, y, 0], [x0, cy, 0], dy) - push(x1 - x, [x1, y, 0], [x1, cy, 0], dy),
      y + push(y - y0, [x, y0, 0], [cx, y0, 0], dx) - push(y1 - y, [x, y1, 0], [cx, y1, 0], dx),
    ];
  };
}

/** Break a sheet's straight border: gravel ends in a ragged line and the plate in a broken one. */
export function ragged(m: Mesh, r: Rect, deep: number, noise: Field): Mesh {
  const positions = new Float32Array(m.positions);
  const move = brokenIn(r, deep, noise);
  for (let i = 0; i < positions.length; i += 3)
    positions.set(move([positions[i] ?? 0, positions[i + 1] ?? 0]), i);
  return { ...m, positions };
}

/** A flat sheet's own border points, counter-clockwise from [x0, y0]. */
function rimOf(m: Mesh, [x0, y0, x1, y1]: Rect): Vec2[] {
  const [w, h] = [x1 - x0, y1 - y0];
  const on = (a: number, b: number): boolean => Math.abs(a - b) < 1e-4;
  const seen = new Map<number, Vec2>();
  for (let i = 0; i < m.positions.length; i += 3) {
    const [x, y] = [m.positions[i] ?? 0, m.positions[i + 1] ?? 0];
    // Metres along the border: south, east, north, west.
    const s = on(y, y0)
      ? x - x0
      : on(x, x1)
        ? w + y - y0
        : on(y, y1)
          ? w + h + x1 - x
          : on(x, x0)
            ? 2 * w + h + y1 - y
            : -1;
    // Rows meet on the border: one point for both their corners.
    if (s >= 0) seen.set(Math.round(s * 1e3), [x, y]);
  }
  return [...seen.entries()].sort((a, b) => a[0] - b[0]).map(([, p]) => p);
}

/** The broken outline going down: [height, how far in from the crust's edge, colour]. */
const STRATA: readonly (readonly [number, number, Vec3])[] = [
  [0, 0, SALT],
  [-0.07, -0.02, SALT_OLD],
  // The crust overhangs the silt it lies on.
  [-0.07, 0.05, SILT],
  [-0.24, 0.16, SILT],
];

/** A sheet's border broken and the slab under it: crust over leaning silt, closed below. The sides hang
 *  on the sheet's own border points: at steps of their own they left its edge in the air. */
export function brokenPlate(top: Mesh, r: Rect, deep: number, noise: Field): Mesh {
  const [x0, y0, x1, y1] = r;
  const rim = rimOf(top, r);
  const move = brokenIn(r, deep, noise);
  const rect = stripRect('concrete');
  const b = new MeshBuilder();
  const at = ([x, y]: Vec2, z: number, back: number): Vec3 => {
    const [mx, my] = move([x, y]);
    const side = (v: number, lo: number, hi: number): number =>
      Math.abs(v - lo) < 1e-4 ? back : Math.abs(v - hi) < 1e-4 ? -back : 0;
    return [mx + side(x, x0, x1), my + side(y, y0, y1), z];
  };
  const v = (s: number): number => rect.v0 + s * (rect.v1 - rect.v0);
  const [deepest, inmost] = STRATA[STRATA.length - 1] ?? [0, 0];
  const middle: Vec3 = [(x0 + x1) / 2, (y0 + y1) / 2, deepest];
  const down: Vec3 = [0, 0, -1];
  let u = 0;
  for (const [i, p] of rim.entries()) {
    const q = rim[(i + 1) % rim.length] ?? p;
    const len = dmath.hypot(q[0] - p[0], q[1] - p[1]);
    const out: Vec3 = [(q[1] - p[1]) / len, -(q[0] - p[0]) / len, 0];
    const uv = (d: number, s: number): Vec2 => [rect.u0 + (u + d) / rect.metres, v(s)];
    for (const [k, [zt, bt, ct]] of STRATA.slice(0, -1).entries()) {
      const [zb, bb, cb] = STRATA[k + 1] ?? [zt, bt, ct];
      const n = zb === zt ? down : out;
      b.quad(
        b.vertex({ p: at(p, zb, bb), n, uv: uv(0, 0.1), color: cb }),
        b.vertex({ p: at(q, zb, bb), n, uv: uv(len, 0.1), color: cb }),
        b.vertex({ p: at(q, zt, bt), n, uv: uv(len, 0.5), color: ct }),
        b.vertex({ p: at(p, zt, bt), n, uv: uv(0, 0.5), color: ct }),
      );
    }
    b.tri(
      b.vertex({ p: middle, n: down, uv: uv(len / 2, 0.5), color: SILT }),
      b.vertex({ p: at(q, deepest, inmost), n: down, uv: uv(len, 0.1), color: SILT }),
      b.vertex({ p: at(p, deepest, inmost), n: down, uv: uv(0, 0.1), color: SILT }),
    );
    u += len;
  }
  return merge([ragged(top, r, deep, noise), b.build()]);
}

const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** The crust itself: its mottled, trodden surface, the ridges and the broken edge of the plate. */
export function saltFlat(ctx: BuildContext, worn: Field, taken: Field): Mesh {
  const big = unitNoise(valueNoise(ctx.rng.fork('flat'), { scale: 3.2, octaves: 3 }));
  const fine = unitNoise(valueNoise(ctx.rng.fork('scuff'), { scale: 0.7, octaves: 2 }));
  const broken = unitNoise(valueNoise(ctx.rng.fork('edge'), { scale: 1.7, octaves: 3 }));
  const { x0, x1, y0, y1 } = PLATE;
  const deep = 0.75;
  const old = (p: Vec3): number => 0.75 * smooth(0.38, 0.72, big(p));
  const trod = (p: Vec3): number => 0.85 * worn(p) * (0.65 + 0.35 * fine(p));
  const crust = tint(
    tint(sheet(ctx, 'salt', [x0, y0, x1, y1], 0, 'concrete', SALT, 0.75), SALT_OLD, old),
    TRODDEN,
    trod,
  );
  const ground = {
    plate: PLATE,
    worn,
    taken,
    // The bright patches are blown salt: it lies smooth over the ridges the old crust still shows.
    buried: (p: Vec3) => 1 - smooth(0.24, 0.42, big(p)),
    crust: (p: Vec3) => mix(mix(SALT, SALT_OLD, old(p)), TRODDEN, trod(p)),
  };
  return merge([
    brokenPlate(crust, [x0, y0, x1, y1], deep, broken),
    ...(ctx.lod < 2 ? [ridges(ctx, ground)] : []),
  ]);
}
