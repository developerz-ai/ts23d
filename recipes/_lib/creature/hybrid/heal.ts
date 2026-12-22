// A clone stamp in metres: skin under a mask takes the coat of the skin a step away (grain,
// relief and roughness together), then the tone of its own surroundings. It takes an old mark out
// of a model's maps without leaving a smooth patch, which is what repainting one colour does.

import type { Vec3 } from '@developerz.ai/ts23d';
import { each, type Maps } from './paint.ts';
import { frameOf, point, type Surface } from './surface.ts';

export interface Heal {
  /** 0..1 per position: what is replaced. */
  readonly mask: (p: Vec3) => number;
  /** From a masked place to the skin it copies, metres. A straight step may leave a curved body:
   *  the first that lands on whole skin is taken, else the one that comes nearest. */
  readonly steps: readonly Vec3[];
  /** Metres the tone is averaged over on either side. */
  readonly tone: number;
}

export function heal(maps: Maps, o: Heal): void {
  const skin = marked(maps.skin, o);
  const mean = meanColour(maps, skin.whole, o.tone);
  const fresh = skin.masked.map(([t, m]): [number, Vec3] => {
    const p = point(maps.skin, t);
    const [was, from] = [maps.colour(t), donor(maps.skin, skin.grid, p, o.steps)];
    if (from < 0) return [t, was];
    const c = maps.colour(from);
    const gain = toneGain(mean(p), mean(point(maps.skin, from)));
    const mix = (k: 0 | 1 | 2) => was[k] * (1 - m) + c[k] * gain[k] * m;
    return [t, [mix(0), mix(1), mix(2)]];
  });
  for (const [t, c] of fresh) maps.setColour(t, c);

  const coarse = marked(maps.coarse, o);
  const relief = coarse.masked.map(([t, m]) => {
    const from = donor(maps.coarse, coarse.grid, point(maps.coarse, t), o.steps);
    return { t, ...skinFrom(maps, t, from < 0 ? t : from, m) };
  });
  for (const { t, slope, rough } of relief) {
    maps.setSlope(t, slope[0], slope[1]);
    maps.orm.data[t * 4 + 1] = Math.round(rough);
  }
}

/** Relief and roughness of `from` laid at `t` by `m`: the slope goes over as a direction on the
 *  animal, because the two places may lie turned in the map. */
function skinFrom(maps: Maps, t: number, from: number, m: number) {
  const [[u, v], [su, sv]] = [maps.slope(t), maps.slope(from)];
  const [right, up] = frameOf(maps.coarse, from);
  const [toRight, toUp] = frameOf(maps.coarse, t);
  const g: Vec3 = [
    su * right[0] + sv * up[0],
    su * right[1] + sv * up[1],
    su * right[2] + sv * up[2],
  ];
  const rough = (o: number) => maps.orm.data[o * 4 + 1] ?? 0;
  return {
    slope: [u * (1 - m) + dot(g, toRight) * m, v * (1 - m) + dot(g, toUp) * m] as const,
    rough: rough(t) * (1 - m) + rough(from) * m,
  };
}

/** Per channel: how much brighter one neighbourhood is than another. */
function toneGain(here: Vec3 | null, there: Vec3 | null): Vec3 {
  if (!here || !there) return [1, 1, 1];
  const gain = (k: 0 | 1 | 2) => Math.min(1.8, Math.max(0.5, here[k] / Math.max(there[k], 1e-4)));
  return [gain(0), gain(1), gain(2)];
}

/** Metres across one cell of the look-up grid, how many cells off a step may land at all, and
 *  the distance that counts as landing on the skin. */
const CELL = 0.01;
const RINGS = 6;
const LANDED = 0.012;
type Grid = Map<number, number[]>;
/** One number per grid cell: a creature is under ±2048 cells from the origin on every axis. */
const SPAN = 4096;
const pack = (x: number, y: number, z: number): number =>
  ((x + SPAN / 2) * SPAN + y + SPAN / 2) * SPAN + z + SPAN / 2;
const cellKey = (p: Vec3, size: number, i = 0, j = 0, k = 0): number =>
  pack(Math.floor(p[0] / size) + i, Math.floor(p[1] / size) + j, Math.floor(p[2] / size) + k);

function marked(s: Surface, o: Heal) {
  const masked: [number, number][] = [];
  const whole: number[] = [];
  each(s, (t, p) => {
    const m = o.mask(p);
    if (m > 0) masked.push([t, m]);
    else whole.push(t);
  });
  const lo = [1e9, 1e9, 1e9];
  const hi = [-1e9, -1e9, -1e9];
  for (const [t] of masked)
    for (const step of o.steps)
      for (const [k, c] of add(point(s, t), step).entries()) {
        lo[k] = Math.min(lo[k] ?? c, c - CELL * RINGS);
        hi[k] = Math.max(hi[k] ?? c, c + CELL * RINGS);
      }
  const grid: Grid = new Map();
  for (const t of whole) {
    const p = point(s, t);
    if (p.some((c, k) => c < (lo[k] ?? 0) || c > (hi[k] ?? 0))) continue;
    const key = cellKey(p, CELL);
    const cell = grid.get(key);
    if (cell) cell.push(t);
    else grid.set(key, [t]);
  }
  return { masked, whole, grid };
}

/** The whole skin one texel copies: the first step that lands, else the nearest miss; -1 if none. */
function donor(s: Surface, grid: Grid, p: Vec3, steps: readonly Vec3[]): number {
  let [best, found] = [Number.POSITIVE_INFINITY, -1];
  for (const step of steps) {
    const at = nearest(s, grid, add(p, step));
    if (at.off < best) [best, found] = [at.off, at.texel];
    if (at.off < LANDED) break;
  }
  return found;
}

/** The unmasked texel nearest a place, and how far off it lies. */
function nearest(s: Surface, grid: Grid, p: Vec3): { texel: number; off: number } {
  let [best, texel] = [Number.POSITIVE_INFINITY, -1];
  for (let ring = 0; ring <= RINGS && texel < 0; ring++)
    for (let i = -ring; i <= ring; i++)
      for (let j = -ring; j <= ring; j++)
        for (let k = -ring; k <= ring; k++) {
          if (Math.max(Math.abs(i), Math.abs(j), Math.abs(k)) !== ring) continue;
          for (const t of grid.get(cellKey(p, CELL, i, j, k)) ?? []) {
            const d = sub(point(s, t), p);
            if (dot(d, d) < best) [best, texel] = [dot(d, d), t];
          }
        }
  return { texel, off: Math.sqrt(best) };
}

/** The average colour of the listed texels round a place, over about `cell` metres. */
export function meanColour(
  maps: Maps,
  texels: Iterable<number>,
  cell: number,
): (p: Vec3) => Vec3 | null {
  const sums = new Map<number, [number, number, number, number]>();
  for (const t of texels) {
    const [k, c] = [cellKey(point(maps.skin, t), cell), maps.colour(t)];
    const s = sums.get(k);
    if (!s) sums.set(k, [c[0], c[1], c[2], 1]);
    else {
      s[0] += c[0];
      s[1] += c[1];
      s[2] += c[2];
      s[3]++;
    }
  }
  return (at) => {
    // Trilinear between the eight cells whose centres lie round the place: the gain has no steps.
    const p = sub(at, [cell / 2, cell / 2, cell / 2]);
    const f = p.map((c) => c / cell - Math.floor(c / cell));
    let [r, g, b, count] = [0, 0, 0, 0];
    for (let n = 0; n < 8; n++) {
      const [i, j, k] = [n & 1, (n >> 1) & 1, n >> 2];
      const s = sums.get(cellKey(p, cell, i, j, k));
      if (!s) continue;
      const w = [i, j, k].reduce((m, on, a) => m * (on ? (f[a] ?? 0) : 1 - (f[a] ?? 0)), 1);
      r += s[0] * w;
      g += s[1] * w;
      b += s[2] * w;
      count += s[3] * w;
    }
    return count > 0 ? [r / count, g / count, b / count] : null;
  };
}

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Steps square off a stroke, at the given multiples of the animal's height `h`. */
export const across = (normal: Vec3, by: readonly number[], h: number): Vec3[] =>
  by.map((k) => [normal[0] * k * h, normal[1] * k * h, normal[2] * k * h]);
