// The bust under the collar, as an engine draws it. Failure first: the scan brings no body, and between
// its collar and the shirt one looked down into a hollow one, near and far.

import { describe, expect, it } from 'bun:test';
import { backViews, compile, type Lod } from '@developerz.ai/ts23d';
import { backsSeen } from '../_lib/backs.ts';
import { import_demo } from './import_demo.ts';

/** Part by part: the most back it may show, cm², from the worst side. */
const PARTS: readonly [Lod, string, number][] = [
  [0, 'clothes', 0.6],
  [2, 'clothes', 2],
];

describe('no hole where an engine draws one side of a face', () => {
  for (const [lod, part, most] of PARTS)
    it(`LOD${lod}: ${part}`, () => {
      const asset = compile(import_demo, { lod });
      for (const v of backViews(asset)) expect([v.view, v.share < 0.005]).toEqual([v.view, true]);
      expect((backsSeen(asset, 0.001).get(part) ?? 0) * 1e4).toBeLessThan(most);
    }, 120_000);
});
