// What the eye finds on Yosemite's ground, as one colour per point of the survey's own grid:
// granite wherever it is steep (pale fresh sheets, dark weathered ones, black water streaks down
// the walls), talus at their feet, conifer forest on the floor and the gentle rims, dry meadows on
// the flat floor, sand bars along the Merced. No land-cover data: colour follows
// slope, height, drainage and the distance to the river, broken up by noise.

import {
  dmath,
  fbm,
  gradientNoise2,
  hex,
  type Rng,
  slopeMap,
  type TerrainGrid,
  type Vec3,
} from '@developerz.ai/ts23d';
import { type CliffWear, cliffWear } from '../_lib/terrain/cliff.ts';
import { drainage, drained, talus } from '../_lib/terrain/fluvial.ts';
import { boxBlur, type Cover, cellSize, gridMap, ramp } from '../_lib/terrain/maps.ts';

const GRANITE = hex('#a8a49c');
const TALUS = hex('#8f897d');
const FOREST = hex('#2f4328');
const FOREST_DRY = hex('#46552f');
const SCRUB = hex('#6d7045');
const MEADOW = hex('#a39c58');
const MEADOW_DAMP = hex('#7d8a4a');
const SAND = hex('#c2b698');
const STREAK = hex('#4a4640');

export function valleyCover(
  rng: Rng,
  g: TerrainGrid,
  o: {
    /** Height of the valley floor, m. */
    readonly floor: number;
    /** Height over which the domes stand bare (Half Dome's summit is naked granite), m. */
    readonly domes: number;
    readonly river: Float64Array;
    readonly halfWidth: number;
  },
): Cover {
  const { nx, ny } = g;
  const slope = slopeMap(g);
  const water = drained(drainage(g.z, nx, ny, cellSize(g))).map(
    (a) => dmath.log(a) / dmath.log(3000),
  );
  const debris = talus(g, { cliff: 1.15, repose: 0.72, depth: 0 }).cover;
  const wide = boxBlur(boxBlur(g.z, nx, ny, 3), nx, ny, 3);
  const patch = fbm(gradientNoise2(rng.fork('patch')), { scale: 240, octaves: 4 });
  const open = fbm(gradientNoise2(rng.fork('meadow')), { scale: 420, octaves: 3 });
  const wear: CliffWear = {
    noise: fbm(gradientNoise2(rng.fork('granite')), { scale: 1, octaves: 2 }),
    steep: [0.8, 1.3],
    streak: { color: STREAK, width: 30, amount: 0.6 },
    tone: { pale: hex('#cbc6bc'), dark: hex('#78746d'), size: 190 },
  };
  const n = nx * ny;
  const [r, gr, b] = [new Float64Array(n), new Float64Array(n), new Float64Array(n)];
  const c: [number, number, number] = [0, 0, 0];
  const mix = (to: Vec3, w: number): void => {
    for (let k = 0; k < 3; k++) c[k] = (c[k] ?? 0) + ((to[k] ?? 0) - (c[k] ?? 0)) * w;
  };
  const forest = gridMap(g, (x, y, k) => {
    const z = g.z[k] ?? 0;
    const s = slope[k] ?? 0;
    const p = patch(x, y);
    const river = o.river[k] ?? Infinity;
    const rock = Math.max(ramp(0.62, 0.95, s + 0.22 * p), ramp(o.domes, o.domes + 60, z + 40 * p));
    const face = cliffWear(GRANITE, x, y, z, s, 1, wear);
    c[0] = face[0];
    c[1] = face[1];
    c[2] = face[2];
    mix(STREAK, 0.55 * ramp(0.42, 0.65, water[k] ?? 0) * ramp(0.7, 1.1, s));
    mix(SCRUB, (1 - rock) * 0.95);
    // Conifers stand on soil: thick on the floor and the rims, thinning up the talus.
    const flat = (1 - ramp(0.05, 0.12, s)) * (1 - ramp(o.floor + 14, o.floor + 40, z));
    const meadow = flat * ramp(-0.02, 0.12, open(x, y));
    const stand = (1 - rock) * (1 - ramp(0.5, 0.75, s)) * (1 - meadow);
    const wooded =
      stand * ramp(-0.42, -0.12, p + 0.3 * flat) * ramp(o.halfWidth + 6, o.halfWidth + 26, river);
    mix(p > 0.05 ? FOREST_DRY : FOREST, wooded * 0.92);
    mix(open(x * 2.2, y * 2.2) > 0 ? MEADOW : MEADOW_DAMP, meadow * 0.9);
    mix(TALUS, Math.min(1, 2 * (debris[k] ?? 0)) * ramp(0.35, 0.5, s) * (1 - 0.75 * wooded));
    const bar = 45 * Math.max(0, open(x * 2.6 + 90, y * 2.6) - 0.05);
    mix(
      SAND,
      0.75 *
        Math.min(1, bar / 8) *
        (1 - ramp(o.halfWidth + bar * 0.5, o.halfWidth + bar + 14, river)),
    );
    const convex = z - (wide[k] ?? z);
    const relief = 1 + Math.max(-0.36, Math.min(0.2, convex / 60)) + 0.08 * p;
    r[k] = Math.min(1, c[0] * relief);
    gr[k] = Math.min(1, c[1] * relief);
    b[k] = Math.min(1, c[2] * relief);
    return wooded;
  });
  return { color: [r, gr, b], forest };
}
