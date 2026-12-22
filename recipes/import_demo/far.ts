// The far head's hairline, mouth and brows. A few hundred triangles cannot hold a scan's painted
// lips, and from ten metres the face was plaster with two eyes under a zigzag of hair: they are cut
// into the thinned mesh as crisp shapes (../_lib/bust/far-ink.ts), at the scan's own landmarks and
// in its own colours.

import type { Mesh, Vec3 } from '@developerz.ai/ts23d';
import { farInk } from '../_lib/bust/face-forms.ts';
import { inked, slice } from '../_lib/bust/far-ink.ts';
import { SPEC } from '../_lib/bust/human/spec.ts';
import { LEFT, MIDLINE } from '../_lib/face/landmarks.ts';
import { hairDepth } from './hair.ts';
import { HM08, TONE, toBust } from './scan-head.ts';

const mid = (a: Vec3, b: Vec3): Vec3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];

/** The brows a quarter of the way to the skin: flat and at full strength they were two strips of
 *  tape. */
export const BROWS = mid(TONE.brow, mid(TONE.brow, TONE.base));
/** Where the crisp hairline starts: at the ears. */
export const FRONT = toBust(LEFT.tragion)[0];

/** The thinned `head` cut along its hairline, ready for the hair's paint (./hair.ts), and clean
 *  between: a vertex that had landed on a painted brow or a strand smeared it over its triangles. */
export function farHead(head: Mesh): Mesh {
  // (In front of the ears: behind, the paint's own fade is enough.)
  const m = slice(
    head,
    (p) => -hairDepth(p),
    (p) => p[0] > FRONT,
  );
  const colors = new Float32Array(m.colors);
  const [r] = TONE.base;
  for (let i = 0; i < colors.length; i += 3)
    if ((colors[i] ?? 0) < 0.85 * r) colors.set(TONE.base, i);
  return { ...m, colors };
}

/** `head` with its mouth and brows drawn on. */
export const inkedHead = (head: Mesh): Mesh =>
  inked(
    head,
    farInk(
      {
        stomion: toBust(mid(MIDLINE.stomionSup, MIDLINE.stomionInf)),
        cheilion: toBust(LEFT.cheilion),
        brow: toBust(HM08.brow),
        browOuter: toBust(HM08.browOuter),
      },
      SPEC.H,
      {
        lips: TONE.lips,
        dark: [0.16, 0.08, 0.07],
        brows: BROWS,
      },
    ),
  );
