// What lies on the mountain, as one colour per grid point: bare rock in the colours of the units
// that crop out there (the same stack the cut sides show), scree under the cliffs, forest and
// meadow by altitude, aspect and slope, damp gullies, river gravel, and snow. Computed once on the
// tile's own grid; each LOD reads it back averaged over the ground its vertices stand for.

import {
  dmath,
  fbm,
  gradientNoise2,
  hex,
  type Noise2,
  type Rng,
  slopeMap,
  type TerrainGrid,
  type Vec3,
} from '@developerz.ai/ts23d';
import { drainage, drained } from '../_lib/terrain/fluvial.ts';
import { boxBlur, type Cover, cellSize, gridMap, ramp } from '../_lib/terrain/maps.ts';
import { type Geology, unitsUp } from '../_lib/terrain/strata.ts';
import { screeFans } from './scree.ts';

const FOREST = hex('#2f4527');
const FOREST_DRY = hex('#4a5a30');
const MEADOW = hex('#6f7f42');
const ALPINE = hex('#8a8858');
const SCREE = hex('#a8a6a0');
/** Stones that broke off lately: no lichen on them yet. */
const FRESH = hex('#cdc8bc');
const DAMP = hex('#4b4a40');
const GRAVEL = hex('#b3aea2');

export interface CoverInput {
  /** The tile's ground, its river bed cut; `deposit` is the scree cover. */
  readonly grid: TerrainGrid;
  readonly geology: Geology;
  /** Altitude of z = 0, m. */
  readonly datum: number;
  readonly treeline: number;
  /** Snow cover 0..1 at every grid point. */
  readonly snow: Float64Array;
  /** Plan distance to the river's centre line, m, and its half-width at (x, y). */
  readonly river: Float64Array;
  readonly halfWidth: (x: number, y: number) => number;
  /** 0..1: share of the flat floor grazed open instead of wooded. */
  readonly pasture: number;
}

/** How much ground falling toward +Y (north) faces away from the sun, −1..1. */
export function northness(g: TerrainGrid): Float64Array {
  const soft = boxBlur(g.z, g.nx, g.ny, 1);
  const [, sy] = cellSize(g);
  return gridMap(g, (_x, _y, k) => {
    // The first and last rows have no neighbour on one side: they stand in for it themselves.
    const up = k + g.nx < soft.length ? k + g.nx : k;
    const down = k >= g.nx ? k - g.nx : k;
    const run = ((up - down) / g.nx) * sy;
    return Math.max(-1, Math.min(1, (((soft[down] ?? 0) - (soft[up] ?? 0)) / run) * 1.6));
  });
}

/** A rock face's colour after some thousand winters: its unit's own, faded toward one lichen grey. */
export function weathered(rock: Vec3): Vec3 {
  const grey = 0.3 * rock[0] + 0.5 * rock[1] + 0.2 * rock[2];
  const fade = (v: number): number => v * 0.72 + grey * 0.28;
  return [fade(rock[0]), fade(rock[1]), fade(rock[2])];
}

/** The cover, and how much of the rock each grid point shows through it, 0..1. */
export interface RockCover extends Cover {
  readonly bare: Float64Array;
}

export function groundCover(rng: Rng, o: CoverInput): RockCover {
  const g = o.grid;
  const { nx, ny } = g;
  const slope = boxBlur(slopeMap(g), nx, ny, 1);
  const crisp = slopeMap(g);
  const north = northness(g);
  // Water share of each point on a log scale: 0 on a crest, 1 where a whole side valley drains.
  const area = drained(drainage(g.z, nx, ny, cellSize(g)));
  const wet = area.map((a) => Math.min(1, dmath.log(a) / dmath.log(3000)));
  // Hollows darker, crests paler: what the eye reads as relief from far away.
  const wide = boxBlur(boxBlur(g.z, nx, ny, 2), nx, ny, 2);
  const patch: Noise2 = fbm(gradientNoise2(rng.fork('patch')), { scale: 130, octaves: 4 });
  const field: Noise2 = fbm(gradientNoise2(rng.fork('pasture')), { scale: 210, octaves: 3 });
  const n = nx * ny;
  const [r, gr, b] = [new Float64Array(n), new Float64Array(n), new Float64Array(n)];
  const c: [number, number, number] = [0, 0, 0];
  const bare = new Float64Array(n);
  /** What the covers laid so far leave of the rock. */
  let seen = 1;
  const mix = (to: Vec3, w: number): void => {
    seen *= 1 - w;
    for (let k = 0; k < 3; k++) c[k] = (c[k] ?? 0) + ((to[k] ?? 0) - (c[k] ?? 0)) * w;
  };
  const unitAt = unitsUp(o.geology.units);
  const fray: Noise2 = fbm(gradientNoise2(rng.fork('fans')), { scale: 38, octaves: 3 });
  const fans = screeFans({ grid: g, slope, wet, river: o.river }, fray);
  // Snow lies in drifts: the wind packs it in long swells, blue behind each.
  const drift: Noise2 = fbm(gradientNoise2(rng.fork('drift')), { scale: 85, octaves: 3 });
  const shade = gridMap(g, (x, y, k) => {
    const hollow = ramp(-1, 9, (wide[k] ?? 0) - (g.z[k] ?? 0));
    const away = ramp(0.15, 0.95, north[k] ?? 0);
    const swell = ramp(-0.12, 0.3, drift(x * 0.6, y * 1.5));
    return Math.min(1, 0.55 * hollow + 0.3 * away + 0.55 * swell);
  });
  const forest = gridMap(g, (x, y, k) => {
    const z = g.z[k] ?? 0;
    const s = slope[k] ?? 0;
    const p = patch(x, y);
    const alt = z + o.datum + 200 * (north[k] ?? 0) + 90 * p;
    const convex = z - (wide[k] ?? z);
    // Rock of the unit that crops out here.
    const rock = weathered(unitAt(z - o.geology.foot(x, y)).color);
    [c[0], c[1], c[2]] = rock;
    seen = 1;
    // Plants hold on what is not steep; higher up they give way to stony ground.
    const soil = 1 - ramp(0.72, 1.0, s + 0.12 * p);
    const high = ramp(o.treeline + 120, o.treeline + 520, alt);
    const trees =
      soil * (1 - ramp(o.treeline - 130, o.treeline + 40, alt)) * (1 - ramp(0.62, 0.8, s));
    const river = o.river[k] ?? Infinity;
    const half = o.halfWidth(x, y);
    const flat = 1 - ramp(0.1, 0.22, s);
    const open = flat * ramp(0.12 - o.pasture, 0.3 - o.pasture, field(x, y));
    mix(MEADOW, soil);
    mix(ALPINE, soil * ramp(o.treeline - 60, o.treeline + 260, alt));
    mix(SCREE, soil * high * 0.8);
    const fan = fans[k] ?? 0;
    const wooded = trees * (1 - open) * ramp(half + 14, half + 40, river) * (1 - fan);
    mix(p > 0 ? FOREST : FOREST_DRY, wooded * 0.92);
    // Scree cones and aprons, washed out where a torrent runs through them.
    const loose = (g.deposit?.[k] ?? 0) * ramp(0.22, 0.38, s) * (1 - ramp(0.95, 1.15, s));
    mix(SCREE, Math.min(1, loose * 1.8) * (1 - 0.35 * wooded));
    // Where a gully ends, a fan of the wall's own stone.
    mix(
      [0, 1, 2].map((i) => 0.5 * (rock[i] ?? 0) + 0.5 * (FRESH[i] ?? 0)) as unknown as Vec3,
      0.92 * fan,
    );
    // Torrent beds: damp gravel in the gullies.
    mix(DAMP, 0.6 * (1 - fan) * ramp(0.5, 0.8, wet[k] ?? 0) * ramp(0.12, 0.3, s));
    // The river's gravel: a washed strip along each bank, wide bars here and there.
    const bar = 70 * Math.max(0, field(x * 1.7 + 300, y * 1.7 - 200) - 0.05);
    mix(GRAVEL, 0.8 * Math.min(1, bar / 8) * (1 - ramp(half + bar * 0.6, half + bar + 9, river)));
    const relief = 1 + Math.max(-0.42, Math.min(0.24, convex / 26)) + 0.1 * p;
    for (let i = 0; i < 3; i++) c[i] = (c[i] ?? 0) * relief;
    r[k] = Math.min(1, c[0]);
    gr[k] = Math.min(1, c[1]);
    b[k] = Math.min(1, c[2]);
    bare[k] = seen * (1 - (o.snow[k] ?? 0));
    return (
      wooded *
      (1 - (o.snow[k] ?? 0)) *
      ((crisp[k] ?? 0) < 0.8 ? 1 : 0) *
      (1 - ramp(0.55, 0.75, wet[k] ?? 0))
    );
  });
  return { color: [r, gr, b], forest, snow: o.snow, shade, bare };
}
