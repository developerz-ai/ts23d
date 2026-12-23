// Per-point maps over a terrain grid (slope, snow, distance to the river, colour): build one, blur
// it, and read a colour map back averaged over the ground a coarser mesh's vertex stands for.

import { sampler, type TerrainGrid, type Vec3 } from '@developerz.ai/ts23d';

/** Smooth 0..1 as `x` goes from `a` to `b`. */
export const ramp = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** A grid cell's size along X and Y, m. */
export const cellSize = (g: TerrainGrid): readonly [number, number] => [
  (g.rect[2] - g.rect[0]) / (g.nx - 1),
  (g.rect[3] - g.rect[1]) / (g.ny - 1),
];

/** A map over the grid: `f(x, y, k)` at every point (row-major, like `g.z`). */
export function gridMap(
  g: TerrainGrid,
  f: (x: number, y: number, k: number) => number,
): Float64Array {
  const [sx, sy] = cellSize(g);
  const out = new Float64Array(g.nx * g.ny);
  for (let j = 0; j < g.ny; j++)
    for (let i = 0; i < g.nx; i++) {
      const k = j * g.nx + i;
      out[k] = f(g.rect[0] + i * sx, g.rect[1] + j * sy, k);
    }
  return out;
}

/** Separable box blur of a per-point map, radius `r` points, clamped at the edges. */
export function boxBlur(map: Float64Array, nx: number, ny: number, r: number): Float64Array {
  const pass = (src: Float64Array, di: number, dj: number): Float64Array => {
    const out = new Float64Array(src.length);
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        let s = 0;
        for (let k = -r; k <= r; k++) {
          const a = Math.min(nx - 1, Math.max(0, i + k * di));
          const b = Math.min(ny - 1, Math.max(0, j + k * dj));
          s += src[b * nx + a] ?? 0;
        }
        out[j * nx + i] = s / (2 * r + 1);
      }
    return out;
  };
  return pass(pass(map, 1, 0), 0, 1);
}

export interface Cover {
  readonly color: readonly [Float64Array, Float64Array, Float64Array];
  /** Where conifers stand, 0..1. */
  readonly forest: Float64Array;
  /** Snow cover, 0..1: kept apart from the ground's colour, so a far mesh can blur the ground and
   * still draw the snow with an edge. */
  readonly snow?: Float64Array;
  /** How much of the snow's light is the sky's alone, 0..1: blue in hollows and away from the sun. */
  readonly shade?: Float64Array;
}

const SNOW: Vec3 = [0.87, 0.9, 0.93];
/** Snow in a hollow or turned from the sun, lit by the sky alone. */
const SNOW_SHADE: Vec3 = [0.59, 0.79, 1];

/**
 * The cover averaged over ±`radius` grid points, read back at any (x, y). Averaged snow is half
 * grey wherever its edge crosses a far cell, and a snowfield turns to fog: there each vertex takes
 * the side most of its ground is on. `canopy` darkens far forest by the trees no longer drawn.
 */
export function coverAt(
  g: TerrainGrid,
  cover: Cover,
  radius: number,
  canopy?: Vec3,
): (x: number, y: number) => Vec3 {
  const read = (m: Float64Array): ((x: number, y: number) => number) =>
    sampler(g, radius > 0 ? boxBlur(m, g.nx, g.ny, radius) : m);
  const rgb = [read(cover.color[0]), read(cover.color[1]), read(cover.color[2])] as const;
  const white = cover.snow ? read(cover.snow) : () => 0;
  const blue = cover.shade ? read(cover.shade) : () => 0;
  const trees = read(cover.forest);
  return (x, y) => {
    const s = white(x, y);
    const k = radius > 1 ? ramp(0.3, 0.7, s) : s;
    const sky = k > 0 ? blue(x, y) : 0;
    const dark = canopy ? 0.9 * ramp(0.1, 0.6, trees(x, y)) : 0;
    const at = (c: 0 | 1 | 2): number => {
      const v = rgb[c](x, y);
      const land = v + ((canopy?.[c] ?? v) - v) * dark;
      return land + (SNOW[c] + (SNOW_SHADE[c] - SNOW[c]) * sky - land) * k;
    };
    return [at(0), at(1), at(2)];
  };
}
