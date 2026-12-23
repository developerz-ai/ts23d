// The sound demo's door, built here (not from the parts kit) so that it carries its own paint, wear and LOD
// policy: a painted-pine panel door with four raised, chamfered fields, a lever handle and three butt
// hinges in a stained frame. Origin = floor at the centre of the opening.

import {
  type BoxOptions,
  box,
  cylinder,
  hex,
  type Lod,
  type Mesh,
  merge,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { chippedEdge, flake, footStain, moved, type Wall, wallOf } from '../_lib/finish/stains.ts';
import { board } from '../_lib/wood/board.ts';

const PAINT = hex('#2f5a44');
const FIELD = hex('#3a6b52');
const SHADOW = hex('#13261c');
const SCUFF = hex('#5e5a4c');
/** Pine where the paint is off, and the grey coat under it. */
const BARE = hex('#a07c50');
const COAT = hex('#7c8a7c');
const FRAME = hex('#937253');
const IRON = hex('#2c2b29');
const BRASS = hex('#a8874a');

type Face = NonNullable<BoxOptions['omit']>[number];
const FACES: readonly Face[] = ['front', 'back', 'left', 'right', 'top', 'bottom'];
/** A flat piece keeps only its outward face: 2 triangles. */
const only = (face: Face): Face[] => FACES.filter((f) => f !== face);

/** A house door: the leaf of the 2.0 m module, a person taller than its lock rail by half. */
export const DOOR = { width: 0.8, height: 2.0, thickness: 0.035, gap: 0.003 } as const;
const JAMB = 0.07;
const JAMB_D = 0.12;

/** Jambs and head, stained oak. */
export function doorFrame(lod: Lod): Mesh {
  const { width: w, height: h } = DOOR;
  const jamb = (s: 1 | -1): Mesh =>
    board(
      {
        size: [JAMB_D, JAMB, h + JAMB],
        at: [0, (s * (w + JAMB)) / 2, 0],
        color: FRAME,
        bevel: lod === 0 ? 0.004 : 0,
      },
      s + 1,
    );
  return merge([
    jamb(-1),
    jamb(1),
    // Between the jambs, not through them.
    board({ size: [JAMB_D, w, JAMB], at: [0, 0, h], color: FRAME }, 4),
  ]);
}

/** Stiles and rails, m: a deep kicking rail at the foot, the lock rail behind the handle. */
const STILE = 0.1;
const [FOOT_RAIL, LOCK_RAIL, TOP_RAIL] = [0.2, 0.14, 0.1] as const;
const FIELD_FOOT = 0.7;
/** Height of the handle's lever: where a hand hangs with the arm half bent. */
const LEVER = 1.05;
/** Hinge heights (m above the floor). */
const HINGES = [0.2, 0.95, 1.7] as const;

/** How high boots have scuffed the bottom rail across the door, m. */
const RAIL_SCUFF = [0.13, 0.06, 0.1, 0.045, 0.09, 0.055, 0.12] as const;
/** How deep the paint has gone along the lock's arris, where fingers push the door shut, m. */
const RUBBED = [
  0, 0.005, 0.003, 0.011, 0.007, 0.016, 0.01, 0.019, 0.012, 0.015, 0.006, 0.008, 0.002, 0,
];
/** Flakes knocked off round the handle, by keys and rings: `[from the arris, up, size]`, m. */
const FLAKES = [
  [0.052, 0.925, 0.0085],
  [0.034, 0.9, 0.005],
  [0.068, 0.885, 0.0045],
  [0.045, 1.2, 0.006],
] as const;
const RIM: readonly Vec2[] = [
  [1, 0.1],
  [0.45, 0.75],
  [-0.2, 1.15],
  [-0.9, 0.5],
  [-0.7, -0.45],
  [0.15, -1],
];

const blend = (a: Vec3, b: Vec3, k: number): Vec3 => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k,
  a[2] + (b[2] - a[2]) * k,
];

/** Use on one face `lw` wide whose lock is on `lock`'s side as one looks at it. */
function used(face: Wall, lw: number, lock: 1 | -1, lod: Lod): Mesh[] {
  const arris = lock * (lw / 2 - (lod === 0 ? 0.004 : 0));
  const deep = lod === 0 ? RUBBED : RUBBED.filter((_, i) => i % 3 === 0 || i === 13);
  return [
    chippedEdge(
      face,
      { along: arris, into: lock > 0 ? -1 : 1, from: 0.78, to: 1.38, deep, rim: 0.0025 },
      BARE,
      COAT,
    ),
    footStain(face, lw - 0.02, RAIL_SCUFF, SCUFF, blend(PAINT, SCUFF, 0.6)),
    ...(lod === 0
      ? FLAKES.map(([off, up, size], i) =>
          flake(
            face,
            RIM.map(([a, z]) => [arris - lock * off + a * size, up + z * size * (1 + 0.2 * i)]),
            BARE,
          ),
        )
      : []),
  ];
}

/**
 * The leaf in its pivot's space: x from 0 to its thickness t (front face +X at x = t), y from the hinge
 * knuckles (y = 0) to the free edge. Four raised, chamfered fields a face at LOD0/1; at LOD2 the fields are
 * flat shadowed quads and the handle two brass ones, so both still read at a distance.
 */
export function doorLeaf(lod: Lod): Mesh {
  const { width, height, thickness: t, gap } = DOOR;
  const y0 = 0.006;
  const lw = width - 2 * gap - y0;
  const lh = height - 2 * gap;
  const out: Mesh[] = [
    box({
      size: [t, lw, lh],
      at: [t / 2, y0 + lw / 2, gap],
      color: PAINT,
      strip: 'plain',
      bevel: lod === 0 ? 0.004 : 0,
    }),
  ];
  const pw = (lw - 3 * STILE) / 2;
  const upper = FOOT_RAIL + FIELD_FOOT + LOCK_RAIL;
  for (const [z0, ph] of [
    [FOOT_RAIL, FIELD_FOOT],
    [upper, lh - TOP_RAIL - upper],
  ] as const)
    for (const c of [0, 1]) {
      const y = y0 + STILE + c * (pw + STILE) + pw / 2;
      const z = gap + z0;
      for (const front of [true, false]) {
        const x = front ? t : 0;
        const dir = front ? 1 : -1;
        if (lod === 2) {
          // Far: the sunk margin and the field in it, a quad each, so the four-panel pattern holds.
          const quad = (wide: number, high: number, off: number, color: Vec3): Mesh =>
            box({
              size: [0.002, wide, high],
              at: [x + dir * off, y, z + (ph - high) / 2],
              color,
              strip: 'plain',
              omit: only(front ? 'front' : 'back'),
            });
          out.push(quad(pw + 0.03, ph + 0.03, 0.001, SHADOW), quad(pw, ph, 0.004, FIELD));
          continue;
        }
        // Raised and fielded: a dark sunk margin round each field (the shadow line a moulding
        // casts) and the field 14 mm proud with a bevel all round, a shade lighter than the
        // stiles, so the four panels read from across the room.
        out.push(
          box({
            size: [0.001, pw + 0.03, ph + 0.03],
            at: [x + dir * 0.0005, y, z - 0.015],
            color: SHADOW,
            strip: 'plain',
            omit: only(front ? 'front' : 'back'),
          }),
          box({
            size: [0.016, pw, ph],
            at: [x + dir * 0.006, y, z],
            color: FIELD,
            strip: 'plain',
            bevel: lod === 0 ? 0.007 : 0,
          }),
        );
      }
    }
  // Lever handle on both faces: a rose plate and a lever toward the hinge side.
  const hy = y0 + lw - 0.06;
  for (const front of [true, false]) {
    const x = front ? t : 0;
    const dir = front ? 1 : -1;
    const brass = (size: Vec3, off: number, y: number, z: number): Mesh =>
      box({
        size,
        at: [x + dir * off, y, z],
        color: BRASS,
        strip: 'brass',
        ...(lod === 2 ? { omit: only(front ? 'front' : 'back') } : {}),
      });
    out.push(
      brass([0.008, 0.045, 0.18], 0.003, hy, LEVER - 0.09),
      brass([0.016, 0.12, 0.02], lod === 2 ? 0.001 : 0.03, hy - 0.05, LEVER - 0.01),
    );
    if (lod < 2) out.push(brass([0.022, 0.022, 0.022], 0.014, hy, LEVER - 0.011));
  }
  if (lod < 2) {
    // Worn paint on both faces; none of it reaches the fields, whose sunk margins lie in the same plane.
    for (const side of [1, -1] as const) {
      const x = side > 0 ? t + 0.0005 : 0.0005;
      const face = moved(wallOf({ x, side, w: lw, h: lh }, 'plain', PAINT), [0, y0 + lw / 2, gap]);
      out.push(...used(face, lw, side, lod));
    }
    out.push(
      box({
        size: [t - 0.01, 0.001, 0.5],
        at: [t / 2, y0 + lw + 0.0005, 0.83],
        color: BARE,
        strip: 'plain',
        omit: only('left'),
      }),
    );
    // Hinge knuckles on the pin line (the leaf half of each butt hinge).
    for (const z of HINGES)
      out.push(
        cylinder({
          radius: 0.008,
          length: 0.1,
          segments: lod === 0 ? 8 : 6,
          color: IRON,
          strip: 'iron',
          at: [0, 0.002, z + 0.05],
        }),
        box({ size: [0.003, 0.05, 0.1], at: [t + 0.0015, 0.027, z], color: IRON, strip: 'iron' }),
      );
  }
  return merge(out);
}
