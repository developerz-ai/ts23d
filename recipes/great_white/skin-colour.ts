// The white shark's skin paint: grey back with a bronze cast and break-up, the ragged sharp line to
// the white belly (the trunk's columns are bent onto it), the lateral line, dark keels and gill
// slits, the mouth pocket's red. Shared by the trunk and the lower jaw's skin, so they match.

import type { Vec3 } from '@developerz.ai/ts23d';
import { fbm, gauss, mixRgb, noise, scale, smooth, TAU } from '../_lib/body-plan-kit.ts';
import {
  angleAtWidth,
  angleOfShare,
  axisZ,
  COLOUR,
  gillField,
  pocketMask,
  shadeLine,
  tOf,
  topZ,
} from './anatomy.ts';

/** Columns either side of the colour line are bent onto it, so its edge follows the mesh. */
const LINE_GAP = 0.012;
const lineColumn = (sides: number): number => Math.round(0.62 * (sides / 2));

/** Column position in half a section: 0 top .. sides/2 bottom, with the mirrored side's sign. */
function columnOf(a: number, sides: number): { k: number; side: 1 | -1 } {
  const half = a <= Math.PI + 1e-9;
  return { k: ((half ? a : TAU - a) / Math.PI) * (sides / 2), side: half ? 1 : -1 };
}

/** The true section angle of a loft column at ring t. */
export function warpAngle(t: number, a: number, sides: number): number {
  if (sides % 2 === 1) return a;
  const { k, side } = columnOf(a, sides);
  const J = lineColumn(sides);
  const at = angleOfShare(t, shadeLine(t, side));
  const rest = sides / 2 - J - 1;
  const w =
    k <= J
      ? (k / J) * (at - LINE_GAP)
      : at + LINE_GAP + ((k - J - 1) / rest) * (Math.PI - at - LINE_GAP);
  return side > 0 ? w : TAU - w;
}

/** The caudal keel's share along the peduncle, 0..1. */
export const keelAt = (t: number): number => smooth(0.73, 0.79, t) * (1 - smooth(0.86, 0.885, t));

/** Height share of the lateral line: high behind the gills, running level down the flank. */
const lateralShare = (t: number): number => 0.3 - 0.18 * smooth(0.28, 0.7, t);

/** Skin colour: grey back with a bronze cast, sharp ragged line, white belly, dark slits. */
export function trunkColour(p: Vec3, t: number, raw: number, sides: number): Vec3 {
  const { k, side } = columnOf(raw, sides);
  const h = (p[2] - axisZ(t)) / Math.max(0.02, topZ(t) - axisZ(t));
  const white = sides % 2 === 1 ? 1 - smooth(-0.3, -0.1, h) : k > lineColumn(sides) + 0.5 ? 1 : 0;
  const out = colourAt(p, t, warpAngle(t, raw, sides), side, white, sides);
  const m = pocketMask(p[0], p[1]);
  return p[2] < axisZ(t) && m > 0.02 ? mixRgb(out, COLOUR.mouth, smooth(0.05, 0.6, m)) : out;
}

/**
 * The head's skin colour at a point below the axis that is not on the trunk mesh (the lower jaw's
 * skin): the same paint, white below the ragged line at the same true angle, with LOD0 break-up.
 */
export function skinColour(p: Vec3): Vec3 {
  const t = tOf(p[0]);
  const side = p[1] >= 0 ? 1 : -1;
  const a = angleAtWidth(t, p[1]);
  const white = a > angleOfShare(t, shadeLine(t, side)) ? 1 : 0;
  return colourAt(p, t, side > 0 ? a : TAU - a, side, white, 88);
}

/** Skin colour from the true section angle `a`, the side and how white the point is. */
function colourAt(p: Vec3, t: number, a: number, side: 1 | -1, white: number, sides: number): Vec3 {
  const c = axisZ(t);
  const h = (p[2] - c) / Math.max(0.02, topZ(t) - c);
  const seed = side > 0 ? 9 : 19;
  const mottle = fbm(t * 90, a * 9, seed);
  let back = mixRgb(COLOUR.back, COLOUR.backDark, smooth(-0.1, 0.95, h) * 0.8);
  back = mixRgb(back, COLOUR.bronze, smooth(0.42, 0.7, mottle) * 0.3);
  // Skin break-up, design: broad cloudy patches and a fine freckle, up close only.
  if (sides > 20) {
    const cloud = 0.86 + 0.28 * fbm(t * 24, a * 2.6, seed + 3);
    const freckle = noise(t * 310, a * 34, seed + 5) > 0.74 ? 0.86 : 1;
    back = scale(back, cloud * freckle);
  }
  // The lateral line, a faint pale thread of pores; the keel's ridge dark from the side.
  if (sides > 20) {
    const line =
      gauss(h - lateralShare(t), 0.035) * smooth(0.27, 0.32, t) * (1 - smooth(0.8, 0.86, t));
    back = mixRgb(back, COLOUR.belly, 0.34 * line);
  }
  back = mixRgb(back, COLOUR.tip, 0.7 * keelAt(t) * gauss(h, 0.3));
  let out = mixRgb(back, COLOUR.belly, white);
  if (sides > 20 && white > 0.5 && noise(t * 260, a * 30, seed + 7) > 0.86)
    out = mixRgb(out, COLOUR.back, 0.16);
  const g = gillField(t, a);
  return mixRgb(out, COLOUR.slit, smooth(0.25, 0.8, g.slit));
}
