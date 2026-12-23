// What a bust's LOD1 face draws on its mesh. Its 5 mm face cells average a mouth's line and an upper
// lid's margin into the skin round them, as LOD2's do (D615), and a face without either is asleep: the
// same mouth as LOD2's with a finer line, no brows (they are hairs still), and the upper lid's line
// over each eye.

import type { EyeSpec } from './eye.ts';
import { aperture, type FacePoints, type FarInk } from './face-forms.ts';
import type { V } from './kit.ts';

/** How far the lid's line runs under and over the aperture's upper arc, × the eyeball's radius. */
const UNDER = 0.12;
const OVER = 0.2;

export function midInk(mouth: FarInk, k: FacePoints, e: EyeSpec, lash: V): FarInk {
  const { upper } = aperture(k, e);
  const [ex, ey] = e.centre;
  const [inner, outer] = [Math.abs(k.endocanthion[1]), Math.abs(k.exocanthion[1])];
  const over = (p: V): number => upper(Math.abs(p[1]), p[2]) / e.r;
  // (Not on the lower arc's side of the corners, where the two circles run on past each other.)
  const onLid = (p: V): boolean =>
    p[0] > ex - 0.2 * e.r &&
    p[2] > e.centre[2] - 0.35 * e.r &&
    Math.abs(p[1]) > inner - 0.05 * e.r &&
    Math.abs(p[1]) < Math.max(outer, Math.abs(ey) + e.r) + 0.1 * e.r;
  return {
    cuts: [
      ...mouth.cuts,
      { phi: (p) => over(p) - OVER, within: onLid },
      { phi: (p) => over(p) + UNDER, within: onLid },
    ],
    colour: (p) => {
      const d = over(p);
      return onLid(p) && d > -UNDER && d < OVER ? lash : mouth.colour(p);
    },
  };
}
