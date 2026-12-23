// How a male fern's fronds stand and what a year has done to them: turned round the crown by the golden
// angle and arched over, one of last year's fallen flat, a few torn or browned. fern.ts draws them.

import { dmath, type Rng, type Vec3 } from '@developerz.ai/ts23d';
import { add, mul, sub, unit } from './cards.ts';

export interface FernParams {
  /** Spread (X, Y) and height, metres. */
  readonly size: Vec3;
  readonly fronds: number;
  /** Longest frond, metres, its blade's full width, and pinna pairs. */
  readonly frond: number;
  readonly width: number;
  readonly pairs: number;
  /** Turn added from root to tip, degrees: how far the fronds arch over. */
  readonly arch: number;
  readonly croziers: number;
}

const rad = (d: number): number => (d * Math.PI) / 180;
export const GOLDEN = Math.PI * (3 - Math.sqrt(5));
/** Share of a frond that is bare stalk below the lowest pinna. */
export const STALK = 0.13;

export interface Frond {
  readonly yaw: number;
  readonly length: number;
  readonly width: number;
  readonly lean: number;
  readonly arch: number;
  readonly sway: number;
  readonly tint: Vec3;
  readonly cell: number;
  /** Last year's: brown, and fallen flat. */
  readonly dead?: boolean;
  /** Pinnae a deer or the wind took: from and to (share of the blade), and the side. */
  readonly torn?: readonly [number, number, 1 | -1];
  /** Browned from here to the tip, share of the blade. */
  readonly browned?: number;
}

/** What has happened to single fronds, counted from the outermost. */
const HURT: readonly Pick<Frond, 'torn' | 'browned'>[] = [
  {},
  { torn: [0.46, 0.66, 1], browned: 0.86 },
  { browned: 0.7 },
  { torn: [0.3, 0.44, -1] },
];

export function grow(rng: Rng, p: FernParams): Frond[] {
  const alive = Array.from({ length: p.fronds }, (_, i): Frond => {
    const ring = (i + 0.5) / p.fronds;
    const v = rng.range(0.78, 0.98);
    const size = (1 - 0.22 * (1 - ring)) * rng.range(0.86, 1);
    return {
      yaw: i * GOLDEN + rng.range(-0.2, 0.2),
      length: p.frond * size,
      width: p.width * size * rng.range(0.92, 1.05),
      lean: 9 + 33 * ring + rng.range(-4, 4),
      arch: p.arch * (0.55 + 0.6 * ring) * rng.range(0.85, 1.15),
      sway: rng.range(-0.22, 0.22),
      // The inner fronds are the young, yellower ones.
      tint: [v * (1 - 0.12 * ring), v, v * (0.9 - 0.1 * ring)],
      cell: i,
      ...HURT[p.fronds - 1 - i],
    };
  });
  // A male fern keeps last year's fronds: brown, they lie on the ground round the foot.
  const dead = rng.fork('dead');
  const fallen = {
    yaw: -1.05 + dead.range(-0.1, 0.1),
    // Short of the living ones' reach: longer, it pushed the hero camera back.
    length: p.frond * 0.56,
    width: p.width * 0.86,
    lean: 83,
    arch: 15,
    sway: 0.5,
    tint: [0.96, 0.93, 0.9] as Vec3,
    cell: 0,
    dead: true,
  };
  return [...alive, fallen];
}

export interface Spine {
  readonly at: Vec3;
  readonly dir: Vec3;
  readonly side: Vec3;
}
/** Point, direction and sideways axis at `n + 1` even steps along a frond's rachis. */
export function spine(f: Frond, n: number): Spine[] {
  const fine = 24;
  const out: Spine[] = [];
  let at: Vec3 = [0.022 * dmath.cos(f.yaw), 0.022 * dmath.sin(f.yaw), 0];
  const dirAt = (t: number): { dir: Vec3; side: Vec3 } => {
    const yaw = f.yaw + f.sway * t * t;
    const a = rad(f.lean + f.arch * dmath.pow(t, 1.5));
    return {
      dir: [dmath.sin(a) * dmath.cos(yaw), dmath.sin(a) * dmath.sin(yaw), dmath.cos(a)],
      side: [-dmath.sin(yaw), dmath.cos(yaw), 0],
    };
  };
  for (let k = 0; k <= fine; k++) {
    if (k % (fine / n) === 0) out.push({ at, ...dirAt(k / fine) });
    at = add(at, dirAt((k + 0.5) / fine).dir, f.length / fine);
  }
  return out;
}
export const sample = (s: readonly Spine[], t: number): Spine => {
  const x = Math.min(s.length - 1.0001, Math.max(0, t * (s.length - 1)));
  const [a, b] = [s[Math.floor(x)], s[Math.floor(x) + 1]];
  if (!a || !b) return { at: [0, 0, 0], dir: [0, 0, 1], side: [0, 1, 0] };
  const f = x - Math.floor(x);
  const mix = (p: Vec3, q: Vec3): Vec3 => add(p, sub(q, p), f);
  return { at: mix(a.at, b.at), dir: unit(mix(a.dir, b.dir)), side: unit(mix(a.side, b.side)) };
};
/** Light dies toward the crown: fronds shade each other at the foot. */
export const shade = (f: Frond, t: number): Vec3 => mul(f.tint, 0.45 + 0.55 * Math.min(1, t * 1.6));
