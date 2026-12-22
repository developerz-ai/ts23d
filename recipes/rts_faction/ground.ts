// The faction scene's own dressing (everything that is not a roster asset):
//  - `forecourt`: where the garrison has worn the salt flat (flat.ts) dark, a gravel road from the
//    gate out through the wall, a gravel hardstand, two track ruts from the hardstand back to the
//    road, an oil stain under the tank;
//  - `stores`: fuel drums and crates stacked by the park (parts kit).
// The wall round it is perimeter.ts.
// All static, all on the trim sheet: one draw with the scene's static body.

import {
  type BuildContext,
  box,
  cylinder,
  dmath,
  hex,
  type Mesh,
  merge,
  place,
  planar,
  type Vec2,
  type Vec3,
  valueNoise,
} from '@developerz.ai/ts23d';
import { resample, spline } from '../_lib/creature/curve.ts';
import { smooth, tint, unitNoise } from '../_lib/finish/field.ts';
import { barrel, crate } from '../_parts/index.ts';
import { drift, saltbush } from './drifts.ts';
import { PLATE, ragged, saltFlat, sheet } from './flat.ts';

/** Salt dust carried onto the gravel's edges. */
const SALT_DUST = hex('#b3aa97');
const GRAVEL = hex('#8f8676');
const RUT = hex('#6f6656');
const PRINT = hex('#675d4f');
const OIL = hex('#2a2622');
/** Far-LOD stand-ins for the parts kit's drum (painted steel) and crate (pine). */
const DRUM = hex('#7a2a22');
const CRATE = hex('#e8e0d0');

const { x1: X1, y1: Y1 } = PLATE;
/** Road from the gate (+X) through the wall: centre line y = 0. */
export const ROAD = { x0: -2.6, x1: X1 - 0.35, half: 1.5 } as const;
/** Tank hardstand centre and half sizes. */
export const PARK = { x: 7.4, y: -6.8, hx: 3.9, hy: 2.3 } as const;
/** Middle of the hall in plan. */
export const HALL: Vec2 = [-8, 0];
/** The wall's inner line. */
export const WALL = { x: 13.1, y: -11.2 } as const;

/** Distance from p to segment a–b in plan. */
function toSegment(p: Vec3, a: Vec2, b: Vec2): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.min(
    1,
    Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)),
  );
  return dmath.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
}

/** The tank's way from the hardstand back to the road (centre line, plan). */
const TRACK_WAY: readonly Vec2[] = [
  [PARK.x - 2.2, PARK.y],
  [2.6, PARK.y],
  [1.1, PARK.y + 0.7],
  [0.3, PARK.y + 2.0],
  [0.2, -3.6],
  [0.9, -1.6],
];

/** A ribbon `w` wide along `path` offset `off` to its left, `z` above the ground. */
function ribbon(path: readonly Vec2[], off: number, w: number, z: number, color: Vec3): Mesh {
  const side = (i: number, d: number): Vec3 => {
    const a = path[Math.max(0, i - 1)] as Vec2;
    const b = path[Math.min(path.length - 1, i + 1)] as Vec2;
    const l = dmath.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const p = path[i] as Vec2;
    return [p[0] - ((b[1] - a[1]) / l) * d, p[1] + ((b[0] - a[0]) / l) * d, z];
  };
  const quads: Mesh[] = [];
  for (let i = 0; i + 1 < path.length; i++)
    quads.push(
      planar({
        points: [
          side(i, off - w / 2),
          side(i + 1, off - w / 2),
          side(i + 1, off + w / 2),
          side(i, off + w / 2),
        ],
        color,
        strip: 'concrete',
      }),
    );
  return merge(quads);
}

/** Pitch of the track's links (m). */
const LINK = 0.16;

/** One rut: pressed salt, not laid earth, with the bars its links printed; it fades at the road. */
function rut(ctx: BuildContext, off: number): Mesh[] {
  const end = TRACK_WAY[TRACK_WAY.length - 1] as Vec2;
  const faded = (m: Mesh, most: number): Mesh =>
    tint(m, SALT_DUST, (p) =>
      Math.max(most, 0.9 * (1 - smooth(1.2, 3.2, dmath.hypot(p[0] - end[0], p[1] - end[1])))),
    );
  const way = spline(
    TRACK_WAY.map(([x, y]): Vec3 => [x, y, 0]),
    ctx.pick([5, 2, 1]),
  );
  const line = way.map((p): Vec2 => [p[0], p[1]]);
  const bed = faded(ribbon(line, off, 0.46, 0.006, RUT), 0.3);
  if (ctx.lod > 0) return [bed];
  // Grouser prints a link apart, some of them already scuffed out.
  const rng = ctx.rng.fork(`prints_${off}`);
  const total = line.slice(1).reduce((s, p, i) => {
    const a = line[i] ?? p;
    return s + dmath.hypot(p[0] - a[0], p[1] - a[1]);
  }, 0);
  const n = Math.floor(total / LINK);
  const dense = resample(way, 2 * n + 1).map((p): Vec2 => [p[0], p[1]]);
  const prints: Mesh[] = [];
  for (let i = 1; i + 1 < dense.length; i += 2) {
    if (rng.next() < 0.2) continue;
    const [a, b] = [dense[i] ?? end, dense[i + 1] ?? end];
    prints.push(faded(ribbon([a, b], off, rng.range(0.34, 0.44), 0.009, PRINT), 0.1));
  }
  return [bed, ...prints];
}

/** Where the garrison walks and drives: 0 untouched salt … 1 trodden dark. */
function worn(p: Vec3): number {
  const spot = (x: number, y: number, rx: number, ry: number): number =>
    1 - smooth(0.4, 1, dmath.hypot((p[0] - x) / rx, (p[1] - y) / ry));
  const line = (a: Vec2, b: Vec2, r: number): number => 1 - smooth(0.3 * r, r, toSegment(p, a, b));
  const way = Math.min(...TRACK_WAY.slice(1).map((b, i) => toSegment(p, TRACK_WAY[i] as Vec2, b)));
  // Kept tight: a forecourt trodden everywhere reads as a darker floor, not as wear.
  return Math.max(
    spot(-1.6, 0, 2.4, 3.6),
    spot(5.6, 0, 1.6, 2.6),
    0.9 * spot(PARK.x, PARK.y, PARK.hx + 1.2, PARK.hy + 1.2),
    // The Delvers' path from the gate to the deposit, and their pitch in front of it.
    0.85 * line([0, 2], [4.6, 5.2], 1.1),
    0.95 * spot(5.4, 5.9, 1.9, 1.5),
    0.7 * line([PARK.x - 3, PARK.y - PARK.hy - 0.9], [PARK.x + 3, PARK.y - PARK.hy - 0.9], 1.2),
    0.75 * line([WALL.x - 2.2, 1.5], [WALL.x - 2.2, 4.2], 0.9),
    0.95 * (1 - smooth(0.9, 2.0, way)),
    0.85 *
      (1 - smooth(ROAD.half - 0.2, ROAD.half + 0.7, Math.abs(p[1]))) *
      (p[0] > ROAD.x0 ? 1 : 0),
  );
}

/** The hall's plinth, its towers, the deposit's rock and the gravel: ground something lies on. */
export function taken(p: Vec3): number {
  const inHall = p[0] < -2.4 && p[0] > -13.6 && Math.abs(p[1]) < 7.7;
  const inTower = dmath.hypot(p[0] + 13, Math.abs(p[1]) - 7) < 2.2;
  const inRock = dmath.hypot(p[0] - 7.2, p[1] - 8.3) < 1.9;
  const inWall = p[0] > WALL.x - 0.3 || p[1] < WALL.y + 0.3;
  // Under laid gravel: a ridge half trodden out stood up through it in white shards.
  const inPad = Math.abs(p[0] - PARK.x) < PARK.hx && Math.abs(p[1] - PARK.y) < PARK.hy;
  const inRoad = p[0] > ROAD.x0 && Math.abs(p[1]) < ROAD.half;
  return inHall || inTower || inRock || inWall || inPad || inRoad ? 1 : 0;
}

/** Ground no ridge of the salt shows on: what is taken, and the earth the hall lays round itself
 *  (`hall_apron`: 1 m deep before the porch, 2 m at the sides and round the rear towers). */
const covered = (p: Vec3): number => {
  const [u, v] = [Math.abs((p[0] - HALL[0] - 1) / 8.3), Math.abs((p[1] - HALL[1]) / 9.8)];
  const tower = dmath.hypot(p[0] - HALL[0] + 5, Math.abs(p[1] - HALL[1]) - 7);
  return u * u * u + v * v * v < 1 || tower < 3.2 ? 1 : taken(p);
};

/** The hall's front plinth line. */
const FOOT = -3 + 0.32;
/** Salt blown against the hall's plinth and the inside of the perimeter: name, from, to, reach (m).
 *  A bank lies on the left of its run (drifts.ts), so each runs with its wall on the right. */
export const DRIFTS: readonly (readonly [string, Vec2, Vec2, number])[] = [
  ['hall_l', [FOOT, 7.3], [FOOT, 2.4], 0.7],
  ['hall_r', [FOOT, -2.4], [FOOT, -7.3], 0.7],
  ['hall_side', [-11, 7.32], [-3.2, 7.32], 0.8],
  ['hall_far', [-3.2, -7.32], [-11, -7.32], 0.8],
  ['wall_x', [WALL.x - 0.26, 3.4], [WALL.x - 0.26, Y1 - 1.2], 0.75],
  ['wall_y', [2.2, WALL.y + 0.26], [WALL.x - 0.8, WALL.y + 0.26], 0.6],
];

export function forecourt(ctx: BuildContext): void {
  const fine = unitNoise(valueNoise(ctx.rng.fork('gravel_dust'), { scale: 0.7, octaves: 2 }));
  const fray = unitNoise(valueNoise(ctx.rng.fork('gravel_edge'), { scale: 0.9, octaves: 2 }));
  ctx.part(
    'ground',
    merge([
      saltFlat(ctx, worn, covered),
      ...DRIFTS.map(([key, a, b, deep]) => drift(ctx, key, a, b, deep)),
    ]),
  );
  const bush = saltbush(
    ctx,
    (p) =>
      worn(p) < 0.05 && taken(p) === 0 && (p[0] < -3 || p[1] > 9.6 || p[0] > 10.5 || p[1] < -9.6),
  );
  if (bush) ctx.part('saltbush', bush);
  // Gravel road and hardstand, 3 mm proud; darker and rougher than the salt, dustier at the edges.
  const gravel = (key: string, r: readonly [number, number, number, number]): Mesh =>
    ragged(
      tint(sheet(ctx, key, r, 0.003, 'gravel', GRAVEL, 0.6), SALT_DUST, (p) => {
        const edge = Math.min(p[0] - r[0], r[2] - p[0], p[1] - r[1], r[3] - p[1]);
        return 0.6 * (1 - smooth(0, 0.7, edge)) + 0.2 * fine(p);
      }),
      r,
      0.42,
      fray,
    );
  ctx.part('paths', gravel('road', [ROAD.x0, -ROAD.half, ROAD.x1, ROAD.half]));
  const pad = gravel('pad', [
    PARK.x - PARK.hx,
    PARK.y - PARK.hy,
    PARK.x + PARK.hx,
    PARK.y + PARK.hy,
  ]);
  ctx.part(
    'paths_tank',
    merge([
      // Oil and soot under the engine, at the hull's rear.
      tint(
        pad,
        OIL,
        (p) => 0.75 * (1 - smooth(0.25, 1, dmath.hypot(p[0] - PARK.x + 1.6, p[1] - PARK.y) / 1.1)),
      ),
      // Two ruts where it drives in and out: tracks 0.46 m wide at 2.45 m centres.
      ...(ctx.lod < 2 ? [1.225, -1.225].flatMap((off) => rut(ctx, off)) : []),
    ]),
  );
}

export function stores(ctx: BuildContext): void {
  // Scene dressing sits one LOD below the parts kit's own (a drum is 3 cm of this 30 m scene);
  // far, a drum is a six-sided post and a crate a box.
  const far = ctx.lod === 2;
  const lod = ctx.lod === 0 ? 1 : 2;
  const drum = far
    ? cylinder({ radius: 0.29, length: 0.88, segments: 6, at: [0, 0, 0.44], color: DRUM })
    : barrel.mesh({ style: 'steel' }, lod);
  const boxOf = (size: Vec3): Mesh =>
    far ? box({ size, color: CRATE, strip: 'pine', omit: ['bottom'] }) : crate.mesh({ size }, lod);
  const big = boxOf([1.0, 0.7, 0.6]);
  const small = boxOf([0.7, 0.5, 0.45]);
  const at = (m: Mesh, x: number, y: number, z = 0, yaw = 0): Mesh =>
    place(m, { at: [x, y, z], yaw });
  // Fuel point behind the hardstand: five drums; ammunition and spares beside it.
  const [fx, fy] = [PARK.x + 2.2, PARK.y - PARK.hy - 1.0];
  const [cx, cy] = [PARK.x - 2.6, PARK.y - PARK.hy - 1.1];
  ctx.part(
    'stores',
    merge([
      at(drum, fx, fy),
      at(drum, fx + 0.63, fy + 0.08),
      at(drum, fx + 0.3, fy - 0.57),
      at(drum, fx + 1.28, fy - 0.1),
      at(drum, fx + 0.95, fy - 0.68),
      at(big, cx, cy, 0, 0.12),
      at(big, cx + 1.15, cy + 0.05, 0, -0.06),
      at(small, cx + 0.5, cy + 0.02, 0.6, 0.3),
      at(small, cx - 0.2, cy + 1.0, 0, 0.8),
    ]),
  );
}
