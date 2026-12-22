// The faction scene's own dressing (everything that is not a roster asset):
//  - `forecourt`: where the garrison has worn the salt flat (flat.ts) dark, a gravel road from the
//    gate out through the wall, a gravel hardstand, two track ruts from the hardstand back to the
//    road, an oil stain under the tank;
//  - `perimeter`: a chest-high wall (1.2 m: plinth course, dressed salt blocks, capstones) along two
//    edges, open where the road leaves, a sandbag post either side of that gap; brine grime and
//    splash darken the plinth and the bottom bags (D592), blown salt banks against its foot;
//  - `stores`: fuel drums and crates stacked by the park (parts kit).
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
import { smooth, tint, unitNoise } from '../_lib/finish/field.ts';
import { pebble } from '../_lib/rts/style.ts';
import { barrel, crate } from '../_parts/index.ts';
import { drift, PLATE, ragged, saltbush, saltFlat, sheet } from './flat.ts';

/** Salt dust carried onto the gravel's edges. */
const SALT_DUST = hex('#b3aa97');
const GRAVEL = hex('#8f8676');
const RUT = hex('#6f6656');
const OIL = hex('#2a2622');
const BLOCK = hex('#cfc4a8');
const CAP = hex('#a99d82');
const SACK = hex('#8f8466');
/** Far-LOD stand-ins for the parts kit's drum (painted steel) and crate (pine). */
const DRUM = hex('#7a2a22');
const CRATE = hex('#e8e0d0');

const { x1: X1, y1: Y1 } = PLATE;
/** Road from the gate (+X) through the wall: centre line y = 0. */
const ROAD = { x0: -2.6, x1: X1 - 0.35, half: 1.5 } as const;
/** Tank hardstand centre and half sizes. */
export const PARK = { x: 7.4, y: -6.8, hx: 3.9, hy: 2.3 } as const;
/** The wall's inner line. */
const WALL = { x: 13.1, y: -11.2 } as const;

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

/** The hall's plinth, its towers, and the deposit's rock: ground something stands on. */
function taken(p: Vec3): number {
  const inHall = p[0] < -2.4 && p[0] > -13.6 && Math.abs(p[1]) < 7.7;
  const inTower = dmath.hypot(p[0] + 13, Math.abs(p[1]) - 7) < 2.2;
  const inRock = dmath.hypot(p[0] - 7.2, p[1] - 8.3) < 1.9;
  const inWall = p[0] > WALL.x - 0.3 || p[1] < WALL.y + 0.3;
  return inHall || inTower || inRock || inWall ? 1 : 0;
}

export function forecourt(ctx: BuildContext): void {
  const fine = unitNoise(valueNoise(ctx.rng.fork('gravel_dust'), { scale: 0.7, octaves: 2 }));
  const fray = unitNoise(valueNoise(ctx.rng.fork('gravel_edge'), { scale: 0.9, octaves: 2 }));
  const foot = -3 + 0.32;
  ctx.part(
    'ground',
    merge([
      saltFlat(ctx, worn, taken),
      // Salt blown against the hall's plinth and the inside of the perimeter.
      drift(ctx, 'hall_l', [foot, 2.4], [foot, 7.3], 0.7),
      drift(ctx, 'hall_r', [foot, -7.3], [foot, -2.4], 0.7),
      drift(ctx, 'hall_side', [-11, 7.32], [-3.2, 7.32], 0.8),
      drift(ctx, 'hall_far', [-3.2, -7.32], [-11, -7.32], 0.8),
      drift(ctx, 'wall_x', [WALL.x - 0.26, Y1 - 1.2], [WALL.x - 0.26, 3.4], 0.75),
      drift(ctx, 'wall_y', [2.2, WALL.y + 0.26], [WALL.x - 0.8, WALL.y + 0.26], 0.6),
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
      ...(ctx.lod < 2
        ? [1.225, -1.225].map((off) =>
            // Pressed salt, not laid earth, and it fades where the tracks reach the road.
            tint(ribbon(TRACK_WAY, off, 0.46, 0.006, RUT), SALT_DUST, (p) => {
              const end = TRACK_WAY[TRACK_WAY.length - 1] as Vec2;
              return 0.85 * (1 - smooth(1.2, 2.8, dmath.hypot(p[0] - end[0], p[1] - end[1])));
            }),
          )
        : []),
    ]),
  );
}

/** Perimeter courses (m): plinth, dressed block, capstone; the cap's top is the wall height. */
const WALL_COURSES = { plinth: 0.32, block: 0.74, cap: 0.14 } as const;
/** Brine grime: what splash and standing water leave on the plinth course. */
const WALL_GRIME = hex('#4f4a40');

/** A wall from a to b (plan): a plinth course, dressed blocks 2.4 m long, a darker capstone. */
function wall(ctx: BuildContext, a: Vec2, b: Vec2): Mesh {
  const len = dmath.hypot(b[0] - a[0], b[1] - a[1]);
  const yaw = dmath.atan2(b[1] - a[1], b[0] - a[0]);
  const n = Math.max(1, Math.round(len / 2.4));
  const piece = len / n;
  const out: Mesh[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const at: Vec3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0];
    // Bevelled blocks at LOD0 only; LOD1 keeps the two courses plain, LOD2 one box.
    const edge = ctx.lod === 0 ? 0 : 2;
    const { plinth, block: body, cap } = WALL_COURSES;
    const block =
      ctx.lod === 2
        ? [
            box({
              size: [piece, 0.5, plinth + body + cap],
              color: BLOCK,
              strip: 'concrete',
              omit: ['bottom'],
            }),
          ]
        : [
            pebble(edge, [piece - 0.02, 0.52, plinth], [0, 0, 0], BLOCK, 'concrete'),
            pebble(
              edge,
              [piece - 0.04, 0.46, body + 0.01],
              [0, 0, plinth - 0.01],
              BLOCK,
              'concrete',
            ),
            pebble(edge, [piece - 0.01, 0.56, cap], [0, 0, plinth + body - 0.01], CAP, 'concrete'),
          ];
    out.push(place(merge(block), { at, yaw }));
  }
  return merge(out);
}

/** A sandbag post: an arc of bags three courses high, open toward the compound. */
function sandbags(ctx: BuildContext, centre: Vec2, facing: number): Mesh {
  if (ctx.lod === 2)
    return place(box({ size: [0.5, 2.6, 0.6], color: SACK, strip: 'canvas', omit: ['bottom'] }), {
      at: [centre[0], centre[1], 0],
      yaw: facing,
    });
  const rng = ctx.rng.fork(`bags_${centre[0]}_${centre[1]}`);
  const out: Mesh[] = [];
  for (let course = 0; course < 3; course++) {
    const count = 6 - course;
    for (let k = 0; k < count; k++) {
      // Running bond: each course sits half a bag along from the one below.
      const t = (k + 0.5 * (course % 2) - (count - 1) / 2 - (course % 2 ? 0.25 : 0)) * 0.52;
      const a = t / 1.9;
      const bag = pebble(
        ctx.lod === 0 ? 0 : 2,
        [0.3, 0.5, 0.19],
        [0, 0, 0],
        rng.jitter(SACK, 0.06),
        'canvas',
      );
      out.push(
        place(bag, {
          at: [1.9 * (dmath.cos(a) - 1), 1.9 * dmath.sin(a), course * 0.18],
          yaw: a + rng.range(-0.06, 0.06),
        }),
      );
    }
  }
  return place(merge(out), { at: [centre[0], centre[1], 0], yaw: facing });
}

export function perimeter(ctx: BuildContext): void {
  const gap = ROAD.half + 0.9;
  const blotch = unitNoise(valueNoise(ctx.rng.fork('wall_grime'), { scale: 1.6, octaves: 2 }));
  const built = merge([
    wall(ctx, [WALL.x, WALL.y], [WALL.x, -gap]),
    wall(ctx, [WALL.x, gap], [WALL.x, Y1 - 0.9]),
    wall(ctx, [1.2, WALL.y], [WALL.x - 0.5, WALL.y]),
    sandbags(ctx, [WALL.x - 1.5, -gap - 0.9], 0),
    sandbags(ctx, [WALL.x - 1.5, gap + 0.9], 0),
  ]);
  // Splash and brine wick up from the flat: full at the foot, gone by the plinth's top, patchy.
  const h = WALL_COURSES.plinth;
  ctx.part(
    'perimeter',
    tint(built, WALL_GRIME, (p) => (1 - smooth(0, h, p[2])) * (0.7 + 0.3 * blotch(p))),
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
