// The coat at the far LOD, where a few hundred triangles have to stand for it: pointed locks of one
// triangle each, twice as many for the budget as the near coat's quads, set where they break the
// animal's outline (back, chest, breeches, belly line), and the shade under the trunk that the near
// coat's own depth gives it.

import type { Mesh, Vec3 } from '@developerz.ai/ts23d';
import { smooth } from './wild-marks.ts';

/** One-quad cards (`hairCards`, one segment) as single triangles: the root edge and one tip, which
 *  takes the middle of its cell. Vertices 0 and 1 of a lock still straddle its root. */
export function pointed(cards: Mesh): Mesh {
  const n = cards.positions.length / 12;
  const take = (src: Float32Array, k: number): Float32Array => {
    const out = new Float32Array(n * 3 * k);
    for (let i = 0; i < n; i++)
      for (let c = 0; c < k; c++) {
        const v = (j: number): number => src[(i * 4 + j) * k + c] ?? 0;
        out[i * 3 * k + c] = v(0);
        out[(i * 3 + 1) * k + c] = v(1);
        out[(i * 3 + 2) * k + c] = (v(2) + v(3)) / 2;
      }
    return out;
  };
  const indices = new Uint32Array(n * 3);
  for (let i = 0; i < n; i++) {
    // The quad's first triangle runs root, root, tip, or root, tip, tip on a flipped card.
    const flipped = cards.indices[i * 6 + 1] !== i * 4 + 1;
    indices.set(flipped ? [i * 3, i * 3 + 2, i * 3 + 1] : [i * 3, i * 3 + 1, i * 3 + 2], i * 3);
  }
  return {
    positions: take(cards.positions, 3),
    normals: take(cards.normals, 3),
    uvs: take(cards.uvs, 2),
    colors: take(cards.colors, 3),
    indices,
  };
}

/** The trunk a far coat lies on: shoulder height, and the x of the shoulder and of the hip. */
export interface FarTrunk {
  readonly height: number;
  readonly shoulder: number;
  readonly hip: number;
}

/** 0..1 where a lock stands in the outline seen from the side or the front: along the back, down the
 *  chest and the breeches, and under the belly. */
export function farOutline({ height: H, shoulder, hip }: FarTrunk): (p: Vec3, n: Vec3) => number {
  return (p, n) => {
    const z = p[2] / H;
    const back = smooth(0.35, 0.75, n[2]) * smooth(0.72, 0.86, z);
    const chest =
      smooth(0.35, 0.75, n[0]) *
      smooth(shoulder - H * 0.02, shoulder + H * 0.08, p[0]) *
      smooth(0.42, 0.5, z);
    const breeches =
      smooth(-0.45, -0.8, n[0]) * smooth(hip, hip - H * 0.08, p[0]) * smooth(0.4, 0.5, z);
    const belly = smooth(-0.1, -0.5, n[2]) * smooth(0.36, 0.42, z) * smooth(0.66, 0.58, z);
    return Math.max(back, chest, breeches * 0.8, belly * 0.6);
  };
}

/** What the far coat's colour is multiplied by: the underside lies in its own shade, down to `dark`,
 *  and the flank darkens toward it. */
export function farShade(height: number, dark = 0.5): (p: Vec3, n: Vec3) => number {
  return (p, n) => {
    const trunk = smooth(height * 0.34, height * 0.42, p[2]);
    const under = smooth(0.15, -0.65, n[2]);
    const low = smooth(height * 0.72, height * 0.46, p[2]) * 0.25;
    return 1 - (1 - dark) * trunk * Math.max(under, low);
  };
}
