// The T-34's shared plan: key dimensions (metres, hull frame: +X front, +Y left, Z up from the
// ground), the authoring colours every module paints with, and the two mesh helpers they share.

import {
  beam,
  dmath,
  hex,
  type Mesh,
  merge,
  place,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';

export const green = hex('#4e5a2c');
export const greenDark = hex('#3a4422');
/** Weld beads and strap bands: paint lying in a groove, a value darker than the plates. */
export const weldDark = hex('#2c3419');
/** The tyres' vertex colour on their strip (see the rules in `t34.ts`). */
export const tyreTone = hex('#1e1f1e');
export const rubber = hex('#252523');
export const steel = hex('#45443f');
export const trackSteel = hex('#4a4139');
/** Openings and vision slits: what is behind them is in shadow (a matt strip, see `t34.ts`). */
export const black = hex('#191919');
export const white = hex('#e6e4da');
export const rust = hex('#4a3426');
/** Grouser faces the road keeps polished. */
export const bare = hex('#7d766c');
/** Mud packed in the pockets between the grousers. */
export const mudPack = hex('#6b5a44');
/** Spare links: clean of mud, rusted dark all over. */
export const spareRust = hex('#5a3d2c');
/** The headlight's glass. */
export const lens = hex('#6b6e68');

export const TRACK_Y = 1.225;
export const TRACK_W = 0.55;
export const LINK_T = 0.06;
export const WHEEL_R = 0.415;
export const WHEEL_Z = 0.475;
export const WHEELS_X = [1.82, 0.97, -0.08, -0.93, -1.78];
export const IDLER = { x: 2.55, z: 0.6, r: 0.3 };
export const SPROCKET = { x: -2.5, z: 0.58, r: 0.32 };
export const BELLY = 0.4;
export const PANNIER_Z = 1.0;
export const DECK = 1.45;
export const HULL_HALF = 2.96;
export const NOSE: Vec2 = [HULL_HALF, 0.78];
const TAN60 = dmath.tan(Math.PI / 3);
/** x of the glacis at height z (60° from vertical). */
export const glacisX = (z: number): number => NOSE[0] - (z - NOSE[1]) * TAN60;
export const REAR_PITCH = dmath.atan2(-0.66, 0.75);
export const TURRET_AT: Vec3 = [0.45, 0, DECK];

/** Place a detail flat on the glacis at height z (local Z → plate normal, local X → downslope). */
export const onGlacis = (m: Mesh, y: number, z: number): Mesh =>
  place(m, { at: [glacisX(z), y, z], pitch: Math.PI / 6 });

/** Bent round bar or cable through `points`: straight runs of `d` metres diameter. */
export function cable(points: readonly Vec3[], d: number, color: Vec3, segments = 5): Mesh {
  return merge(
    points
      .slice(1)
      .map((to, i) => beam({ from: points[i] as Vec3, to, width: d, segments, color })),
  );
}
