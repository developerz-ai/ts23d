// What the Delver works with: the sunstone pick he carries in both hands, the pack on his back with
// everything strapped to it, and the coat's working kit (apron, belt, cuffs, knee pads), laid on the
// figure's own surfaces (panel.ts).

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
  type Vec3,
} from '@developerz.ai/ts23d';
import type { FigurePoints } from '../_lib/rts/figure.ts';
import { hoop, panel, spotOn, strap } from '../_lib/rts/panel.ts';
import type { Hold } from '../_lib/rts/skeleton.ts';
import {
  BRASS,
  ellipsoid,
  IRON,
  LEATHER,
  mirrorY,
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
/** The apron: brown waxed canvas, between the coat and the leather in value. */
export const WAXED: Vec3 = [0.17, 0.088, 0.045];

/** Where the haft's head sits over the right hand (m along it), and how far it runs below. */
const HEAD_AT = 0.6;
const BUTT = -0.27;

/** The pick on the right hand's hold: haft along its axis, the point turned out past the shoulder. */
export function pick(add: Add, lod: Lod, h: Hold): void {
  // Local +X (the point) lies in the frontal plane, outward and down, so the head reads from the front.
  const bx: Vec3 = [0, h.axis[2], -h.axis[1]];
  const on = (m: Mesh): Mesh => applyAffine(m, frame(bx, cross(h.axis, bx), h.axis, h.at));
  add(
    'tool_handle',
    on(
      cylinder({
        radius: h.r,
        length: HEAD_AT + 0.03 - BUTT,
        // Never 4-sided: a square handle measures Ø 2.5–3.6 cm by heading against the fist's
        // 3.6 cm opening, so a scene that turns the worker broke the grip joint at LOD2 (D310).
        segments: SEG(lod, 10, 6, 6),
        at: [0, 0, (HEAD_AT + 0.03 + BUTT) / 2],
        color: ASH,
      }),
    ),
  );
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
        ? forged
        : merge([forged, pebble(2, [0.062, 0.05, 0.075], [0, 0, HEAD_AT - 0.055], SLATE)]),
    ),
  );
  if (lod < 2)
    add(
      'tool_gem',
      on(ellipsoid(lod === 0 ? 1 : 2, [0, 0, HEAD_AT + 0.058], [0.024, 0.024, 0.04], SUNSTONE)),
    );
}

/** Metres along the coat's stations of a height over the ground (they start at its hem). */
const up = (z: number): number => z - 0.72;

/** Apron, belt with its tools, cuffs and knee pads. */
export function workwear(add: Add, lod: Lod, p: FigurePoints): void {
  const torso = p.on.torso;
  add(
    'apron',
    panel({
      lod,
      on: torso,
      from: up(0.735),
      to: up(lod === 2 ? 1.0 : 1.33),
      half: lod === 2 ? [0.7, 0.75] : [0.62, 0.5],
      lift: [0.014, 0.012],
      rows: SEG(lod, 7, 4, 1),
      cols: SEG(lod, 6, 4, 2),
      color: WAXED,
    }),
  );
  if (lod === 2) return;
  for (const k of ['l', 'r'] as const) {
    add(
      `knee_pad_${k}`,
      panel({
        lod,
        on: p.on.legs[k],
        from: 0.39,
        to: 0.54,
        half: [0.9, 0.82],
        centre: 0.05,
        lift: 0.01,
        dome: 0.024,
        rows: SEG(lod, 4, 2, 1),
        cols: SEG(lod, 6, 4, 1),
        color: LEATHER,
      }),
    );
    add(
      `glove_cuff_${k}`,
      hoop({
        lod,
        on: p.on.arms[k],
        from: 0.485,
        to: 0.6,
        lift: [0.018, 0.009],
        segments: SEG(lod, 12, 8, 4),
        color: LEATHER,
      }),
    );
  }
  const worn = (a: number, along: number, lift: number, m: Mesh): Mesh => {
    const s = spotOn(torso, along, a, lift);
    return place(m, { at: s.at, yaw: s.yaw });
  };
  const belt: Mesh[] = [
    hoop({
      lod,
      on: torso,
      from: up(0.982),
      to: up(1.03),
      lift: [0.024, 0.022],
      segments: SEG(lod, 18, 12, 6),
      color: LEATHER,
    }),
    worn(
      0,
      up(1.006),
      0.024,
      box({ size: [0.014, 0.055, 0.046], at: [0, 0, -0.023], color: BRASS }),
    ),
  ];
  if (lod === 0)
    belt.push(
      worn(0.75, up(1.0), 0.05, pebble(0, [0.05, 0.085, 0.11], [0, 0, -0.1], LEATHER)),
      worn(-0.8, up(1.0), 0.05, pebble(0, [0.05, 0.075, 0.09], [0, 0, -0.08], LEATHER)),
      // A mallet through the loop at the left hip.
      worn(1.5, up(1.0), 0.05, tube(1, [0, 0, 0.05], [0.02, 0, -0.2], 0.011, 0.011, ASH)),
      worn(1.5, up(1.0), 0.05, pebble(0, [0.05, 0.095, 0.05], [0, 0, 0.045], IRON)),
    );
  add('belt', merge(belt));
  const run = strap({
    on: torso,
    path: [
      [up(1.12), 2.62],
      [up(1.28), 2.52],
      [up(1.38), 2.3],
      [up(1.452), 1.92],
      [up(1.468), 1.4],
      [up(1.44), 0.98],
      [up(1.34), 0.66],
      [up(1.22), 0.72],
      [up(1.12), 1.05],
      [up(1.08), 1.45],
    ],
    width: 0.038,
    thick: 0.015,
    color: LEATHER,
  });
  add('straps', merge([run, mirrorY(run)]));
}

/** The tool pack: a frame pack close on the back, a team lid, and what is lashed round it. */
export function backpack(add: Add, lod: Lod, back: Vec3): void {
  const x = back[0] - 0.085;
  const shell = prism({
    profile: [
      [x + 0.085, 1.03],
      [x + 0.085, 1.39],
      [x - 0.08, 1.37],
      [x - 0.1, 1.1],
      [x - 0.07, 1.03],
    ],
    depth: 0.3,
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
    add('pack', shell);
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
  const n = SEG(lod, 30, 12, 8);
  body.push(
    sweep({
      section: { radius: 0.0125, segments: SEG(lod, 5, 4, 3) },
      path: Array.from({ length: n + 1 }, (_, i): Vec3 => {
        const a = (i / n) * Math.PI * (lod === 0 ? 5 : 2);
        return [
          x - 0.005 + dmath.cos(a) * 0.07,
          -0.165 - (i / n) * 0.03,
          1.2 + dmath.sin(a) * 0.075,
        ];
      }),
      color: CABLE,
      caps: true,
    }),
  );
  if (lod === 0)
    body.push(
      cylinder({ radius: 0.022, length: 0.03, segments: 8, at: [x, 0.195, 1.35], color: IRON }),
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
