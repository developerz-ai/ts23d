// The mountain tile's height field: which window of an endless seeded alpine range the tile shows,
// and how water and frost shaped it.
//   1. `fieldHeight`: the range before erosion, a function of world position (tile point +
//      `offset`): massifs of ridged noise either side of a flat-floored glacial trough.
//   2. `tileField`: the massifs rise while running water cuts them (_lib/terrain/fluvial.ts), so
//      gullies join, drain to the river and leave spurs and arêtes between them. Hard and soft beds
//      stand at different slopes (cliff bands and ledges); the debris the cliffs shed lies as scree
//      on the slopes below; a few droplets round the gully floors.
// The tile is cropped out of a wider eroded grid, so its border row is an interior row of the
// erosion like any other and the cut shows no edge effect.

import {
  dmath,
  fbm,
  gradientNoise2,
  hydraulicErosion,
  type Rng,
  ridged,
  slopeMap,
  type TerrainGrid,
  terrainGrid,
  thermalErosion,
  warp,
} from '@developerz.ai/ts23d';
import { carve, talus } from '../_lib/terrain/fluvial.ts';
import { gridMap, ramp } from '../_lib/terrain/maps.ts';
import { unitsUp } from '../_lib/terrain/strata.ts';
import { type Rock, stackFoot } from './geology.ts';

/** Altitude (m above sea level) of z = 0. */
export const DATUM = 1560;
const HALF = 1000;
export const RECT = [-HALF, -HALF, HALF, HALF] as const;
/** Grid cells across the tile (~7.8 m) and the extra cells eroded round it (250 m). */
const CELLS = 256;
const MARGIN = 32;

export interface FieldParams {
  /** Unit direction of the main valley in plan (through the field's origin), downstream. */
  readonly valley: readonly [number, number];
  /** Altitude of the river where the valley passes the field's origin, m. */
  readonly floor: number;
  /** Rise of the ridges over the floor, m. */
  readonly relief: number;
  /** Where the tile's centre sits in the field, m: which window of the range the tile shows. */
  readonly offset: readonly [number, number];
  /** The rock it is cut from: hard units stand as cliffs, soft ones as ledges. */
  readonly rock: Rock;
}

/** Half-width of the flat valley floor, m, and how far up the sides the trough shape reaches. */
export const FLOOR = 95;
const TROUGH = 620;
/** Fall of the river along the valley, rise over run (2.5 % is a steep alpine valley river). */
export const GRADE = 0.025;

/** The valley's frame at a tile point: metres along it (downstream) and across its centre line. */
export function valleyFrame(
  rng: Rng,
  p: Readonly<FieldParams>,
): (x: number, y: number) => readonly [number, number] {
  const [vx, vy] = p.valley;
  const [ox, oy] = p.offset;
  const bend = fbm(gradientNoise2(rng.fork('warp-x')), { scale: 900, octaves: 2 });
  return (tx, ty) => {
    const x = tx + ox;
    const y = ty + oy;
    const along = x * vx + y * vy;
    return [along, -x * vy + y * vx - 300 * bend(along * 0.7, 0)];
  };
}

/** The point of the valley's centre line `along` metres down it, in tile coordinates. */
export function valleyPoint(
  rng: Rng,
  p: Readonly<FieldParams>,
): (along: number) => [number, number] {
  const [vx, vy] = p.valley;
  const bend = fbm(gradientNoise2(rng.fork('warp-x')), { scale: 900, octaves: 2 });
  return (along) => {
    const side = 300 * bend(along * 0.7, 0);
    return [along * vx - side * vy - p.offset[0], along * vy + side * vx - p.offset[1]];
  };
}

/** The river's water level at a tile point: a plane falling downstream, z relative to `DATUM`. */
export function riverLevel(p: Readonly<FieldParams>): (x: number, y: number) => number {
  const [vx, vy] = p.valley;
  const [ox, oy] = p.offset;
  return (x, y) => p.floor - DATUM - GRADE * ((x + ox) * vx + (y + oy) * vy);
}

/**
 * The uneroded field in tile coordinates, z relative to `DATUM`: the river's plane on the flat
 * floor, rising through the trough's sides to massifs of ridged multifractal noise (sharp
 * ridgelines, smooth lows), domain-warped so ranges fold.
 */
export function fieldHeight(rng: Rng, p: Readonly<FieldParams>): (x: number, y: number) => number {
  const [ox, oy] = p.offset;
  const frame = valleyFrame(rng, p);
  const level = riverLevel(p);
  const wx = fbm(gradientNoise2(rng.fork('warp-x')), { scale: 900, octaves: 3 });
  const wy = fbm(gradientNoise2(rng.fork('warp-y')), { scale: 900, octaves: 3 });
  const range = warp(
    ridged(gradientNoise2(rng.fork('range')), { scale: 1700, octaves: 6, gain: 0.35 }),
    wx,
    wy,
    350,
  );
  const hills = fbm(gradientNoise2(rng.fork('hills')), { scale: 260, octaves: 4 });
  return (tx, ty) => {
    const across = Math.abs(frame(tx, ty)[1]);
    const side = ramp(FLOOR, TROUGH, across);
    // The floor dishes up 5 m to its edges; the river's own bed is cut later (river.ts).
    const dish = 5 * dmath.pow(Math.min(1, across / FLOOR), 2);
    const x = tx + ox;
    const y = ty + oy;
    return (
      level(tx, ty) +
      dish +
      side * (p.relief * range(x, y) + 90 * hills(x, y)) +
      0.12 * Math.max(0, across - FLOOR) * (1 - side)
    );
  };
}

/** The `margin`-point border cut off a grid: the inner points, with their flow and deposit. */
export function crop(g: TerrainGrid, margin: number): TerrainGrid {
  const [x0, y0, x1, y1] = g.rect;
  const sx = (x1 - x0) / (g.nx - 1);
  const sy = (y1 - y0) / (g.ny - 1);
  const nx = g.nx - 2 * margin;
  const ny = g.ny - 2 * margin;
  const cut = (m: Float64Array): Float64Array => {
    const out = new Float64Array(nx * ny);
    for (let j = 0; j < ny; j++)
      out.set(m.subarray((j + margin) * g.nx + margin, (j + margin) * g.nx + margin + nx), j * nx);
    return out;
  };
  return {
    nx,
    ny,
    rect: [x0 + margin * sx, y0 + margin * sy, x1 - margin * sx, y1 - margin * sy],
    z: cut(g.z),
    ...(g.flow ? { flow: cut(g.flow) } : {}),
    ...(g.deposit ? { deposit: cut(g.deposit) } : {}),
  };
}

/** Passes of rising and cutting, and the share of the relief that rises during them. */
const PASSES = 45;
const RISING = 0.75;

/**
 * The tile's working grid (256 cells, ~7.8 m), cropped from the eroded tile + margin. `deposit`
 * is the scree cover, 0..1.
 */
export function tileField(rng: Rng, p: Readonly<FieldParams>): TerrainGrid {
  const pad = (HALF * MARGIN * 2) / CELLS;
  const frame = valleyFrame(rng, p);
  const level = riverLevel(p);
  const wide = terrainGrid({
    rect: [RECT[0] - pad, RECT[1] - pad, RECT[2] + pad, RECT[3] + pad],
    cells: CELLS + 2 * MARGIN,
    height: fieldHeight(rng, p),
  });
  // The massif over the river's plane: the part that rises and is cut.
  const over = gridMap(wide, (x, y, k) => Math.max(0, (wide.z[k] ?? 0) - level(x, y) - 5));
  const foot = stackFoot(rng, p.rock);
  const feet = gridMap(wide, foot);
  const grit = fbm(gradientNoise2(rng.fork('grit')), { scale: 90, octaves: 3 });
  // Rock is not equally sound everywhere. It is crushed along faults, a few hundred metres apart and
  // never evenly, where the big gullies form; between them stand massive buttresses that shed water
  // without a gully. With hardness that varied at one scale only, water spaced the spurs like teeth.
  const strain = fbm(gradientNoise2(rng.fork('faults')), { scale: 700, octaves: 2 });
  const sound = fbm(gradientNoise2(rng.fork('sound')), { scale: 380, octaves: 2 });
  const crushed = gridMap(wide, (x, y) => dmath.exp(-dmath.pow(strain(x, y) / 0.045, 2)));
  const massive = gridMap(wide, (x, y) => ramp(0.02, 0.3, sound(x, y)));
  // Loose ground at the foot of the walls (moraine, old scree) lies at half the slope of rock: it
  // lays aprons between the spurs, where bare rock to the floor broke into a row of even fingers.
  const firm = gridMap(
    wide,
    (x, y, k) =>
      (1 + 0.3 * grit(x, y)) *
      (1 - 0.35 * (crushed[k] ?? 0)) *
      (1 + 0.7 * (massive[k] ?? 0)) *
      (0.5 + 0.5 * ramp(FLOOR, FLOOR + 230, Math.abs(frame(x, y)[1]))),
  );
  const unitAt = unitsUp(p.rock.units);
  const cut = carve(
    {
      ...wide,
      z: gridMap(wide, (x, y, k) => {
        const o = over[k] ?? 0;
        const sunk = 0.7 * (1 - RISING) * o * (crushed[k] ?? 0);
        return (
          (wide.z[k] ?? 0) - RISING * o - sunk + 5 * grit(x * 2.7, y * 2.7) * Math.min(1, o / 20)
        );
      }),
    },
    {
      steps: PASSES,
      incision: gridMap(
        wide,
        (_x, _y, k) => 0.11 * (1 + 1.2 * (crushed[k] ?? 0)) * (1 - 0.75 * (massive[k] ?? 0)),
      ),
      uplift: over.map((o) => (1.8 * RISING * o) / PASSES),
      stand: (k, z) => unitAt(z - (feet[k] ?? 0)).stand * (firm[k] ?? 1),
      fixed: Uint8Array.from(gridMap(wide, (x, y) => (Math.abs(frame(x, y)[1]) < FLOOR ? 1 : 0))),
    },
  );
  const shed = talus(cut, { cliff: 1.1, repose: 0.72, depth: 10 });
  let g = hydraulicErosion(shed.grid, rng.fork('erosion'), { droplets: 50000 });
  g = thermalErosion(g, { talus: 2.2, iterations: 4 });
  // Frost breaks what stands steep into ribs and notches: erosion alone leaves its walls smooth.
  const ribs = ridged(gradientNoise2(rng.fork('ribs')), { scale: 62, octaves: 3 });
  const steep = slopeMap(g);
  const rough = (x: number, y: number, k: number): number =>
    (g.z[k] ?? 0) + 16 * (ribs(x, y) - 0.5) * ramp(0.65, 1.15, steep[k] ?? 0);
  // The river carries off what the torrents wash onto its floor: a fan may stand at the valley's edge.
  const planed = (x: number, y: number): number => {
    const across = Math.abs(frame(x, y)[1]);
    return level(x, y) + 3 + 5 * dmath.pow(across / FLOOR, 2) + Math.max(0, across - 0.7 * FLOOR);
  };
  g = {
    ...g,
    z: gridMap(g, (x, y, k) =>
      Math.abs(frame(x, y)[1]) < FLOOR ? Math.min(rough(x, y, k), planed(x, y)) : rough(x, y, k),
    ),
  };
  return crop({ ...g, deposit: shed.cover }, MARGIN);
}
