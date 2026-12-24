// How a fin on the midline sits in the body: the measure behind the fin tests of the fish.

import type { Mesh } from '@developerz.ai/ts23d';
import { rayHit } from '../finish/field.ts';

/**
 * How deep the root of a midline fin lies under the skin of `body`, metres, at `n` places along its root
 * from `from` to `to` (x): negative where it hangs clear. `up` is 1 for a fin on the back, -1 below. A part
 * check asks whether a fin touches anywhere, and a fin whose front half does passes it.
 */
export function rootDepths(
  fin: Mesh,
  body: Mesh,
  up: 1 | -1,
  [from, to]: readonly [number, number],
  n = 9,
): number[] {
  const P = fin.positions;
  const at = (x: number): number => {
    let root = Number.POSITIVE_INFINITY;
    for (let t = 0; t < fin.indices.length; t += 3)
      for (let e = 0; e < 3; e++) {
        const a = (fin.indices[t + e] ?? 0) * 3;
        const b = (fin.indices[t + ((e + 1) % 3)] ?? 0) * 3;
        const [xa, xb] = [P[a] ?? 0, P[b] ?? 0];
        if (xa === xb || (xa - x) * (xb - x) > 0) continue;
        const u = (x - xa) / (xb - xa);
        const [za, zb] = [P[a + 2] ?? 0, P[b + 2] ?? 0];
        root = Math.min(root, up * (za + u * (zb - za)));
      }
    // (Half a millimetre beside the midline: a ray down the seam can slip between two faces.)
    const skin = rayHit(body, [x, 0.0005, up * 50], [0, 0, -up]);
    return skin && Number.isFinite(root) ? up * skin[2] - root : Number.NEGATIVE_INFINITY;
  };
  return Array.from({ length: n }, (_, i) => at(from + ((to - from) * (i + 0.5)) / n));
}
