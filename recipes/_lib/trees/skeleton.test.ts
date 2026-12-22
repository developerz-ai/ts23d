// Grown wood reaches its leaves and keeps da Vinci's rule. Failure case first: laid limbs alone leave
// leaf masses hanging in the air.
import { describe, expect, it } from 'bun:test';
import { createRng, dmath, length, sub, type Vec3 } from '@developerz.ai/ts23d';
import { buds, type Mass } from './crown.ts';
import { limbLine, Skeleton } from './skeleton.ts';

const masses: readonly Mass[] = [
  { c: [4, 0, 7], r: [2, 2, 1.5] },
  { c: [-3, 3, 8], r: [2, 2, 1.5] },
  { c: [-2, -4, 6], r: [2, 2, 1.5] },
  { c: [0, 0, 10], r: [2, 2, 1.5] },
];
const points = buds(masses, 2, createRng(3));

function young(): { tree: Skeleton; fork: number } {
  const tree = new Skeleton([0, 0, 0]);
  const fork = tree.limb(0, [
    [0, 0, 1],
    [0, 0, 2.5],
    [0, 0, 4],
  ])[2];
  const way = createRng(1);
  tree.limb(
    fork ?? 0,
    limbLine({ from: [0, 0, 4], yaw: 0, slope: 30, rise: 0, metres: 2, steps: 3, crook: 15 }, way),
  );
  return { tree, fork: fork ?? 0 };
}
const furthest = (tree: Skeleton): number =>
  Math.max(...points.map((b: Vec3) => Math.min(...tree.nodes.map((n) => length(sub(n.p, b))))));
const grown = (): Skeleton => {
  const { tree, fork } = young();
  tree.reach(
    { buds: points, step: 0.5, stop: 0.7, wander: 0.25, lift: 0.05, from: fork },
    createRng(2),
  );
  return tree;
};

describe('space colonisation', () => {
  it('laid limbs alone leave buds metres from any wood', () => {
    expect(furthest(young().tree)).toBeGreaterThan(4);
  });

  it('grown, no bud is further from wood than the reach asked for', () => {
    expect(furthest(grown())).toBeLessThanOrEqual(0.7);
  });

  it('the bole stays clean: nothing sprouts below the fork', () => {
    const tree = grown();
    for (const id of [0, 1, 2]) expect(tree.nodes[id]?.children.length).toBe(1);
  });

  it('a node pulled evenly from both sides grows to one of them, not on the spot', () => {
    const tree = new Skeleton([0, 0, 0]);
    const even = [
      [1, 0, 0],
      [-1, 0, 0],
    ] as const;
    tree.reach({ buds: even, step: 0.5, stop: 0.2, wander: 0, lift: 0, from: 0 }, createRng(1));
    for (const n of tree.nodes.slice(1))
      expect(length(sub(n.p, tree.nodes[n.parent]?.p ?? n.p))).toBeGreaterThan(0.1);
    for (const b of even)
      expect(Math.min(...tree.nodes.map((n) => length(sub(n.p, b))))).toBeLessThanOrEqual(0.2);
  });

  it('a step longer than the way to its bud stops there, and does not come back over itself', () => {
    const tree = new Skeleton([0, 0, 0]);
    const bud: Vec3 = [0.625, 0, 0];
    tree.reach({ buds: [bud], step: 1, stop: 0.125, wander: 0, lift: 0, from: 0 }, createRng(1));
    expect(tree.nodes.map((n) => n.p)).toEqual([[0, 0, 0], bud]);
  });

  it('is the same tree for the same seed', () => {
    expect(grown().nodes.map((n) => n.p)).toEqual(grown().nodes.map((n) => n.p));
  });
});

describe('limb girth', () => {
  it('the cross-sections leaving a fork add up to the one entering it (exponent 2)', () => {
    const tree = grown();
    tree.girth(0.3, 2);
    expect(tree.nodes[0]?.r).toBeCloseTo(0.3, 9);
    for (const n of tree.nodes) {
      if (n.children.length === 0) continue;
      const out = n.children.reduce((s, c) => s + dmath.pow(tree.nodes[c]?.r ?? 0, 2), 0);
      expect(out).toBeCloseTo(n.r * n.r, 9);
    }
  });

  it('every node belongs to exactly one limb, and each limb starts on its parent', () => {
    const tree = grown();
    tree.girth(0.3, 2.2);
    const runs = tree.limbs();
    const seen = runs.flatMap((r, k) => (k === 0 ? r : r.slice(1)));
    expect(seen.length).toBe(tree.nodes.length);
    expect(new Set(seen).size).toBe(tree.nodes.length);
    for (const r of runs.slice(1)) expect(tree.nodes[r[1] ?? 0]?.parent).toBe(r[0] ?? -1);
  });
});
