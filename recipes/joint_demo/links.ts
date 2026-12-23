// The arm's two links, turned about X at height `z`. Each ends in the half joint its neighbour
// meets: the peg that slides into the stand's socket, the bolted flanges of the elbow, the collar
// of the wrist. Blue is the half a joint starts from, orange the half it goes to (turned.ts).

import type { BuildContext, Vec2 } from '@developerz.ai/ts23d';
import {
  ALLOY,
  boltRing,
  FROM,
  type Lod,
  painted,
  solid,
  TO,
  turned,
  type Wear,
} from './turned.ts';

/** Along the arm, metres: mouth of the socket, faces of the elbow and of the wrist. */
export const X = { mouth: 0.11, elbow: 0.32, wrist: 0.515 } as const;
export const PEG = 0.033;
export const FLANGE = 0.055;
export const COLLAR = 0.04;
const TUBE = { upper: 0.03, fore: 0.026 } as const;
/** A flange's thickness, and how deep the peg goes in. */
const THICK = 0.012;
const DEPTH = 0.085;
/** The rim's chamfer: it carries the highlight that shows where one half ends. */
export const EDGE = 0.0015;
/** Length of the cone between a coloured half and its tube. */
const NECK = 0.014;

export function links(ctx: BuildContext, z: number, wear: Wear): void {
  const { lod } = ctx;
  // Where a coloured half runs down to its tube; the far links go straight into the flange.
  const neck = lod === 0 ? NECK : 0;
  const bolts = { pcd: 0.086, count: 6, size: 'M8' } as const;
  ctx.part(
    'upper_arm',
    solid([
      painted(peg(lod), FROM, z, lod, wear),
      turned(
        [
          [TUBE.upper, X.mouth + 0.026],
          [TUBE.upper, X.elbow - THICK - neck],
        ],
        ALLOY,
        z,
        lod,
      ),
      painted(mirrored(flange(TUBE.upper, lod)), FROM, z, lod, wear),
      ...boltRing({ ...bolts, x: X.elbow - THICK, face: -1 }, z, lod),
    ]),
  );
  ctx.part(
    'forearm',
    solid([
      painted(flange(TUBE.fore, lod), TO, z, lod, wear),
      turned(
        [
          [TUBE.fore, X.elbow + THICK + neck],
          [TUBE.fore, X.wrist - THICK - neck],
        ],
        ALLOY,
        z,
        lod,
      ),
      painted(wristHalf(lod), FROM, z, lod, wear),
      ...boltRing({ ...bolts, x: X.elbow + THICK, face: 1, nut: true }, z, lod),
    ]),
  );
}

/** The peg with a chamfered nose, so it finds the bore, and the shoulder that stops it. */
function peg(lod: Lod): Vec2[] {
  const nose = X.mouth - DEPTH;
  const shoulder: Vec2[] = [
    [PEG, X.mouth],
    [0.048, X.mouth],
    ...(lod === 0 ? ([[0.048, X.mouth + 0.014]] as const) : []),
  ];
  const end: Vec2 = [TUBE.upper, X.mouth + 0.026];
  if (lod === 2) return [[PEG, nose], ...shoulder, end];
  return [
    [0, nose],
    [PEG * 0.8, nose],
    [PEG, nose + 0.007],
    ...shoulder,
    ...(lod === 0 ? ([[0.048 - EDGE, X.mouth + 0.014 + EDGE]] as const) : []),
    end,
  ];
}

/** The elbow's flange on the +X side of the joint, face first, down to a tube of radius `tube`. */
function flange(tube: number, lod: Lod): Vec2[] {
  const face = X.elbow;
  const back = face + THICK;
  if (lod > 0)
    return [
      // (The far halves are open where they meet: nothing shows the end of either.)
      ...(lod === 1 ? ([[0, face]] as const) : []),
      [FLANGE, face],
      [FLANGE, back],
      [tube, back],
    ];
  return [
    [0, face],
    [FLANGE - EDGE, face],
    [FLANGE, face + EDGE],
    [FLANGE, back - EDGE],
    [FLANGE - EDGE, back],
    [tube + 0.006, back],
    [tube, back + NECK],
  ];
}

/** The same profile facing it across the elbow. */
const mirrored = (profile: readonly Vec2[]): Vec2[] =>
  profile.map(([r, x]): Vec2 => [r, 2 * X.elbow - x]).reverse();

/** The forearm's end: a cone out to the collar, whose face the hand turns against. */
function wristHalf(lod: Lod): Vec2[] {
  const back = X.wrist - THICK;
  if (lod === 2)
    return [
      [TUBE.fore, back],
      [COLLAR, X.wrist],
      // Closed: the hand rolls on it (clamp.ts).
      [0, X.wrist],
    ];
  return [
    [TUBE.fore, back - (lod === 0 ? NECK : 0)],
    [COLLAR, back],
    ...(lod === 0 ? ([[COLLAR, X.wrist - EDGE]] as const) : []),
    [COLLAR - (lod === 0 ? EDGE : 0), X.wrist],
    [0, X.wrist],
  ];
}
