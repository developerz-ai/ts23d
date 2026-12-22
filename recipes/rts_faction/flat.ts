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
  const push = (d: number, rim: Vec3): number =>
    d < 2 * deep ? deep * noise(rim) * (1 - d / (2 * deep)) : 0;
  return ([x, y]) => [
    x + push(x - x0, [x0, y, 0]) - push(x1 - x, [x1, y, 0]),
    y + push(y - y0, [x, y0, 0]) - push(y1 - y, [x, y1, 0]),
  ];
}

/** Break a sheet's straight border: gravel ends in a ragged line and the plate in a broken one. */
export function ragged(m: Mesh, r: Rect, deep: number, noise: Field): Mesh {
  const positions = new Float32Array(m.positions);
  const move = brokenIn(r, deep, noise);
  for (let i = 0; i < positions.length; i += 3)
    positions.set(move([positions[i] ?? 0, positions[i + 1] ?? 0]), i);
  return { ...m, positions };
}

/** The plate's own thickness: a wall under the broken outline, crust over silt, leaning inward. */
function brokenEdge(ctx: BuildContext, noise: Field, deep: number): Mesh {
  const { x0, x1, y0, y1 } = PLATE;
  const step = ctx.pick([0.75, 2.25, 6]);
  const rim: Vec2[] = [];
  const side = (a: Vec2, b: Vec2): void => {
    const n = Math.max(1, Math.round(dmath.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let i = 0; i < n; i++)
      rim.push([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
  };
  side([x0, y0], [x1, y0]);
  side([x1, y0], [x1, y1]);
  side([x1, y1], [x0, y1]);
  side([x0, y1], [x0, y0]);
  const rect = stripRect('concrete');
  const b = new MeshBuilder();
  const inward = ([x, y]: Vec2, k: number): Vec2 => [
    x + (Math.abs(x - x0) < 1e-6 ? k : Math.abs(x - x1) < 1e-6 ? -k : 0),
    y + (Math.abs(y - y0) < 1e-6 ? k : Math.abs(y - y1) < 1e-6 ? -k : 0),
  ];
  const move = brokenIn([x0, y0, x1, y1], deep, noise);
  let u = 0;
  for (let i = 0; i < rim.length; i++) {
    const p = rim[i] as Vec2;
    const q = rim[(i + 1) % rim.length] as Vec2;
    const at = (r: Vec2, z: number, back: number): Vec3 => {
      const [x, y] = move(r);
      const [ix, iy] = inward(r, back);
      return [x + ix - r[0], y + iy - r[1], z];
    };
    const len = dmath.hypot(q[0] - p[0], q[1] - p[1]);
    const n: Vec3 = [(q[1] - p[1]) / len, -(q[0] - p[0]) / len, 0];
    const strata: readonly (readonly [number, number, number, number, Vec3, Vec3])[] = [
      [0, 0, -0.07, -0.02, SALT, SALT_OLD],
      [-0.07, 0.05, -0.24, 0.16, SILT, SILT],
    ];
    for (const [zt, bt, zb, bb, ct, cb] of strata) {
      const v = (s: number): number => rect.v0 + s * (rect.v1 - rect.v0);
      const uv = (d: number): number => rect.u0 + (u + d) / rect.metres;
      const ids = [
        b.vertex({ p: at(p, zb, bb), n, uv: [uv(0), v(0.1)], color: cb }),
        b.vertex({ p: at(q, zb, bb), n, uv: [uv(len), v(0.1)], color: cb }),
        b.vertex({ p: at(q, zt, bt), n, uv: [uv(len), v(0.5)], color: ct }),
        b.vertex({ p: at(p, zt, bt), n, uv: [uv(0), v(0.5)], color: ct }),
      ] as const;
      b.quad(...ids);
    }
    u += len;
  }
  return b.build();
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
    ragged(crust, [x0, y0, x1, y1], deep, broken),
    brokenEdge(ctx, broken, deep),
    ...(ctx.lod < 2 ? [ridges(ctx, ground)] : []),
  ]);
}
