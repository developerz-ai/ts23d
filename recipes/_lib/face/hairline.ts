// Where hair and beard grow on a face bust's head, as regions (≤ 0 inside) drawn from the warped
// landmarks: the line of the sculpted cap, the hairline with the hair in front of the ears
// (./sideburn.ts), and the beard's.

import { dmath, type Field, type Vec3 } from '@developerz.ai/ts23d';
import type { HairStyle } from './hair-lines.ts';
import type { FaceHead } from './head.ts';
import { LEFT, MIDLINE } from './landmarks.ts';
import { segDist } from './relief.ts';
import { sideburn, withSideburn } from './sideburn.ts';

const lerp = (a: number, b: number, t: number): number => a + (b - a) * Math.min(1, Math.max(0, t));

/** The skin kept bare, `r` metres on a human, round each ear from its root to its (deformed) tip
 *  (> 0 there). (At 15 mm the ears stood in a shaved ring.) */
function earRing(head: FaceHead, r: number): Field {
  const tragion = head.map(LEFT.tragion);
  return (p) => {
    const tr: Vec3 = p[1] >= 0 ? tragion : [tragion[0], -tragion[1], tragion[2]];
    return r * head.scale - segDist(p, tr, head.earTips[p[1] >= 0 ? 0 : 1]);
  };
}

/** The hair in front of the ears (≤ 0 inside; ./sideburn.ts), run down into a full beard. */
export const sideburnOf = (head: FaceHead, beard = false): Field =>
  sideburn({
    tragion: head.map(LEFT.tragion),
    s: head.scale,
    ear: earRing(head, 0.007),
    down: beard ? 0.02 * head.scale : 0,
  });

/** Hairline (≤ 0 where hair grows): the cap's line, and down in front of the ears; a crest has
 *  shaved sides. */
export function hairlineOf(
  head: FaceHead,
  { cut, beard }: Pick<HairStyle, 'cut' | 'beard'>,
): Field {
  const cap = capLineOf(head, cut);
  return cut === 'crest' ? cap : withSideburn(cap, sideburnOf(head, beard === 'full'), head.scale);
}

/** The line of the sculpted cap (≤ 0 inside): above a line from the forehead to the nape, above the
 *  ears at the sides; a crest keeps a narrow strip. */
export function capLineOf(head: FaceHead, cut: HairStyle['cut']): Field {
  const s = head.scale;
  const fh = head.map(MIDLINE.forehead);
  const nape = head.map(MIDLINE.nape);
  const occ = head.map(MIDLINE.occiput);
  const earTop = head.map(LEFT.earTop);
  const earBack = head.map(LEFT.earBack);
  const tragion = head.map(LEFT.tragion);
  const euryon = head.map(LEFT.euryon);
  // (Long locks need more: they lie back over the ring, across the ear.)
  const ring = earRing(head, cut === 'long' ? 0.014 : 0.007);
  return (p) => {
    const t = (fh[0] - p[0]) / (fh[0] - occ[0]);
    // Not a ruled line: the temples recede (an M), and the edge wanders a few millimetres.
    const out = Math.min(1, Math.abs(p[1]) / (Math.abs(earTop[1]) || 1));
    const temple = 0.014 * s * out * out * Math.max(0, 1 - t * 2.5) * (cut === 'crest' ? 0 : 1);
    const wander = (dmath.sin(p[1] * 140 + 1.3) + dmath.sin(p[1] * 310)) * 0.0022 * s;
    // (The front line a brow's height above the brows: 4 cm lower it sat ON them, the fringe
    // hid the forehead and the eyebrows, and the face read as a mask under a bowl.)
    const line = lerp(fh[2] - 0.01 * s, nape[2] + 0.03 * s, t * t) + temple + wander;
    // Above the ear only behind its front edge: the temples follow the front line.
    const side =
      Math.abs(p[1]) > Math.abs(earTop[1]) * 0.78 &&
      p[0] > earBack[0] - 0.012 * s &&
      p[0] < tragion[0] + 0.004 * s;
    const ears = side ? earTop[2] + 0.006 * s - p[2] : -1;
    const strip = cut === 'crest' ? Math.abs(p[1]) - 0.03 * s : -1;
    // Never outside the skull's own width: the back of a long ear's blade is further than that
    // from the root → tip line, and a lock rooted on it hangs in the air beside the head.
    const wide = Math.abs(p[1]) - Math.abs(euryon[1]) - 0.006 * s;
    return Math.max(line - p[2], ears, strip, ring(p), wide);
  };
}

/** Beard region (≤ 0 inside): below the cheek line, in front of the ears, round the mouth. */
export function beardlineOf(head: FaceHead): Field {
  const s = head.scale;
  const mouth = head.map(MIDLINE.stomionSup);
  const menton = head.map(MIDLINE.menton);
  const cheek = head.map(LEFT.cheek);
  const tragion = head.map(LEFT.tragion);
  const sub = head.map(MIDLINE.subnasale);
  return (p) => {
    const cheekZ = cheek[2] - 0.006 * s - (p[0] - cheek[0]) * 0.25;
    const hole = dmath.hypot((p[0] - mouth[0]) * 1.3, p[1], (p[2] - mouth[2]) * 2) - 0.022 * s;
    const front = tragion[0] - 0.006 * s - p[0];
    const throat = menton[2] - 0.035 * s - p[2];
    // Never inside the mouth cavity (the skin's field is positive in there too). (Down to the
    // lower lip's base only: reaching the menton it also took the chin, which sits behind the
    // lips' front, and left a bare pale patch between the lip and the beard.)
    const cavity = Math.min(
      mouth[0] - 0.006 * s - p[0],
      0.032 * s - Math.abs(p[1]),
      p[2] - (mouth[2] - 0.011 * s),
      sub[2] - p[2],
    );
    return Math.max(p[2] - cheekZ, front, -hole, throat, cavity);
  };
}
