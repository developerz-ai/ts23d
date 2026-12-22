// The salt flat the compound stands on: a pale crust dried into the polygons salt pans really make,
// each cell edged by a low white pressure ridge, broken off in an irregular line at the edge of the
// plate. Where the garrison walks and drives the ridges are trodden out and the salt is dark; drifts
// bank against walls and plinths and a little saltbush grows where nobody goes. Everything lies on
// one trim-sheet surface with the rest of the static scene: no extra draw.

import {
  type BuildContext,
  dmath,
  hex,
  type Mesh,
  MeshBuilder,
  merge,
  type Rng,
  type StripId,
  stripRect,
  sub,
  tiled,
  type Vec2,
  type Vec3,
  valueNoise,
} from '@developerz.ai/ts23d';
import { smooth, tint, unitNoise } from '../_lib/finish/field.ts';

/** The plate (m): the hall stands on its −X half, the forecourt is +X. */
export const PLATE = { x0: -16.4, x1: 14.2, y0: -12.2, y1: 13.2 } as const;

/** Salt crust: warm off-white, under full albedo so the beauty light does not clip it. */
const SALT = hex('#c6bda8');
/** Older, dirtier crust between the bright patches. */
const SALT_OLD = hex('#988e7c');
/** The ridges: fresh salt squeezed up along the cracks. */
const RIDGE = hex('#e9e3d4');
/** Trodden, damp salt: what boots and tracks leave. */
const TRODDEN = hex('#5b5144');
/** The broken edge: crust over brown silt. */
const SILT = hex('#6d5f4a');
/** Saltbush: grey-green going red at the tips, as glasswort does late in the year. */
const BUSH = hex('#5d6640');
const BUSH_TIP = hex('#8c4a35');

/** A share 0..1 at a point of the plate. */
export type Field = (p: Vec3) => number;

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

/** Side of a salt polygon (m), and how far its corners wander off a regular hexagon. */
const CELL = { side: 1.3, wander: 0.34 } as const;

/** Every polygon side on the plate, as jittered hexagon edges bent once in the middle. */
function cracks(rng: Rng): (readonly [Vec2, Vec2, Vec2])[] {
  const { x0, x1, y0, y1 } = PLATE;
  const s = CELL.side;
  const [dx, dy] = [s * 1.5, s * dmath.pow(3, 0.5)];
  const corner = new Map<string, Vec2>();
  const node = (x: number, y: number): Vec2 => {
    const key = `${Math.round(x * 20)},${Math.round(y * 20)}`;
    const seen = corner.get(key);
    if (seen) return seen;
    const c: Vec2 = [
      x + rng.range(-1, 1) * CELL.wander * s,
      y + rng.range(-1, 1) * CELL.wander * s,
    ];
    corner.set(key, c);
    return c;
  };
  const out: (readonly [Vec2, Vec2, Vec2])[] = [];
  const cols = Math.ceil((x1 - x0) / dx) + 1;
  const rows = Math.ceil((y1 - y0) / dy) + 1;
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++) {
      const cx = x0 + i * dx;
      const cy = y0 + (j + (i % 2) / 2) * dy;
      // Three of the six sides: the other three belong to the neighbours.
      for (const k of [0, 1, 2]) {
        const a = (k * Math.PI) / 3;
        const p = node(cx + s * dmath.cos(a), cy + s * dmath.sin(a));
        const q = node(cx + s * dmath.cos(a + Math.PI / 3), cy + s * dmath.sin(a + Math.PI / 3));
        const bend = rng.range(-0.1, 0.1);
        out.push([
          p,
          [(p[0] + q[0]) / 2 - (q[1] - p[1]) * bend, (p[1] + q[1]) / 2 + (q[0] - p[0]) * bend],
          q,
        ]);
      }
    }
  return out;
}

/**
 * The pressure ridges: a low white roof along each crack, 4 cm high at most, tapering out where the
 * ground is `worn` or `taken` by something standing on it. LOD0 has both slopes, LOD1 a flat line.
 */
function ridges(ctx: BuildContext, worn: Field, taken: Field): Mesh {
  const b = new MeshBuilder();
  const rect = stripRect('concrete');
  const rng = ctx.rng.fork('cracks');
  const { x0, x1, y0, y1 } = PLATE;
  for (const [p, m, q] of cracks(rng)) {
    const grade = rng.range(0.55, 1);
    const size = (c: Vec2): number => {
      const at: Vec3 = [c[0], c[1], 0];
      const edge = Math.min(c[0] - x0, x1 - c[0], c[1] - y0, y1 - c[1]);
      return grade * Math.max(0, 1 - 1.5 * worn(at)) * (1 - taken(at)) * smooth(0.5, 1.4, edge);
    };
    const run = ctx.lod === 0 ? [p, m, q] : [p, q];
    for (let i = 0; i + 1 < run.length; i++) {
      const [a, c] = [run[i] as Vec2, run[i + 1] as Vec2];
      const [ka, kc] = [size(a), size(c)];
      if (Math.max(ka, kc) < ctx.pick([0.12, 0.45, 1])) continue;
      const len = dmath.hypot(c[0] - a[0], c[1] - a[1]) || 1;
      const side: Vec2 = [-(c[1] - a[1]) / len, (c[0] - a[0]) / len];
      const at = (e: Vec2, k: number, s: number, up: boolean): Vec3 => [
        e[0] + side[0] * s * 0.13 * k,
        e[1] + side[1] * s * 0.13 * k,
        up ? 0.001 + 0.041 * k : 0.001,
      ];
      const quad = (corners: readonly Vec3[], n: Vec3, tones: readonly Vec3[]): void => {
        // Where the ridge has died out its corners meet: a triangle, not a quad with no width.
        const own = corners.flatMap((pt, j) => {
          const before = corners[(j + corners.length - 1) % corners.length] ?? pt;
          return dmath.hypot(...sub(pt, before)) < 1e-4
            ? []
            : [
                b.vertex({
                  p: pt,
                  n,
                  uv: [
                    rect.u0 + (j === 1 || j === 2 ? len : 0) / rect.metres,
                    rect.v0 + (j < 2 ? 0.2 : 0.5) * (rect.v1 - rect.v0),
                  ],
                  color: tones[j] ?? RIDGE,
                }),
              ];
        });
        for (let j = 1; j + 1 < own.length; j++) b.tri(own[0] ?? 0, own[j] ?? 0, own[j + 1] ?? 0);
      };
      if (ctx.lod === 0) {
        const lean = 0.35;
        quad(
          [at(a, ka, -1, false), at(c, kc, -1, false), at(c, kc, 0, true), at(a, ka, 0, true)],
          [-side[0] * lean, -side[1] * lean, 0.94],
          [SALT, SALT, RIDGE, RIDGE],
        );
        quad(
          [at(c, kc, 1, false), at(a, ka, 1, false), at(a, ka, 0, true), at(c, kc, 0, true)],
          [side[0] * lean, side[1] * lean, 0.94],
          [SALT, SALT, RIDGE, RIDGE],
        );
      } else
        quad(
          [
            at(a, ka, -0.7, false),
            at(c, kc, -0.7, false),
            at(c, kc, 0.7, false),
            at(a, ka, 0.7, false),
          ].map((v): Vec3 => [v[0], v[1], 0.012]),
          [0, 0, 1],
          [RIDGE, RIDGE, RIDGE, RIDGE],
        );
    }
  }
  return b.build();
}

/** Blown salt banked against the foot of something from `a` to `b`; it lies on the left of a → b. */
export function drift(ctx: BuildContext, key: string, a: Vec2, b: Vec2, deep: number): Mesh {
  const rng = ctx.rng.fork(`drift_${key}`);
  const len = dmath.hypot(b[0] - a[0], b[1] - a[1]);
  const n = Math.max(2, Math.round(len / ctx.pick([0.8, 1.8, 6])));
  const [ux, uy] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  const mb = new MeshBuilder();
  const rect = stripRect('concrete');
  const row = Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    // Banked in the middle of a run, nothing at its ends, uneven along the way.
    const k = dmath.sin(Math.PI * Math.min(1, Math.max(0, t))) * rng.range(0.55, 1.1);
    const [x, y] = [a[0] + ux * len * t, a[1] + uy * len * t];
    const reach = deep * (0.15 + k);
    const high = 0.34 * deep * k;
    const slope: Vec3 = [-uy * 0.32, ux * 0.32, 0.95];
    const uv = (v: number): [number, number] => [
      rect.u0 + (len * t) / rect.metres,
      rect.v0 + v * (rect.v1 - rect.v0),
    ];
    return [
      mb.vertex({ p: [x, y, high], n: slope, uv: uv(0.7), color: RIDGE }),
      mb.vertex({
        p: [x - uy * reach, y + ux * reach, 0.002],
        n: [0, 0, 1],
        uv: uv(0.2),
        color: SALT,
      }),
    ] as const;
  });
  for (let i = 0; i + 1 < row.length; i++) {
    const [p, q] = [row[i], row[i + 1]];
    if (p && q) mb.quad(p[0], q[0], q[1], p[1]);
  }
  return mb.build();
}

/** Saltbush: tufts of three-sided stems leaning out of one root, at the quiet edges of the plate. */
export function saltbush(ctx: BuildContext, quiet: (p: Vec3) => boolean): Mesh | null {
  if (ctx.lod === 2) return null;
  const rng = ctx.rng.fork('saltbush');
  const b = new MeshBuilder();
  const rect = stripRect('plain');
  const { x0, x1, y0, y1 } = PLATE;
  let grown = 0;
  for (let tries = 0; tries < 900 && grown < ctx.pick([46, 30, 0]); tries++) {
    const root: Vec3 = [rng.range(x0 + 0.6, x1 - 0.6), rng.range(y0 + 0.6, y1 - 0.6), 0];
    if (!quiet(root)) continue;
    grown++;
    const tall = rng.range(0.16, 0.38);
    const stems = ctx.pick([7, 4, 0]);
    for (let i = 0; i < stems; i++) {
      const a = (i / stems) * Math.PI * 2 + rng.range(-0.4, 0.4);
      const [c, s] = [dmath.cos(a), dmath.sin(a)];
      const out = tall * rng.range(0.25, 0.75);
      const w = tall * 0.13;
      const tip: Vec3 = [root[0] + c * out, root[1] + s * out, tall * rng.range(0.75, 1.1)];
      // A blade leaning out has two faces: the upper one looks back over the root and up, the under
      // one outward; both catch some sky.
      for (const f of [1, -1]) {
        const n: Vec3 = f > 0 ? [-c * 0.6, -s * 0.6, 0.8] : [c * 0.95, s * 0.95, 0.31];
        const v = (p: Vec3, color: Vec3): number =>
          b.vertex({ p, n, uv: [rect.u0, (rect.v0 + rect.v1) / 2], color });
        const left = v([root[0] - s * w, root[1] + c * w, 0], BUSH);
        const right = v([root[0] + s * w, root[1] - c * w, 0], BUSH);
        const top = v(tip, BUSH_TIP);
        if (f > 0) b.tri(left, right, top);
        else b.tri(right, left, top);
      }
    }
  }
  return b.build();
}

/** The crust itself: its mottled, trodden surface, the ridges and the broken edge of the plate. */
export function saltFlat(ctx: BuildContext, worn: Field, taken: Field): Mesh {
  const big = unitNoise(valueNoise(ctx.rng.fork('flat'), { scale: 3.2, octaves: 3 }));
  const fine = unitNoise(valueNoise(ctx.rng.fork('scuff'), { scale: 0.7, octaves: 2 }));
  const broken = unitNoise(valueNoise(ctx.rng.fork('edge'), { scale: 1.7, octaves: 3 }));
  const { x0, x1, y0, y1 } = PLATE;
  const deep = 0.75;
  const crust = tint(
    tint(
      sheet(ctx, 'salt', [x0, y0, x1, y1], 0, 'concrete', SALT, 0.75),
      SALT_OLD,
      (p) => 0.75 * smooth(0.38, 0.72, big(p)),
    ),
    TRODDEN,
    (p) => 0.85 * worn(p) * (0.65 + 0.35 * fine(p)),
  );
  return merge([
    ragged(crust, [x0, y0, x1, y1], deep, broken),
    brokenEdge(ctx, broken, deep),
    ...(ctx.lod < 2 ? [ridges(ctx, worn, taken)] : []),
  ]);
}
