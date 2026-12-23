// The asset stands on z = 0. Failure first: rubble bedded 12 to 16 cm "into the ground" became the lowest
// point of the asset, and every render lifted the hall, its yard and its heaps off the floor by that much.

import { describe, expect, it } from 'bun:test';
import { boundsOf, worldMeshes } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import * as hall from './rts_barracks.ts';
import { PRESS } from './timber.ts';

const STAGES = [
  hall.rts_barracks_damaged,
  hall.rts_barracks_foundation,
  hall.rts_barracks_foundation_damaged,
  hall.rts_barracks_scaffold_damaged,
  hall.rts_barracks_scaffold_rubble,
];

describe('ground line', () => {
  for (const asset of STAGES)
    for (const lod of [0, 2] as const)
      it(`${asset.name} LOD${lod}: nothing sinks deeper than it is pressed in`, () => {
        for (const [name, mesh] of worldMeshes(compiled(asset, lod).parts))
          expect([name, boundsOf(mesh).min[2] >= -PRESS - 0.005]).toEqual([name, true]);
      });
});
