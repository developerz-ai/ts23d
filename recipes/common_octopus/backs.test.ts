// The web between the arms, as an engine draws it. Failure first: each triangle was turned by a vertex
// normal, so some on the steep folds and along the free edge faced inward (29 cm² far away).

import { describe, expect, it } from 'bun:test';
import { backViews, type Lod, triangleCount } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { backsSeen } from '../_lib/backs.ts';
import { common_octopus } from './common_octopus.ts';

/** Part by part: the most back it may show, cm², from the worst side. */
const PARTS: readonly [Lod, string, number][] = [
  [1, 'web', 2],
  [2, 'web', 8],
];

describe('no hole where an engine draws one side of a face', () => {
  for (const [lod, part, most] of PARTS)
    it(`LOD${lod}: ${part}`, () => {
      const asset = compiled(common_octopus, lod);
      // A part that is not there shows no back either.
      const mesh = asset.parts.find((p) => p.name === part)?.mesh;
      expect(mesh ? triangleCount(mesh) : 0).toBeGreaterThan(0);
      for (const v of backViews(asset)) expect([v.view, v.share < 0.005]).toEqual([v.view, true]);
      expect((backsSeen(asset, 0.003).get(part) ?? 0) * 1e4).toBeLessThan(most);
    }, 240_000);
});
