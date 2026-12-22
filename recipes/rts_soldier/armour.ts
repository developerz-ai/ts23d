// The Warden's armour and load: plates laid on the figure's own surfaces (panel.ts), so the cuirass
// bands wrap the belly, the pauldrons cap the shoulders, the tassets hang over the thighs and the
// greaves run down the shins, whatever stance the figure drew. LOD2 keeps what the RTS camera
// reads: pauldrons, chest stripe, tassets, pack and its team flap.

import {
  box,
  cylinder,
  type Lod,
  type Mesh,
  merge,
  normalize,
  type PartOptions,
  place,
  prism,
  scale,
  sub,
  add as sum,
  type Vec3,
} from '@developerz.ai/ts23d';
import { sleeveOn } from '../_lib/rts/body.ts';
import type { FigurePoints } from '../_lib/rts/figure.ts';
import { between } from '../_lib/rts/limb.ts';
import { hoop, panel, spotOn, strap } from '../_lib/rts/panel.ts';
import type { Arm } from '../_lib/rts/skeleton.ts';
import {
  BONE,
  BONE_DARK,
  BRASS,
  CLOTH,
  ellipsoid,
  IRON,
  LEATHER,
  mirrorY,
  pebble,
  SEG,
  SLATE,
  TEAM,
  teamShade,
  tube,
} from '../_lib/rts/style.ts';

export type Add = (name: string, m: Mesh, opts?: PartOptions) => void;

const TEAMED: PartOptions = { paint: 'team' };
/** Metres along the torso's stations of a height over the ground (they start at its waist). */
const up = (z: number): number => z - 0.985;

/**
 * The shoulder a pauldron is made for: an arm hanging a little out, the same on both sides (the plate
 * is strapped to the cuirass, it does not follow the elbow).
 */
const PAULDRON_ARM: Arm = {
  shoulder: [-0.005, 0.185, 1.4],
  elbow: [-0.03, 0.285, 1.135],
  wrist: [0.02, 0.29, 0.9],
};

/** One shoulder plate of the stack, `from`..`to` down the arm. */
const shoulderPlate = (
  lod: Lod,
  from: number,
  to: number,
  half: readonly [number, number],
  lift: readonly [number, number],
  color: Vec3,
): Mesh =>
  panel({
    lod,
    on: sleeveOn(lod, PAULDRON_ARM, 1, 1),
    from,
    to,
    half,
    centre: Math.PI / 2,
    lift,
    rows: SEG(lod, 5, 3, 2),
    cols: SEG(lod, 8, 5, 2),
    color,
  });

export function armour(add: Add, lod: Lod, p: FigurePoints): void {
  const torso = p.on.torso;
  // Pauldrons: a team-colour cap and, under it, a bone lame.
  const cap = shoulderPlate(lod, 0.04, 0.185, [1.2, 1.35], [0.028, 0.044], TEAM);
  add('pauldron_l', cap, TEAMED);
  add('pauldron_r', mirrorY(cap), TEAMED);
  // The team stripe down the breastplate, from the collar to the belt.
  add(
    'chest_stripe',
    panel({
      lod,
      on: torso,
      from: up(1.0),
      // Far away it stops at the ring where the breast turns in: one flat quad stays on the plate.
      to: up(lod === 2 ? 1.31 : 1.41),
      half: [0.24, 0.42],
      lift: [0.02, 0.016],
      rows: SEG(lod, 5, 3, 1),
      cols: SEG(lod, 4, 2, 1),
      color: teamShade(0.92),
    }),
    TEAMED,
  );
  // Tassets: a plate hanging over the front and outside of each thigh.
  for (const k of ['l', 'r'] as const) {
    const on = p.on.legs[k];
    add(
      `tasset_${k}`,
      panel({
        lod,
        on,
        from: 0.035,
        to: 0.24,
        half: [0.85, 0.72],
        centre: 0.72,
        lift: [0.024, 0.034],
        rows: SEG(lod, 3, 2, 1),
        cols: SEG(lod, 6, 4, 1),
        color: BONE,
      }),
    );
    if (lod === 2) continue;
    const arm = p.arms[k];
    // Knee cop and shin guard; the shin guard starts under the cop and stops over the blouse.
    add(
      `greave_${k}`,
      merge([
        panel({
          lod,
          on,
          from: 0.4,
          to: 0.53,
          half: [0.85, 0.85],
          centre: 0.08,
          lift: 0.012,
          dome: 0.026,
          rows: SEG(lod, 4, 2, 1),
          cols: SEG(lod, 6, 4, 1),
          color: BONE,
        }),
        panel({
          lod,
          on,
          from: 0.525,
          to: 0.715,
          half: [1.05, 0.62],
          centre: 0.08,
          lift: [0.01, 0.012],
          dome: 0.008,
          rows: SEG(lod, 3, 1, 1),
          cols: SEG(lod, 6, 4, 1),
          color: BONE_DARK,
        }),
      ]),
    );
    // Elbow cop on the point of the elbow: opposite the way the arm bends.
    const out = normalize(sub(arm.elbow, between(arm.shoulder, arm.wrist, 0.5)));
    const tip = sum(arm.elbow, scale(out, 0.03));
    add(`elbow_${k}`, ellipsoid(lod === 0 ? 1 : 2, tip, [0.036, 0.036, 0.044], BONE));
    // Gauntlet: a flared cuff over the last third of the forearm.
    add(
      `gauntlet_${k}`,
      hoop({
        lod,
        on: p.on.arms[k],
        from: 0.47,
        to: 0.6,
        lift: [0.017, 0.01],
        segments: SEG(lod, 12, 8, 4),
        color: BONE_DARK,
      }),
    );
  }
  if (lod === 2) return;
  const lame = shoulderPlate(lod, 0.165, 0.222, [1.6, 1.5], [0.024, 0.034], BONE_DARK);
  const plate = (z0: number, z1: number, centre: number, half: number, lift: number): Mesh =>
    panel({
      lod,
      on: torso,
      from: up(z0),
      to: up(z1),
      half: [half, half * 0.96],
      centre,
      lift,
      rows: SEG(lod, 3, 1, 1),
      cols: SEG(lod, 5, 3, 1),
      color: BONE_DARK,
    });
  add(
    'chest_plates',
    merge([
      lame,
      mirrorY(lame),
      // Breast plates either side of the stripe, two belly lames under them, a raised collar.
      plate(1.2, 1.37, 0.92, 0.42, 0.013),
      plate(1.2, 1.37, -0.92, 0.42, 0.013),
      ...(lod === 0 ? [plate(1.09, 1.14, 0, 1.35, 0.008), plate(1.03, 1.08, 0, 1.35, 0.008)] : []),
      hoop({
        lod,
        on: torso,
        from: up(1.468),
        to: up(1.505),
        lift: [0.004, 0.018],
        segments: SEG(lod, 16, 10, 6),
        color: BONE_DARK,
      }),
    ]),
  );
}

/** Belt, pouches, shoulder straps. */
export function webbing(add: Add, lod: Lod, p: FigurePoints): void {
  if (lod === 2) return;
  const torso = p.on.torso;
  const belt = hoop({
    lod,
    on: torso,
    from: 0.004,
    to: 0.048,
    lift: [0.018, 0.018],
    segments: SEG(lod, 18, 12, 6),
    color: LEATHER,
  });
  const worn = (a: number, along: number, lift: number, m: Mesh): Mesh => {
    const s = spotOn(torso, along, a, lift);
    return place(m, { at: s.at, yaw: s.yaw });
  };
  const pouch = pebble(lod === 0 ? 0 : 2, [0.045, 0.075, 0.095], [0, 0, -0.075], LEATHER);
  const flap = box({ size: [0.05, 0.079, 0.03], at: [0, 0, -0.006], color: LEATHER });
  const stud = box({ size: [0.006, 0.014, 0.014], at: [0.027, 0, -0.004], color: BRASS });
  const carried = lod === 0 ? merge([pouch, flap, stud]) : pouch;
  add(
    'belt',
    merge([
      belt,
      worn(0, 0.026, 0.018, box({ size: [0.016, 0.06, 0.05], at: [0, 0, -0.025], color: BRASS })),
      ...[0.52, 1.02, -0.52, -1.02].map((a) => worn(a, 0.026, 0.034, carried)),
    ]),
  );
  // Over each shoulder: from the belt behind, across the trapezius, down the breast to the belt.
  const run = strap({
    on: torso,
    path: [
      [up(1.05), 2.6],
      [up(1.24), 2.52],
      [up(1.38), 2.32],
      [up(1.45), 1.95],
      [up(1.468), 1.4],
      [up(1.44), 0.98],
      [up(1.36), 0.64],
      [up(1.2), 0.5],
      [up(1.04), 0.44],
    ],
    width: 0.034,
    thick: 0.024,
    color: LEATHER,
  });
  add('webbing', merge([run, mirrorY(run)]));
}

/** The power pack on the shoulder blades: shell, vents, bedroll and a whip antenna raked back. */
export function pack(add: Add, lod: Lod, back: Vec3): void {
  const x = back[0] - 0.05;
  // Side profile: hollowed for the back, its lid sloping down behind.
  const shell = prism({
    profile: [
      [x + 0.075, 1.07],
      [x + 0.075, 1.37],
      [x - 0.075, 1.35],
      [x - 0.09, 1.12],
      [x - 0.06, 1.07],
    ],
    depth: 0.27,
    plane: 'xz',
    color: SLATE,
  });
  const body: Mesh[] = [shell];
  if (lod < 2)
    body.push(
      cylinder({
        radius: 0.055,
        length: 0.34,
        segments: SEG(lod, 12, 8, 4),
        axis: 'y',
        at: [x - 0.005, 0, 1.025],
        color: CLOTH,
      }),
      tube(1, [x - 0.03, 0.1, 1.36], [x - 0.09, 0.1, 1.9], 0.007, 0.003, IRON),
    );
  if (lod === 0) {
    for (const y of [-0.09, 0.09])
      body.push(
        cylinder({
          radius: 0.058,
          length: 0.022,
          segments: 12,
          axis: 'y',
          at: [x - 0.005, y, 1.025],
          color: LEATHER,
        }),
      );
    for (let i = 0; i < 4; i++)
      body.push(
        box({
          size: [0.014, 0.18, 0.018],
          at: [x - 0.086 + i * 0.003, 0, 1.16 + i * 0.042],
          color: IRON,
        }),
      );
  }
  add('pack', merge(body));
  add(
    'pack_flap',
    prism({
      profile: [
        [x + 0.085, 1.355],
        [x + 0.085, 1.395],
        [x - 0.095, 1.372],
        [x - 0.095, 1.315],
      ],
      depth: 0.3,
      plane: 'xz',
      color: TEAM,
    }),
    TEAMED,
  );
}
