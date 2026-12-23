// The goblin's wisps at the far LODs (D589): LOD1's few wisps and tufts curl on the dome instead of
// standing off it as quills (LOD0's lay as bent as staples, p99 29 mm off the skin; now only the tufts
// behind the ears stand), and LOD2 has none.

import { describe, expect, it } from 'bun:test';
import { compiled } from '@developerz.ai/ts23d/testing';
import { cardStandoff, quantile } from '../_lib/bust/hair.ts';
import { goblin_head } from './goblin_head.ts';
import { SK } from './spec.ts';

const mm = (m: number): number => Math.round(m * 10000) / 10;

describe('goblin wisps at LOD0', () => {
  it('lie on the dome: bent off it like staples they were white noodles in the air', () => {
    // (The tufts behind the ears stand off by design: the crown alone.)
    const a = compiled(goblin_head, 0);
    const hair = a.parts.find((p) => p.name === 'hair')?.mesh;
    if (!hair) throw new Error('no hair');
    const d = cardStandoff(a).filter(
      (_, i) => (hair.positions[i * 3 + 2] ?? 0) > SK.euryon[2] + 0.02,
    );
    expect(d.length).toBeGreaterThan(100);
    expect(mm(quantile(d, 0.95))).toBeLessThan(4);
  }, 120_000);
});

describe('goblin wisps at LOD1 and LOD2 (D589)', () => {
  // Before: the farthest 66 mm at both LODs — twice as wide, half the segments, LOD0's lift.
  it('curl on the dome at LOD1', () => {
    const d = cardStandoff(compiled(goblin_head, 1));
    expect(d.length).toBeGreaterThan(40);
    expect(mm(quantile(d, 1))).toBeLessThan(25);
  });
  it('are gone at LOD2: the last few were wire hanging over the dome', () => {
    const parts = compiled(goblin_head, 2).parts;
    expect(parts.some((p) => p.name === 'head')).toBe(true);
    expect(parts.some((p) => p.name === 'hair')).toBe(false);
  });
});

describe('the goblin’s comb-over', () => {
  // Before: 4 cm wisps scattered over the crown, combed back: staples.
  it.each([0, 1] as const)(
    'its locks reach over the dome from one side to the other at LOD%d',
    (lod) => {
      const hair = compiled(goblin_head, lod).parts.find((p) => p.name === 'hair')?.mesh;
      if (!hair) throw new Error('no hair');
      const ys: number[] = [];
      for (let i = 0; i < hair.positions.length; i += 3)
        if ((hair.positions[i + 2] ?? 0) > SK.euryon[2] + 0.02) ys.push(hair.positions[i + 1] ?? 0);
      expect(ys.length).toBeGreaterThan(60);
      // Rooted on the left, and past the middle on the right.
      expect(Math.max(...ys)).toBeGreaterThan(0.045);
      expect(ys.filter((y) => y < -0.02).length / ys.length).toBeGreaterThan(0.1);
    },
    120_000,
  );
});
