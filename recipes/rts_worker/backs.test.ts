// The Delver far away, as an engine draws him. Failure first: one looked down into a boot (14 cm²) and up
// both sleeves past his hands (8 and 11).

import { describe, expect, it } from 'bun:test';
import { backViews, compile, type Lod } from '@developerz.ai/ts23d';
import { backsSeen } from '../_lib/backs.ts';
import { rts_worker } from './rts_worker.ts';

/** Part by part: the most back it may show, cm², from the worst side. */
const PARTS: readonly [Lod, string, number][] = [
  [2, 'boot_r', 5],
  [2, 'arm_l_fore', 5],
  [2, 'arm_r_fore', 5],
];

describe('no hole where an engine draws one side of a face', () => {
  for (const [lod, part, most] of PARTS)
    it(`LOD${lod}: ${part}`, () => {
      const asset = compile(rts_worker, { lod });
      for (const v of backViews(asset)) expect([v.view, v.share < 0.005]).toEqual([v.view, true]);
      expect((backsSeen(asset, 0.004).get(part) ?? 0) * 1e4).toBeLessThan(most);
    }, 60_000);
});
