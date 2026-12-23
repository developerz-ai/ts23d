// Nothing of the car shows its back: an engine draws a face from the front alone, and where a back
// is nearest there is a hole. Failure first: the open hood had no underside at LOD1 and LOD2 and a
// pad that faced the wrong way at LOD0, and rims, lamp pockets and gills were inside out.

import { describe, expect, it } from 'bun:test';
import { backViews, boundsOf, worldMeshes } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { swung } from '../_lib/swung.ts';
import { roadster_v10, roadster_v10_open } from './roadster_v10.ts';

/** Largest share of any view that may show backs, 0–1. */
const MOST = 0.005;
/** The same for one part of the near model, where every small lathe and tub counts. */
const MOST_OF_A_PART = 0.0007;

describe('roadster_v10 as an engine draws it', () => {
  for (const asset of [roadster_v10, roadster_v10_open])
    for (const lod of [0, 1, 2] as const)
      it(`${asset.name} LOD${lod}: no view shows more than half a percent of backs`, () => {
        for (const { view, share, parts } of backViews(compiled(asset, lod))) {
          const worst = parts[0] ? `${parts[0].part} ${(parts[0].share * 100).toFixed(2)} %` : '';
          expect({ view, worst, ok: share <= MOST }).toEqual({ view, worst, ok: true });
        }
      });

  // The closed car's clips open the same panels: far off, its hood and trunk lid were single sheets
  // over nothing, and 37 % of the front view was a hole.
  for (const asset of [roadster_v10, roadster_v10_open])
    for (const lod of [0, 1, 2] as const)
      it(`${asset.name} LOD${lod}: nor with its clips half way, every panel at the end of its swing`, () => {
        const still = compiled(asset, lod);
        const swinging = swung(still);
        // The swing is real: the hood's nose is a metre from where it rests.
        const hood = (c: typeof still): number => {
          const m = worldMeshes(c.parts).get('hood');
          return m ? boundsOf(m).max[2] : 0;
        };
        expect(Math.abs(hood(swinging) - hood(still))).toBeGreaterThan(0.8);
        for (const { view, share, parts } of backViews(swinging)) {
          const worst = parts[0] ? `${parts[0].part} ${(parts[0].share * 100).toFixed(2)} %` : '';
          expect({ view, worst, ok: share <= MOST }).toEqual({ view, worst, ok: true });
        }
      });

  // Steering hub, gearbox, speakers, tyre rings and the fuel flap are too small for the share above.
  it('the near model turns no part of it inside out', () => {
    for (const asset of [roadster_v10, roadster_v10_open])
      for (const { view, parts } of backViews(compiled(asset, 0)))
        for (const { part, share } of parts)
          expect({ view, part, ok: share <= MOST_OF_A_PART }).toEqual({ view, part, ok: true });
  });
});
