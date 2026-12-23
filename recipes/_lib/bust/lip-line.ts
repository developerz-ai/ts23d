// The line between closed lips as a groove a face's cell can hold. The base head's own is a slit 1 mm
// wide and up to 8 mm deep: a 3 mm cell meshed it as a row of teeth from corner to corner.

import { dmath, type SculptEdit } from '@developerz.ai/ts23d';
import { chain, type V } from './kit.ts';

/** The slit between `k`'s lips filled from behind to 2 mm under them, in `color`, corner to corner
 *  (left side; the sculpt mirrors). `H` = head height, metres. */
export function lipLine(
  k: { readonly stomion: V; readonly cheilion: V },
  H: number,
  color: V,
): SculptEdit {
  const [s, c] = [k.stomion, k.cheilion];
  const r = 0.012 * H;
  const path = [0, 0.2, 0.4, 0.6, 0.8, 0.95].map(
    (t): V => [
      s[0] - 0.008 * H + (c[0] - s[0]) * dmath.pow(t, 1.3) - r,
      Math.abs(c[1]) * t,
      s[2] + 0.002 * H,
    ],
  );
  return chain(
    path,
    path.map((_, i) => (i === path.length - 1 ? r * 0.6 : r)),
    { color, blend: 0.004 * H },
  );
}
