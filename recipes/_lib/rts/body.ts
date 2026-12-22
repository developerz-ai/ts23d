// The Saltmarch body in its clothes: trouser legs bloused over the boots, two torso cuts (the
// Warden's armoured shell, the Delver's belted work coat) and sleeves that start inside the chest and
// bend over the shoulder, so nothing ends in a cut tube. Each piece is a table of stations (limb.ts);
// the same tables are handed to the gear, whose plates and straps lie on them.

import type { Lod, Mesh, Vec3 } from '@developerz.ai/ts23d';
import { between, kept, limb, limbPair, type Station, type Surface, st } from './limb.ts';
import type { Arm, Leg } from './skeleton.ts';
import { SEG, SKIN } from './style.ts';

/** Loose canvas trousers, hip to boot top; the knee ring is where thigh and shin part. */
const legStations = ({ hip: h, knee: k, ankle: a }: Leg): Station[] => [
  st([h[0], h[1] * 0.8, h[2] + 0.05], 0.07, 0.08, 0.055),
  st(between(h, k, 0.08), 0.1, 0.112, 0.088, { i: 0.09 }),
  st(between(h, k, 0.38), 0.094, 0.098, 0.088, { lod: 1 }),
  st(between(h, k, 0.7), 0.082, 0.08, 0.077, { lod: 0, fold: 0.02 }),
  st(between(h, k, 0.9), 0.076, 0.07, 0.07, { lod: 0, fold: 0.05 }),
  st(k, 0.074, 0.066, 0.068),
  st(between(k, a, 0.12), 0.066, 0.074, 0.067, { lod: 0, fold: 0.05 }),
  st(between(k, a, 0.32), 0.064, 0.084, 0.069, { lod: 1 }),
  st(between(k, a, 0.52), 0.068, 0.078, 0.069, { lod: 0, fold: 0.04 }),
  st(between(k, a, 0.62), 0.077, 0.084, 0.076, { lod: 1, fold: 0.07 }),
  st(between(k, a, 0.7), 0.074, 0.079, 0.073, { lod: 0, fold: 0.07 }),
  // Tucked into the boot (bloused above it up close, a plain taper far away).
  st(between(k, a, 0.76), 0.052, 0.058, 0.052),
];
const KNEE = 5;

export function trouserLeg(
  lod: Lod,
  leg: Leg,
  side: 1 | -1,
  color: Vec3,
): { thigh: Mesh; shin: Mesh; on: Surface } {
  const stations = legStations(leg);
  const outside: Vec3 = [0, side, 0];
  const [thigh, shin] = limbPair(
    { lod, stations, segments: SEG(lod, 14, 8, 4), color, outside },
    KNEE,
  );
  return { thigh, shin, on: { stations: kept(stations, lod), outside } };
}

/** The trousers' seat, crotch to waist (the coat cut hides it and leaves it out). */
export const seat = (lod: Lod, color: Vec3): Mesh =>
  limb({
    lod,
    segments: SEG(lod, 16, 10, 6),
    color,
    capStart: lod < 2,
    stations: [
      st([0, 0, 0.795], 0.05, 0.06, 0.06, { lod: 1 }),
      st([0, 0, 0.84], 0.1, 0.115, 0.15, { sq: 0.2 }),
      st([0, 0, 0.92], 0.114, 0.13, 0.168, { sq: 0.2, lod: 1 }),
      st([0, 0, 1.01], 0.108, 0.1, 0.148, { sq: 0.2 }),
    ],
  });

export type Cut = 'cuirass' | 'coat';

/** Torso tables, bottom to top: chest forward of the hips, shoulders sloping up into the neck. */
const CUTS: Readonly<Record<Cut, readonly Station[]>> = {
  // A moulded shell: narrow waist, deep chest with a flat front, square across the shoulder blades.
  cuirass: [
    st([0, 0, 0.985], 0.12, 0.104, 0.15, { sq: 0.35 }),
    st([0.004, 0, 1.08], 0.122, 0.108, 0.156, { sq: 0.35, lod: 0 }),
    st([0.01, 0, 1.19], 0.142, 0.124, 0.186, { sq: 0.4, lod: 1 }),
    st([0.014, 0, 1.31], 0.152, 0.134, 0.206, { sq: 0.45 }),
    st([0.01, 0, 1.385], 0.138, 0.132, 0.198, { sq: 0.4, lod: 1 }),
    st([0.004, 0, 1.45], 0.108, 0.114, 0.148, { sq: 0.25 }),
    st([0.004, 0, 1.495], 0.082, 0.09, 0.096),
  ],
  // A padded coat: skirt to mid-thigh, gathered at the belt, full in the chest. Near, the rings under
  // the belt only carry the skirt's cloth (skirt.ts); far they are the skirt.
  coat: [
    st([0, 0, 0.72], 0.17, 0.168, 0.212, { sq: 0.15 }),
    st([0, 0, 0.8], 0.16, 0.16, 0.202, { sq: 0.15, lod: 0 }),
    st([0, 0, 0.9], 0.146, 0.148, 0.186, { sq: 0.2, lod: 1 }),
    st([0, 0, 1.0], 0.13, 0.12, 0.162, { sq: 0.25 }),
    // Bloused over the belt it is gathered under.
    st([0.004, 0, 1.055], 0.15, 0.138, 0.184, { sq: 0.25, lod: 0 }),
    st([0.01, 0, 1.18], 0.156, 0.14, 0.196, { sq: 0.3, lod: 1 }),
    st([0.012, 0, 1.31], 0.154, 0.14, 0.206, { sq: 0.3 }),
    st([0.008, 0, 1.39], 0.136, 0.134, 0.192, { sq: 0.25, lod: 1 }),
    st([0.004, 0, 1.45], 0.108, 0.114, 0.146, { sq: 0.15 }),
    st([0.004, 0, 1.495], 0.084, 0.09, 0.096),
  ],
};

/** The coat's skirt hangs from its belt to its hem: metres along the torso's stations. */
export const COAT = { belt: 0.28, hem: 0 } as const;

export const torso = (lod: Lod, cut: Cut, color: Vec3): { mesh: Mesh; on: Surface } => {
  const skirted = cut === 'coat' && lod < 2;
  return {
    mesh: limb({
      lod,
      // Under the skirt the torso ends one ring below the belt.
      stations: skirted ? CUTS.coat.filter((s) => s.at[2] >= 0.89) : CUTS[cut],
      segments: SEG(lod, 20, 12, 6),
      color,
      capStart: lod < 2 || cut === 'coat',
      capEnd: true,
    }),
    on: { stations: kept(CUTS[cut], lod), outside: [0, 1, 0] },
  };
};

/** A sleeve starts out sideways: its outside is up there and swings outward over the shoulder. */
const UP: Vec3 = [0, 0, 1];

/** The station the sleeve's two halves share. */
const ELBOW = 6;

/** The surface of a sleeve on `arm`. */
export const sleeveOn = (lod: Lod, arm: Arm, side: 1 | -1, k: number): Surface => ({
  stations: kept(sleeveStations(arm, side, k), lod),
  outside: UP,
});

/** A sleeve's stations, from inside the chest over the shoulder to the wrist; `k` > 1 pads it. */
const sleeveStations = (
  { shoulder: s, elbow: e, wrist: w }: Arm,
  side: 1 | -1,
  k: number,
): readonly Station[] => [
  st([s[0], s[1] - side * 0.09, s[2] + 0.012], 0.055, 0.06, 0.042, { i: 0.08 }),
  st([s[0], s[1] - side * 0.025, s[2] + 0.012], 0.072 * k, 0.075 * k, 0.05, { i: 0.08, lod: 1 }),
  st(between(s, e, 0.1), 0.071 * k, 0.073 * k, 0.066 * k, { i: 0.06 }),
  st(between(s, e, 0.42), 0.061 * k, 0.065 * k, 0.06 * k, { i: 0.056, lod: 1 }),
  st(between(s, e, 0.74), 0.054 * k, 0.057 * k, 0.053 * k, { lod: 0, fold: 0.04 }),
  st(between(s, e, 0.92), 0.054 * k, 0.055 * k, 0.052 * k, { lod: 0, fold: 0.05 }),
  st(e, 0.052 * k, 0.051 * k, 0.05 * k),
  st(between(e, w, 0.1), 0.055 * k, 0.053 * k, 0.052 * k, { lod: 0, fold: 0.05 }),
  st(between(e, w, 0.28), 0.056 * k, 0.055 * k, 0.054 * k, { lod: 0, fold: 0.03 }),
  st(between(e, w, 0.55), 0.048 * k, 0.05 * k, 0.047 * k, { lod: 1 }),
  st(between(e, w, 0.98), 0.036, 0.036, 0.036),
];

/** The sleeve on an arm; `full` > 1 pads it. */
export function sleeve(
  lod: Lod,
  arm: Arm,
  side: 1 | -1,
  color: Vec3,
  full: number,
): { upper: Mesh; fore: Mesh; on: Surface } {
  const [upper, fore] = limbPair(
    {
      lod,
      stations: sleeveStations(arm, side, full),
      segments: SEG(lod, 12, 8, 4),
      color,
      outside: UP,
    },
    ELBOW,
  );
  return { upper, fore, on: sleeveOn(lod, arm, side, full) };
}

/** Collar to jaw, leaning forward as a neck does. */
export const neck = (lod: Lod): Mesh =>
  limb({
    lod,
    segments: SEG(lod, 10, 7, 4),
    color: SKIN,
    stations: [
      st([0, 0, 1.46], 0.064, 0.07, 0.07),
      st([0.01, 0, 1.53], 0.055, 0.058, 0.057, { lod: 0 }),
      st([0.018, 0, 1.6], 0.056, 0.062, 0.058),
    ],
  });
