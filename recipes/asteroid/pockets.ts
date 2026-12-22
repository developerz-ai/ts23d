// Where the crystals grow: four pockets on filled cracks, the mining points.

import { dmath, type Rng, type Vec3 } from '@developerz.ai/ts23d';
import type { Crater } from './body.ts';
import type { FractureNetwork } from './fractures.ts';
import { cross, dot, len, norm, type V } from './vec.ts';

/** A pocket in a filled fracture where crystals grow. */
export interface Pocket {
  readonly at: V;
  readonly n: V;
  /** Along the crack. */
  readonly t: V;
}

/** Four pockets on filled cracks, on the upper half, clear of the basins and of each other; the
 * first where the hero camera sees it from the side. */
export function pocketsOn(
  rng: Rng,
  surface: (dir: Vec3) => V,
  gradient: (p: Vec3) => V,
  cracks: FractureNetwork,
  o: { readonly craters: readonly Crater[]; readonly lens: Vec3 },
): Pocket[] {
  const tries = Array.from({ length: 260 }, () => {
    const a = rng.range(0, Math.PI * 2);
    const up = rng.range(0.02, 0.85);
    const flat = Math.sqrt(1 - up * up);
    const at = surface([dmath.cos(a) * flat, dmath.sin(a) * flat, up]);
    cracks.seek(at);
    const clear = o.craters.every(
      (c) => len(at[0] - c.at[0], at[1] - c.at[1], at[2] - c.at[2]) > c.r * 1.15,
    );
    const ok = clear && cracks.filled(cracks.block, cracks.next);
    return ok ? [{ at, a: cracks.block, b: cracks.next, miss: cracks.gap }] : [];
  }).flat();
  const out: Pocket[] = [];
  for (let k = 0; k < 4; k++) {
    let best = Infinity;
    let found: (typeof tries)[number] | undefined;
    for (const t of tries) {
      if (out.some((p) => len(p.at[0] - t.at[0], p.at[1] - t.at[1], p.at[2] - t.at[2]) < 3.2))
        continue;
      const facing = dot(norm(t.at), o.lens);
      const score = t.miss + (k === 0 ? 2.5 * Math.abs(facing - 0.62) : 0);
      if (score < best) [best, found] = [score, t];
    }
    if (!found)
      throw new RangeError(
        `asteroid: ${k} of 4 places for crystals on this rock, each on a filled crack and 3.2 m from the ` +
          'next; take another seed, or a larger size',
      );
    const at = found.at;
    const n = gradient(at);
    const e = 0.15;
    const side = (p: Vec3): number => cracks.side(p, found.a, found.b);
    const face = norm([
      side([at[0] + e, at[1], at[2]]) - side([at[0] - e, at[1], at[2]]),
      side([at[0], at[1] + e, at[2]]) - side([at[0], at[1] - e, at[2]]),
      side([at[0], at[1], at[2] + e]) - side([at[0], at[1], at[2] - e]),
    ]);
    out.push({ at, n, t: norm(cross(n, face)) });
  }
  return out;
}
