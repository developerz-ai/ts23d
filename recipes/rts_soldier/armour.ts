// The Warden's armour: ceramic plates strapped over a dark arming jacket (plate.ts), laid on the
// figure's own surfaces, so the breastplate wraps the ribs and the pauldrons cap the shoulders,
// whatever stance the figure drew; the plates on arms and legs are limb-plates.ts.
// Every plate is a few planes over a keel, at LOD0 with a chamfered edge; dark jacket shows between them.
// LOD2 keeps what the RTS camera reads: pauldrons, tassets, and a chest plate without its keel.

import { type Lod, type Mesh, merge, type PartOptions } from '@developerz.ai/ts23d';
import { sleeveOn } from '../_lib/rts/body.ts';
import type { FigurePoints } from '../_lib/rts/figure.ts';
import type { Surface } from '../_lib/rts/limb.ts';
import { hoop } from '../_lib/rts/panel.ts';
import { type PlateOptions, plate } from '../_lib/rts/plate.ts';
import type { Arm } from '../_lib/rts/skeleton.ts';
import { BONE, BONE_DARK, BONE_EDGE, mirrorY, SEG, TEAM, teamShade } from '../_lib/rts/style.ts';
import { limbPlates } from './limb-plates.ts';

export type Add = (name: string, m: Mesh, opts?: PartOptions) => void;

const TEAMED: PartOptions = { paint: 'team' };
/** Metres along the torso's stations of a height over the ground (they start at its waist). */
export const up = (z: number): number => z - 0.985;

/**
 * The shoulder a pauldron is made for: an arm hanging a little out, the same on both sides (the plate
 * is strapped to the cuirass, it does not follow the elbow).
 */
const PAULDRON_ARM: Arm = {
  shoulder: [-0.005, 0.185, 1.4],
  elbow: [-0.03, 0.285, 1.135],
  wrist: [0.02, 0.29, 0.9],
};

/** One plate of a stack: where it lies and what it is made of; the rest is shared. */
export type Cut = Pick<PlateOptions, 'from' | 'to' | 'half' | 'lift'> & Partial<PlateOptions>;

/** The left pauldron: a team-colour cap over a team lame, and a bone lame under both. */
function pauldron(lod: Lod): { team: Mesh; lame: Mesh } {
  const on = sleeveOn(lod, PAULDRON_ARM, 1, 1);
  const lame = (o: Cut): Mesh =>
    plate({
      lod,
      on,
      centre: Math.PI / 2,
      rows: 1,
      cols: SEG(lod, 6, 4, 2),
      color: TEAM,
      edge: TEAM,
      under: teamShade(0.3),
      moulded: 1,
      ...o,
    });
  const cap = lame({
    from: 0.035,
    to: lod === 2 ? 0.205 : 0.13,
    half: lod === 2 ? [1.2, 1.5] : [1.05, 1.3],
    lift: [0.03, 0.05],
    keel: 0.012,
    rows: SEG(lod, 3, 2, 2),
  });
  const second: Cut = {
    from: 0.118,
    to: 0.182,
    half: [1.3, 1.3],
    lift: [0.034, 0.042],
    keel: 0.008,
  };
  const last: Cut = {
    from: 0.17,
    to: 0.228,
    half: [1.35, 1.25],
    lift: [0.018, 0.024],
    keel: 0.006,
  };
  return {
    team: lod === 2 ? cap : merge([cap, lame(second)]),
    lame: lame({ ...last, color: BONE_DARK, edge: BONE_EDGE }),
  };
}

/** The breast in team colour and, near, the belly lames under it; all on the front of the torso. */
function breast(lod: Lod, on: Surface): { team: Mesh; bone: Mesh[] } {
  const cut = (o: Cut): Mesh =>
    plate({ lod, on, rows: 1, cols: SEG(lod, 4, 2, 2), color: BONE, moulded: 0.6, ...o });
  const red = { color: teamShade(0.92), edge: TEAM, under: teamShade(0.3) };
  const front = { ...red, half: [0.26, 0.44], lift: [0.022, 0.018] } as const;
  if (lod === 2) {
    // Two flat quads that meet at the ring where the breast turns in: one across it cuts into the body.
    const quad = (
      from: number,
      to: number,
      half: readonly [number, number],
      lift: readonly [number, number],
    ): Mesh => cut({ ...front, from: up(from), to: up(to), half, lift, cols: 1, keel: 0 });
    const [low, high] = front.lift;
    return {
      team: merge([
        quad(1.0, 1.31, [0.26, 0.4], [low, high]),
        quad(1.31, 1.41, [0.4, 0.44], [high, high]),
      ]),
      bone: [],
    };
  }
  const chest = cut({
    ...front,
    from: up(1.185),
    to: up(1.41),
    keel: 0.014,
    rows: SEG(lod, 3, 2, 2),
  });
  // Three lames down the belly, each tucked under the one above; the middle of each is red.
  const lames = (lod === 0 ? [1.13, 1.068, 1.006] : [1.09]).map((z, i) => ({
    from: up(lod === 0 ? z : 1.01),
    to: up(z + (lod === 0 ? 0.07 : 0.1)),
    lift: [0.02 - 0.003 * i, 0.014 - 0.003 * i] as const,
  }));
  const flank = (s: 1 | -1): Mesh[] => [
    // A breast plate either side, cut away under the arm.
    cut({
      from: up(1.19),
      to: up(1.4),
      half: [0.5, 0.36],
      centre: s * 0.92,
      lift: [0.02, 0.012],
      keel: 0.012,
      rows: SEG(lod, 2, 1, 1),
      cols: SEG(lod, 4, 2, 2),
    }),
    ...lames.map((l) =>
      cut({ ...l, half: [0.5, 0.5], centre: s * 0.84, cols: 2, color: BONE_DARK }),
    ),
  ];
  return {
    team: merge([chest, ...lames.map((l) => cut({ ...l, ...red, half: [0.28, 0.28], cols: 2 }))]),
    bone: [...flank(1), ...flank(-1)],
  };
}

export function armour(add: Add, lod: Lod, p: FigurePoints): void {
  const torso = p.on.torso;
  const shoulder = pauldron(lod);
  add('pauldron_l', shoulder.team, TEAMED);
  add('pauldron_r', mirrorY(shoulder.team), TEAMED);
  const front = breast(lod, torso);
  add('chest_stripe', front.team, TEAMED);
  for (const k of ['l', 'r'] as const) limbPlates(add, lod, p, k);
  if (lod === 2) return;
  add(
    'chest_plates',
    merge([
      shoulder.lame,
      mirrorY(shoulder.lame),
      ...front.bone,
      // The gorget: a raised collar the helmet's neck guard turns over.
      hoop({
        lod,
        on: torso,
        from: up(1.45),
        to: up(1.505),
        lift: [0.004, 0.018],
        segments: SEG(lod, 16, 10, 6),
        color: BONE,
      }),
    ]),
  );
}
