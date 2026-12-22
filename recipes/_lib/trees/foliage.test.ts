// Leaf sprays keep off the ground. Failure case first: a spray hanging down from 0.7 m was shortened to a
// third at most, and ended under the clearance the swaying crown needs.
import { describe, expect, it } from 'bun:test';
import { createRng, type Mesh } from '@developerz.ai/ts23d';
import type { CrownLight, Mass } from './crown.ts';
import { CLEAR, foliage, type Leafage } from './foliage.ts';
import { Skeleton } from './skeleton.ts';

const leaf: Leafage = {
  uv: (x, y) => [x, y],
  size: [1, 0.6],
  sprays: 5,
  fan: 0.5,
  rise: 0,
  bend: 0.12,
  vary: 0.1,
  along: 0,
};
const masses: readonly Mass[] = [{ c: [0, 0, 3], r: [2, 2, 2] }];
const light: CrownLight = {
  sunny: [1, 1, 1],
  shady: [1, 1, 1],
  heart: [0, 0, 3],
  reach: [2, 2, 2],
};

/** The leaves of one twig that hangs straight down to `tip` metres above the ground. */
const hanging = (tip: number, flat: boolean, seed: number): Mesh => {
  const tree = new Skeleton([0, 0, tip + 1]);
  tree.limb(0, [[0, 0, tip]]);
  const detail = { sprays: 5, grow: 1, flat };
  return foliage(tree, masses, light, leaf, detail, createRng(seed), [0, 0, 0]);
};
const lowest = (m: Mesh): number => Math.min(...m.positions.filter((_, i) => i % 3 === 2));

describe('foliage near the ground', () => {
  for (const flat of [true, false])
    it(`${flat ? 'flat' : 'bent'} sprays stay clear of it, corners and all`, () => {
      let cards = 0;
      for (let seed = 1; seed <= 20; seed++)
        for (const tip of [0.7, 0.9, 1.2, 1.6]) {
          const m = hanging(tip, flat, seed);
          cards += m.indices.length;
          if (m.indices.length > 0) expect(lowest(m)).toBeGreaterThanOrEqual(CLEAR - 1e-6);
        }
      expect(cards).toBeGreaterThan(0);
    });

  it('leaves a twig high up all its sprays', () => {
    expect(hanging(3, true, 1).indices.length / 3).toBe(2 * 5);
  });
});
