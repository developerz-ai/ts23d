// The far rock, as an engine draws it. Failure first: the heaved slabs had no underside, and without the
// split stones between them one looked in under them (1.5 % of the picture).

import { describe, expect, it } from 'bun:test';
import { backViews, compile, type Lod } from '@developerz.ai/ts23d';
import { backsSeen } from '../_lib/backs.ts';
import { rts_resource, rts_resource_depleted } from './rts_resource.ts';

const ASSETS = { rts_resource, rts_resource_depleted };
/** Part by part: the most back it may show, cm², from the worst side. */
const PARTS: readonly [keyof typeof ASSETS, Lod, string, number][] = [
  ['rts_resource', 2, 'rock', 1],
  ['rts_resource_depleted', 2, 'rock', 1],
];

describe('no hole where an engine draws one side of a face', () => {
  for (const [name, lod, part, most] of PARTS)
    it(`${name} LOD${lod}: ${part}`, () => {
      const asset = compile(ASSETS[name], { lod });
      for (const v of backViews(asset)) expect([v.view, v.share < 0.005]).toEqual([v.view, true]);
      expect((backsSeen(asset, 0.01).get(part) ?? 0) * 1e4).toBeLessThan(most);
    }, 60_000);
});
