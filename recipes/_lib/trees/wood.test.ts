// The crown's wood grows out of the bole, not beside it. Failure case first: the leader's coarse tube,
// widened to look as thick as a round one, showed its corners through the bark under the fork.
import { describe, expect, it } from 'bun:test';
import { dmath, type Mesh, type Vec3 } from '@developerz.ai/ts23d';
import { spanAt } from './joint.ts';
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
  const fork = bole[2] ?? 0;
  const top = tree.nodes[fork]?.p[2] ?? 0;
  tree.girth(0.4, 2);
  const leader = (sides: number, on: number, bend = 0): Mesh =>
    limbWood(
      tree,
      fork,
      { thinnest: 0, bend, longest: 9, sides: () => sides },
      { strip: 'bark_oak', color: () => [1, 1, 1], bole: on },
    );
  const corners = (m: Mesh): Vec3[] =>
    Array.from(
      { length: m.positions.length / 3 },
      (_, i): Vec3 => [
        m.positions[i * 3] ?? 0,
        m.positions[i * 3 + 1] ?? 0,
        m.positions[i * 3 + 2] ?? 0,
      ],
    );

  for (const [sides, on] of [
    [3, 6],
    [6, 6],
    [10, 6],
    [6, 10],
    [3, 4],
    [5, 7],
  ] as const)
    it(`of ${sides} sides starts inside a bole of ${on}`, () => {
      const inside = corners(leader(sides, on)).filter((p) => p[2] < top - 0.01);
      expect(inside.length).toBeGreaterThan(sides);
      for (const [x, y] of inside)
        for (let k = 0; k < on; k++) {
          const a = ((k + 0.5) / on) * 2 * Math.PI;
          expect(x * dmath.cos(a) + y * dmath.sin(a)).toBeLessThan(0.4 * dmath.cos(Math.PI / on));
        }
    });

  // Failure first: rooted a node down and narrow there, it was still narrow at the fork when straightened.
  it('of as many sides as its bole leaves the fork at full width, straightened or not', () => {
    // (Straightened, it is one cone from its root 0.15 m down to its tip, and tapers on the way.)
    for (const [bend, wide] of [
      [0, 0.38],
      [1, 0.36],
    ] as const) {
      // As it is drawn there, not by its root: that is as wide whatever comes out of the bole.
      const m = leader(6, 6, bend);
      const widths = [0, 1, 2].map((k) => {
        const [lo, hi] = spanAt(m, (k * Math.PI) / 3 + Math.PI / 2, top, top + 0.01);
        return hi - lo;
      });
      expect(Math.max(...widths)).toBeGreaterThan(2 * wide);
    }
  });

  it('is open underneath where the detail says so: its foot is inside the bole', () => {
    const detail = { thinnest: 0, bend: 0, longest: 9, sides: () => 6 };
    const style = { strip: 'bark_oak', color: () => [1, 1, 1] as const, bole: 6 } as const;
    const [shut, open] = [false, true].map(
      (openRoots) => limbWood(tree, fork, { ...detail, openRoots }, style).indices.length / 3,
    );
    expect((shut ?? 0) - (open ?? 0)).toBe(6);
  });
});
