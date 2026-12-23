// A ruin's floor is not empty from afar. Failure first: LOD2 threw a few stones of its own at the places
// the walls had stood, so most of what the near heaps cover was bare floor, and the fallen roof was two
// pale cards with a red dot.

import { describe, expect, it } from 'bun:test';
import { type CompiledAsset, type Mesh, worldMeshes } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { onPlinth, topAt } from './fall.ts';
import { HALF_X, HALF_Y } from './plan.ts';
import * as hall from './rts_barracks.ts';
import { FLOOR } from './surface.ts';

const RUINS = [
  hall.rts_barracks_rubble,
  hall.rts_barracks_scaffold_rubble,
  hall.rts_barracks_foundation_rubble,
  hall.rts_barracks_foundation_damaged,
];

/** Stones and grit of an asset: what lies on its floor and in its yard. */
const stones = (a: CompiledAsset): Mesh[] =>
  [...worldMeshes(a.parts)].filter(([n]) => /^(rubble|debris)$/.test(n)).map(([, m]) => m);

/** How high the stones stand over the floor (or the yard's ground) at (x, y); 0 where there are none. */
const heapAt = (ms: readonly Mesh[], x: number, y: number): number =>
  Math.max(0, ...ms.map((m) => (topAt(m, x, y) ?? 0) - (onPlinth(x, y) ? FLOOR : 0)));

/** Share of the ground a near heap (over 15 cm) covers that has a far one on it, and the reverse. */
function match(asset: (typeof RUINS)[number]): { readonly kept: number; readonly true: number } {
  const [near, far] = [0, 2].map((lod) => stones(compiled(asset, lod as 0 | 2)));
  let [n, f, both] = [0, 0, 0];
  for (let x = -HALF_X - 1; x < HALF_X + 3; x += 0.3)
    for (let y = -HALF_Y - 2; y < HALF_Y + 2; y += 0.3) {
      const [a, b] = [heapAt(near ?? [], x, y) > 0.15, heapAt(far ?? [], x, y) > 0.06];
      if (a) n++;
      if (b) f++;
      if (a && b) both++;
    }
  return { kept: both / n, true: both / f };
}

describe('a ruin from afar', () => {
  for (const asset of RUINS)
    it(`${asset.name}: its heaps lie where the near ones do`, () => {
      const m = match(asset);
      expect(m.kept).toBeGreaterThan(0.6);
      expect(m.true).toBeGreaterThan(0.5);
    }, 120_000);
});
