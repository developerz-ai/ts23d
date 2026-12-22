// The far mesh has no mane over the join of head and neck: its head must wear the body's far coat
// there. Failure first: painted as the near head, a pale skull stood on a dark neck as a ball.

import { describe, expect, it } from 'bun:test';
import { compile, type Vec3, worldMeshes } from '@developerz.ai/ts23d';
import { defineWildCreature } from './wild.ts';
import { WOLF } from './wolf-spec.ts';

/** The far body's coat, unlike anything the head is painted with. */
const DARK: Vec3 = [0.02, 0.03, 0.09];

const animal = defineWildCreature(
  { name: 'far_seam', spec: { ...WOLF, cards: false } },
  {
    wear: { seed: 1 },
    ground: { band: 0.1, strength: 0 },
    base:
      () =>
      ({ c, lod, part }) =>
        lod === 2 && part === 'body' ? DARK : c,
  },
);

describe('the far head and neck', () => {
  it('share one coat where they meet, and the face keeps its own', () => {
    const parts = new Map(worldMeshes(compile(animal, { lod: 2 }).parts));
    const head = parts.get('head');
    if (!head) throw new Error('no head');
    const xs = head.positions.filter((_, i) => i % 3 === 0);
    const [lo, hi] = [Math.min(...xs), Math.max(...xs)];
    /** Mean redness against the dark coat's blue, in a slice of the head, rear 0 … nose 1. */
    const warm = (a: number, b: number): number => {
      let [sum, n] = [0, 0];
      xs.forEach((x, i) => {
        const t = (x - lo) / (hi - lo);
        if (t < a || t > b) return;
        sum += (head.colors[i * 3] ?? 0) - (head.colors[i * 3 + 2] ?? 0);
        n++;
      });
      return sum / Math.max(1, n);
    };
    expect(warm(0, 0.15)).toBeLessThan(0);
    expect(warm(0.6, 0.9)).toBeGreaterThan(0.05);
  });
});
