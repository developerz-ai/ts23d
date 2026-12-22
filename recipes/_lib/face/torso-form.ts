// The form a face bust's clothes hang on (../bust/drape/form.ts), from the warped base: its own
// neck, shoulders and chest down to where a carver would end it. The base mesh has arms and a chest
// that runs on below the frame; sawn off flat they were two dark ovals and a slab, so past the
// shoulders the form turns in to the socle instead.

import type { Vec3 } from '@developerz.ai/ts23d';
import { drapeForm, type Form } from '../bust/drape/form.ts';
import { clipCap } from './clip.ts';
import { CUT_Z, type FaceHead } from './head.ts';
import { LEFT, MIDLINE } from './landmarks.ts';
import { meshField } from './mesh-field.ts';
import { quadToMesh, stripUv } from './quad.ts';

/** Where a face bust ends (bust space): the socle's top, 5.5 cm under the scaling's pivot. */
export const BASE_Z = CUT_Z - 0.055;

const GREY: Vec3 = [0.5, 0.5, 0.5];

export function torsoForm(head: FaceHead, shoulders: number, inset = 0): Form {
  const s = head.scale;
  const nape = head.map(MIDLINE.nape);
  const throat = head.map(MIDLINE.throat);
  const jug = head.map(MIDLINE.jugular);
  // (Closed below the socle: an open mesh has no inside, see hair.ts `measureScalp`.)
  const body = clipCap(
    quadToMesh(head.mesh, () => GREY, stripUv('plain')),
    [{ at: [0, 0, BASE_Z - 0.05], normal: [0, 0, -1] }],
    GREY,
  );
  const wide = Math.abs(head.map(LEFT.neck)[1]);
  const cx = (nape[0] + throat[0]) / 2;
  const lo = Math.min(throat[2], nape[2]) - 0.014 * s;
  const rise = (nape[2] - throat[2] + 0.01 * s) / (throat[0] - nape[0]);
  return drapeForm({
    body: meshField(body, 0.006 * s, 3).field,
    centre: [cx, 0, jug[2]],
    // (Lifted away beside the neck: a brute's shoulders stand as high as the root of it.)
    neck: (p) =>
      p[2] -
      lo -
      Math.max(0, rise) * (throat[0] - p[0]) -
      0.9 * Math.max(0, Math.abs(p[1]) - 1.1 * wide),
    // (The declared width is over the clothes: an outfit with armour on the shoulders asks for a
    // body that much narrower, `inset`.)
    halfWidth: 0.15 * s * shoulders + 0.069 - inset,
    shoulderZ: jug[2] + 0.026 * s,
    front: jug[0] - cx + 0.03 * s,
    back: 0.09 * s,
    base: { z: BASE_Z, r: 0.07 * s },
  });
}
