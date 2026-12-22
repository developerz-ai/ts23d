// The compound's perimeter: a chest-high wall (1.2 m: plinth course, dressed salt blocks, capstones)
// along two edges, open where the road leaves, a sandbag post either side of that gap; brine grime
// and splash darken the plinth and the bottom bags (D592). Blown salt banks against its foot
// (ground.ts).

import {
  type BuildContext,
  box,
  dmath,
  hex,
  type Mesh,
  merge,
  place,
  type Vec2,
  type Vec3,
  valueNoise,
} from '@developerz.ai/ts23d';
import { smooth, tint, unitNoise } from '../_lib/finish/field.ts';
import { pebble } from '../_lib/rts/style.ts';
import { PLATE } from './flat.ts';
import { ROAD, WALL } from './ground.ts';

const BLOCK = hex('#cfc4a8');
const CAP = hex('#a99d82');
const SACK = hex('#8f8466');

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
    wall(ctx, [WALL.x, gap], [WALL.x, PLATE.y1 - 0.9]),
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
