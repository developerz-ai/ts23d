// The box in wood: four planks and a floor, and the till at the left end with its little lid.

import { box, type Mesh, merge, type Vec2, type Vec3, weightedNormals } from '@developerz.ai/ts23d';
import { OAK, REED } from './materials.ts';
import { BACK_STRAPS, BODY, cloud, END_STRAPS, FRONT_STRAPS, MORTISE, STRAP } from './plan.ts';
import { type Corner, plank, reeded, rounded, type Skin } from './wood.ts';

const HALF = BODY.width / 2;
export const smooth01 = (t: number): number => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/** Iron weeps black into oak: darker beside a strap at `y`, gone 14 mm away. */
export function stain(y: number, straps: readonly number[], half: number): number {
  let d = 1;
  for (const s of straps) d = Math.min(d, Math.abs(y - s) - half);
  return 0.52 + 0.48 * smooth01(d / 0.014);
}

/** The stain at LOD1, whose planks have corners at their ends only: its mean over what the straps leave
 *  bare between `lo` and `hi`. */
export function meanStain(lo: number, hi: number, straps: readonly number[], half: number): number {
  const n = 200;
  const bare = Array.from({ length: n }, (_, k) => lo + ((hi - lo) * (k + 0.5)) / n).filter((y) =>
    straps.every((s) => Math.abs(y - s) > half),
  );
  return bare.reduce((sum, y) => sum + stain(y, straps, half), 0) / Math.max(1, bare.length);
}

/** Old oak: warm and uneven, black near the floor, pale where hands and edges rub. */
export function oakTint(p: Vec3, o: { stained: number; worn: number; inside?: boolean }): Vec3 {
  const patch = 1 + 0.12 * cloud(p, 0.17, 3) + 0.05 * cloud(p, 0.05, 4);
  const floor = 0.72 + 0.28 * smooth01((p[2] - 0.004) / 0.09 + 0.25 * cloud(p, 0.06, 5));
  const k = 0.8 * patch * floor * o.stained;
  const w = o.worn;
  const c: Vec3 = o.inside ? [k * 0.86, k * 0.8, k * 0.74] : [k, k * 0.97, k * 0.93];
  return [
    Math.min(1, c[0] + (1 - c[0]) * w),
    Math.min(1, c[1] + (0.95 - c[1]) * w),
    Math.min(1, c[2] + (0.86 - c[2]) * w),
  ];
}

/** Cuts along the front so vertices sit at each strap's edges and just beside them. */
export function besideStraps(
  lo: number,
  hi: number,
  straps: readonly number[],
  lod: number,
): number[] {
  if (lod > 0) return [lo, hi];
  const h = STRAP.width / 2;
  const at = straps.flatMap((s) => [s - h - 0.014, s - h + 0.002, s + h - 0.002, s + h + 0.014]);
  const cuts = [lo, ...at.filter((y) => y > lo + 0.02 && y < hi - 0.02).sort((a, b) => a - b), hi];
  // No plain stretch longer than 5 cm: the wear needs vertices to sit on.
  return cuts.flatMap((a, i) => {
    const b = cuts[i + 1];
    if (b === undefined) return [a];
    const n = Math.max(1, Math.ceil((b - a) / 0.05));
    return Array.from({ length: n }, (_, k) => a + ((b - a) * k) / n);
  });
}

const near = (v: number, edge: number, w: number): number => 1 - smooth01(Math.abs(v - edge) / w);

const DARK: Vec3 = [0.012, 0.01, 0.009];

/** The front's outside face, corners from the bottom up, with the mortise's mouth left open in it. */
function mouth(face: readonly Corner[], oak: Skin): Corner[] {
  const [low, plain, high] = face;
  if (!low || !plain || !high) return [...face];
  const [y, z] = [MORTISE.y, MORTISE.z];
  const from = (up: number): Corner => ({
    p: [plain.p[0], up],
    skin: { ...oak, v: (oak.v ?? 0) + up - plain.p[1] },
  });
  const open = { ...from(z[0]), inlays: [{ from: y[0], to: y[1], skin: null }] };
  return [low, plain, open, from(z[1]), high];
}

/** The mortise from within, black: no light gets into a lock. */
function mortise(): Mesh {
  const [y, z] = [MORTISE.y, MORTISE.z];
  const solid = box({
    size: [MORTISE.depth, y[1] - y[0], z[1] - z[0]],
    at: [BODY.front - MORTISE.depth / 2, (y[0] + y[1]) / 2, z[0]],
    color: DARK,
    omit: ['front'],
  });
  // The list backwards is every triangle turned over: the walls face the opening.
  return weightedNormals({ ...solid, indices: solid.indices.toReversed() }, { hardAngle: 30 });
}

export function boxWood(lod: number): Mesh {
  const r = lod === 0 ? 0.0035 : lod === 1 ? 0.003 : 0;
  const { back, front, bottom, top, wall, floor } = BODY;
  const far = lod === 2;
  const rows = ([1, 2, 0] as const)[lod] ?? 0;
  const long = (outer: number, inner: number, cut: Vec2, straps: readonly number[]): Mesh => {
    const [lo, hi] = [Math.min(outer, inner), Math.max(outer, inner)];
    const face = outer > inner ? 1 : 3;
    const oak = { board: OAK, u: cut[0], v: cut[1] };
    const section = rounded([lo, bottom], [hi, top], r, [
      { p: [0, 0] },
      { p: [0, 0], skin: { ...oak, ...(face === 1 ? {} : { u: cut[0] + 0.6, v: 0.11 }) } },
      { p: [0, 0] },
      { p: [0, 0], skin: { ...oak, ...(face === 3 ? {} : { u: cut[0] + 0.6, v: 0.11 }) } },
    ]);
    // Planed grooves run along the top and bottom of the outside.
    const i = section.findIndex(
      (c, k) =>
        Math.abs(c.p[0] - outer) < 1e-9 &&
        Math.abs((section[(k + 1) % section.length]?.p[0] ?? 0) - outer) < 1e-9,
    );
    const [a, b] = [section[i], section[(i + 1) % section.length]];
    const planed = a && b ? reeded(a.p, b.p, REED, oak) : [];
    const outside = face === 1 ? mouth(planed, oak) : planed;
    const corners: Corner[] =
      far || !a || !b ? section : [...section.slice(0, i), ...outside, ...section.slice(i + 1)];
    const half = STRAP.width / 2 - 0.002;
    const mean = meanStain(-HALF, HALF, straps, half);
    return plank({
      section: corners,
      stations: besideStraps(-HALF, HALF, straps, lod),
      lift: ([x, z], y) => [x, y, z],
      cut,
      rim: r,
      rows,
      tint: (p) => {
        const outside = Math.abs(p[0] - outer) < 0.002;
        const rim = near(p[2], top, 0.008) * 0.3 + near(Math.abs(p[1]), HALF, 0.006) * 0.28;
        return oakTint(p, {
          stained: outside ? (lod === 1 ? mean : stain(p[1], straps, half)) : 1,
          worn: rim * (0.6 + 0.4 * cloud(p, 0.03, 8)),
          inside: !outside && p[2] < top - 0.004,
        });
      },
    });
  };
  const end = (s: 1 | -1): Mesh => {
    const [outer, inner] = [s * (HALF - 0.0005), s * (HALF - wall)];
    const [lo, hi] = [Math.min(outer, inner), Math.max(outer, inner)];
    const half = STRAP.width / 2 + 0.004;
    const mean = meanStain(back + wall, front - wall, END_STRAPS, half);
    return plank({
      section: rounded([lo, bottom], [hi, top], r),
      stations:
        lod > 0
          ? [back + wall, front - wall]
          : [back + wall, -0.17, -0.11, -0.05, 0.01, 0.07, 0.12, 0.16, front - wall].map((x) => x),
      lift: ([y, z], x) => [x, y, z],
      cut: [s > 0 ? 0.31 : 1.27, s > 0 ? 0.05 : 0.17],
      rim: 0,
      rows,
      tint: (p) => {
        const outside = Math.abs(p[1] - outer) < 0.002;
        return oakTint(p, {
          stained: outside ? (lod === 1 ? mean : stain(p[0], END_STRAPS, half)) : 1,
          worn: near(p[2], top, 0.008) * 0.25,
          inside: !outside,
        });
      },
    });
  };
  const inside: Mesh[] = [
    plank({
      section: rounded([back + wall, bottom + 0.001], [front - wall, bottom + floor], 0),
      stations:
        lod > 0
          ? [-HALF + 0.02, HALF - 0.02]
          : [-HALF + 0.02, -0.3, -0.2, -0.1, 0, 0.1, 0.2, 0.3, HALF - 0.02],
      lift: ([x, z], y) => [x, y, z],
      cut: [0.44, 0.2],
      rim: 0,
      rows,
      tint: (p) => oakTint(p, { stained: 0.92, worn: 0, inside: true }),
    }),
  ];
  return merge([
    long(front, front - wall, [0.02, 0.01], FRONT_STRAPS),
    long(back, back + wall, [0.98, 0.21], BACK_STRAPS),
    end(1),
    end(-1),
    ...inside,
    ...(far ? [] : [mortise()]),
  ]);
}

/** The till at the left end: a partition, its floor, and grooves' worth of overlap into the walls. */
export function till(lod: number): Mesh {
  if (lod === 2) return merge([]);
  const y0 = -HALF + BODY.wall - 0.002;
  const [x0, x1] = [BODY.back + BODY.wall - 0.004, BODY.front - BODY.wall + 0.004];
  const board = (lo: Vec2, hi: Vec2, cut: Vec2): Mesh =>
    plank({
      section: rounded(lo, hi, lod === 0 ? 0.002 : 0),
      stations: lod === 0 ? [x0, -0.12, -0.04, 0.04, 0.12, x1] : [x0, x1],
      lift: ([y, z], x) => [x, y, z],
      cut,
      rim: 0,
      tint: (p) => oakTint(p, { stained: 1, worn: near(p[2], 0.368, 0.006) * 0.3, inside: true }),
    });
  return merge([
    board([y0, 0.262], [TILL.y - 0.012, 0.272], [1.5, 0.02]),
    board([TILL.y - 0.012, 0.25], [TILL.y, TILL.z], [1.1, 0.1]),
  ]);
}

/** Inner edge of the till and the height its lid lies at. */
export const TILL = { y: -0.288, z: 0.366 } as const;

/** Its lid, a thin board on two pins; origin on the pin line against the end wall. */
export function tillLid(lod: number): { mesh: Mesh; at: Vec3 } {
  const [x0, x1] = [BODY.back + BODY.wall + 0.002, BODY.front - BODY.wall - 0.002];
  const at: Vec3 = [0, -HALF + BODY.wall + 0.007, TILL.z + 0.0055];
  const width = TILL.y - at[1] + 0.006;
  return {
    at,
    mesh: plank({
      section: rounded([-0.0055, -0.005], [width, 0.005], lod === 0 ? 0.002 : 0),
      stations: lod === 0 ? [x0, -0.12, -0.04, 0.04, 0.12, x1] : [x0, x1],
      lift: ([y, z], x) => [x, y, z],
      cut: [0.7, 0.03],
      rim: lod === 0 ? 0.0015 : 0,
      tint: (p) =>
        oakTint([p[0], p[1] + at[1], p[2] + at[2]], {
          stained: 1,
          worn: near(p[1], width, 0.012) * 0.35,
          inside: true,
        }),
    }),
  };
}
