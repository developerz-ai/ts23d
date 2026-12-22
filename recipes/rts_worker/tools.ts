// What the Delver works with: the sunstone pick he carries in both hands, and the pack on his back
// with everything strapped to it.

import {
  applyAffine,
  box,
  cross,
  cylinder,
  dmath,
  frame,
  type Lod,
  type Mesh,
  merge,
  type PartOptions,
  place,
  prism,
  sweep,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { peak, without } from '../_lib/rts/far-marks.ts';
import type { Hold } from '../_lib/rts/skeleton.ts';
import {
  BRASS,
  ellipsoid,
  IRON,
  LEATHER,
  pebble,
  SEG,
  SLATE,
  SUNSTONE,
  TEAM,
  tube,
} from '../_lib/rts/style.ts';

export type Add = (name: string, m: Mesh, opts?: PartOptions) => void;

const TEAMED: PartOptions = { paint: 'team' };
/** Ash-wood tool handles. */
export const ASH: Vec3 = [0.42, 0.27, 0.14];
/** Rubber-sheathed cable. */
export const CABLE: Vec3 = [0.03, 0.03, 0.028];
/** Waxed canvas: bedroll and tarp. */
export const TARP: Vec3 = [0.42, 0.4, 0.3];

/** Where the haft's head sits over the right hand (m along it), and how far it runs below. */
const HEAD_AT = 0.6;
const BUTT = -0.27;

/** `m` with its end beyond `x` drawn into one point: the end's own faces go, its sides close on it. */
function pointed(m: Mesh, x: number): Mesh {
  const end = Array.from({ length: m.positions.length / 3 }, (_, i) => i * 3).filter(
    (v) => (m.positions[v] ?? 0) > x,
  );
  const positions = m.positions.slice();
  for (const k of [0, 1, 2]) {
    const middle = end.reduce((s, v) => s + (m.positions[v + k] ?? 0), 0) / end.length;
    for (const v of end) positions[v + k] = middle;
  }
  // A face with no way it looks has shrunk to a line or a dot.
  return without({ ...m, positions }, ({ n }) => dmath.norm(n) < 0.5);
}

/** The pick on the right hand's hold: haft along its axis, the point turned out past the shoulder. */
export function pick(add: Add, lod: Lod, h: Hold): void {
  // Local +X (the point) lies in the frontal plane, outward and down, so the head reads from the front.
  const bx: Vec3 = [0, h.axis[2], -h.axis[1]];
  const on = (m: Mesh): Mesh => applyAffine(m, frame(bx, cross(h.axis, bx), h.axis, h.at));
  const haft = cylinder({
    radius: h.r,
    length: HEAD_AT + 0.03 - BUTT,
    // Never 4-sided: a square handle measures Ø 2.5–3.6 cm by heading against the fist's
    // 3.6 cm opening, so a scene that turns the worker broke the grip joint at LOD2 (D310).
    segments: SEG(lod, 10, 6, 6),
    at: [0, 0, (HEAD_AT + 0.03 + BUTT) / 2],
    color: ASH,
  });
  // Far away its upper end is inside the pick's head.
  add('tool_handle', on(lod === 2 ? without(haft, ({ n }) => n[2] > 0.9) : haft));
  // One forging: a long tapering point, the eye round the haft, a short broad poll.
  const forged = sweep({
    section: [
      [0.02, 0.026],
      [-0.02, 0.026],
      [-0.02, -0.026],
      [0.02, -0.026],
    ],
    path:
      lod === 2
        ? [
            [-0.15, 0, HEAD_AT - 0.012],
            [0.03, 0, HEAD_AT + 0.012],
            [0.27, 0, HEAD_AT - 0.08],
          ]
        : [
            [-0.165, 0, HEAD_AT - 0.022],
            [-0.09, 0, HEAD_AT],
            [0, 0, HEAD_AT + 0.012],
            [0.09, 0, HEAD_AT],
            [0.18, 0, HEAD_AT - 0.032],
            [0.28, 0, HEAD_AT - 0.09],
          ],
    scale: lod === 2 ? [0.8, 1.1, 0.2] : [0.8, 0.92, 1.25, 1.05, 0.7, 0.14],
    color: IRON,
    caps: true,
  });
  add(
    'tool_head',
    on(
      lod === 2
        ? pointed(forged, 0.24)
        : merge([forged, pebble(2, [0.062, 0.05, 0.075], [0, 0, HEAD_AT - 0.055], SLATE)]),
    ),
  );
  const [g, z] = [0.024, HEAD_AT + 0.025];
  add(
    'tool_gem',
    on(
      lod === 2
        ? peak(
            [
              [-g, -g, z],
              [g, -g, z],
              [g, g, z],
              [-g, g, z],
            ],
            [0, 0, HEAD_AT + 0.098],
            SUNSTONE,
          )
        : ellipsoid(lod === 0 ? 1 : 2, [0, 0, HEAD_AT + 0.058], [0.024, 0.024, 0.04], SUNSTONE),
    ),
  );
}

/** Half the pack's width: where its sides are (m). */
export const PACK_SIDE = 0.15;
/** Radius of the cable. */
export const CABLE_R = 0.0125;

/** The cable's way round its coil, about the middle of the pack's right side: each turn lies flat for
 *  three quarters, then climbs onto the one before. */
export function coil(lod: Lod): { readonly path: Vec3[]; readonly turns: number } {
  const turns = lod === 0 ? 2.5 : 1;
  const n = SEG(lod, 30, 12, 8);
  const path = Array.from({ length: n + 1 }, (_, i): Vec3 => {
    const t = (i / n) * turns;
    const over = lod === 0 ? Math.floor(t) + Math.max(0, (t % 1) * 4 - 3) : 0;
    const a = t * Math.PI * 2;
    // Pressed 4 mm into the side: the cable is a five-sided tube.
    return [
      dmath.cos(a) * 0.07,
      -(PACK_SIDE + CABLE_R - 0.004) - over * 2.1 * CABLE_R,
      dmath.sin(a) * 0.075,
    ];
  });
  return { path, turns };
}

/** The tool pack: a frame pack close on the back, a team lid, and what is lashed round it. */
export function backpack(add: Add, lod: Lod, back: Vec3): void {
  const x = back[0] - 0.085;
  const shell = prism({
    profile: [
      [x + 0.085, 1.03],
      [x + 0.085, 1.39],
      [x - 0.08, 1.37],
      // Its lower back corner is cut off near; far away that is two pixels.
      ...((lod < 2
        ? [
            [x - 0.1, 1.1],
            [x - 0.07, 1.03],
          ]
        : [[x - 0.095, 1.04]]) satisfies Vec2[]),
    ],
    depth: 2 * PACK_SIDE,
    plane: 'xz',
    color: SLATE,
  });
  const lid = prism({
    profile: [
      [x + 0.1, 1.372],
      [x + 0.095, 1.425],
      [x - 0.09, 1.402],
      [x - 0.115, 1.335],
    ],
    depth: 0.35,
    plane: 'xz',
    color: TEAM,
  });
  add('pack_lid', lid, TEAMED);
  // The shovel slung across it: its D-grip over the right shoulder, the blade by the left hip.
  const foot: Vec3 = [x - 0.115, 0.17, 0.94];
  const top: Vec3 = [x - 0.105, -0.21, 1.66];
  if (lod === 2) {
    // Without the faces on his back and under the lid, which nobody sees, for the canvas roll on it: whole, for it
    // hangs over both ends of the lid.
    add(
      'pack',
      without(shell, ({ n }) => n[0] > 0.9 || n[2] > 0.9),
    );
    add(
      'tarp_roll',
      prism({
        profile: [
          [x + 0.05, 1.41],
          [x + 0.005, 1.5],
          [x - 0.045, 1.4],
        ],
        depth: 0.4,
        plane: 'xz',
        color: TARP,
      }),
    );
    // Far: the haft alone (its line over the shoulder is the side silhouette's).
    add('shovel', tube(lod, foot, top, 0.014, 0.014, ASH));
    return;
  }
  const roll = (z: number, xr: number, r: number, len: number): Mesh =>
    cylinder({
      radius: r,
      length: len,
      segments: SEG(lod, 12, 8, 4),
      axis: 'y',
      at: [xr, 0, z],
      color: TARP,
    });
  const lash = (z: number, xr: number, r: number, y: number): Mesh =>
    cylinder({ radius: r, length: 0.022, segments: 12, axis: 'y', at: [xr, y, z], color: LEATHER });
  const body: Mesh[] = [
    shell,
    // Water canister on the left side, cable coil on the right.
    cylinder({
      radius: 0.052,
      length: 0.27,
      segments: SEG(lod, 14, 8, 4),
      at: [x, 0.195, 1.2],
      color: BRASS,
    }),
  ];
  body.push(
    sweep({
      section: { radius: CABLE_R, segments: SEG(lod, 5, 4, 3) },
      path: coil(lod).path.map((p): Vec3 => [x - 0.005 + p[0], p[1], 1.2 + p[2]]),
      color: CABLE,
      caps: true,
    }),
  );
  if (lod === 0)
    body.push(
      // Its cap, 2 mm into the canister.
      cylinder({ radius: 0.022, length: 0.03, segments: 8, at: [x, 0.195, 1.348], color: IRON }),
      pebble(0, [0.05, 0.13, 0.12], [x - 0.105, 0.07, 1.12], LEATHER),
      pebble(0, [0.05, 0.13, 0.12], [x - 0.105, -0.075, 1.12], LEATHER),
    );
  add('pack', merge(body));
  add(
    'bedroll',
    merge([
      roll(0.985, x - 0.01, 0.06, 0.36),
      ...(lod === 0 ? [-0.1, 0.1].map((y) => lash(0.985, x - 0.01, 0.063, y)) : []),
    ]),
  );
  add(
    'tarp_roll',
    merge([
      roll(1.452, x + 0.005, 0.042, 0.4),
      ...(lod === 0 ? [-0.12, 0.12].map((y) => lash(1.452, x + 0.005, 0.045, y)) : []),
    ]),
  );
  // The blade: a dished shield shape, its shoulders square, coming to a point.
  const tilt = dmath.atan2(top[1] - foot[1], top[2] - foot[2]);
  const blade = prism({
    profile: [
      [-0.075, 0.02],
      [0.075, 0.02],
      [0.08, -0.12],
      [0.045, -0.2],
      [0, -0.225],
      [-0.045, -0.2],
      [-0.08, -0.12],
    ],
    depth: 0.012,
    plane: 'yz',
    color: IRON,
  });
  add(
    'shovel',
    merge([
      tube(1, foot, top, 0.0145, 0.0145, ASH),
      place(blade, { at: foot, roll: -tilt }),
      place(box({ size: [0.022, 0.1, 0.022], color: ASH }), { at: top, roll: -tilt }),
    ]),
  );
}
