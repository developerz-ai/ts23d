// The crown's wood grows out of the bole, not beside it. Failure case first: the leader's coarse tube,
// widened to look as thick as a round one, showed its corners through the bark under the fork.
import { describe, expect, it } from 'bun:test';
import { dmath } from '@developerz.ai/ts23d';
import { Skeleton } from './skeleton.ts';
import { limbWood } from './wood.ts';

describe('the leader', () => {
  const tree = new Skeleton([0, 0, 0]);
  const bole = tree.limb(0, [
    [0, 0, 2],
    [0, 0, 4],
    [0, 0, 6],
    [0, 0, 8],
  ]);
  const [root = 0, fork = 0] = bole.slice(1, 3);
  tree.girth(0.4, 2);

  for (const sides of [3, 6, 10])
    it(`starts inside a six-sided bole, itself of ${sides} sides`, () => {
      const m = limbWood(
        tree,
        fork,
        { thinnest: 0, bend: 0, longest: 9, sides: () => sides },
        { strip: 'bark_oak', color: () => [1, 1, 1] },
      );
      const flats = 0.4 * dmath.cos(Math.PI / 6);
      let seen = 0;
      for (let i = 0; i < m.positions.length; i += 3) {
        if ((m.positions[i + 2] ?? 0) > (tree.nodes[root]?.p[2] ?? 0) + 0.1) continue;
        seen++;
        expect(dmath.hypot(m.positions[i] ?? 0, m.positions[i + 1] ?? 0)).toBeLessThan(flats);
      }
      expect(seen).toBeGreaterThan(sides);
    });
});
