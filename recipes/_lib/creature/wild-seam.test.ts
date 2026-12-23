// A wild animal's head: its groom speaks head-local, and far off it meets the neck.
// The far mesh has no mane over the join of head and neck: its head must wear the body's far coat
// there. Failure first: painted as the near head, a pale skull stood on a dark neck as a ball.

import { describe, expect, it } from 'bun:test';
import {
  CREATURE_MATERIALS,
  defineMaterial,
  strandCells,
  type Vec3,
  worldMeshes,
} from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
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
    const parts = new Map(worldMeshes(compiled(animal, 2).parts));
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

describe('the head’s groom layers', () => {
  it('ask density and colour at the same point: the colour got the pitched one', () => {
    const [FRONT, BACK]: [Vec3, Vec3] = [
      [1, 0, 0],
      [0, 0, 1],
    ];
    defineMaterial(CREATURE_MATERIALS.fur_clumps);
    let from = 0;
    const groomed = defineWildCreature(
      { name: 'groomed', spec: { ...WOLF, cards: false } },
      {
        wear: { seed: 1 },
        ground: { band: 0.1, strength: 0 },
        groom: (info) => {
          from = info.head.lc * 0.8;
          return {
            body: [],
            head: [
              {
                name: 'muzzle',
                density: (p) => (p[0] > from ? 6000 : 0),
                length: 0.01,
                width: 0.006,
                cells: strandCells('fur_clumps', 'fur'),
                tone: [1, 1],
                // (A card's root lies a few millimetres under the skin it grew from.)
                color: (p) => (p[0] > from - 0.005 ? FRONT : BACK),
              },
            ],
          };
        },
      },
    );
    const fur = compiled(groomed, 2).parts.find((p) => p.name === 'head_fur')?.mesh;
    if (!fur) throw new Error('no head fur');
    let [front, back] = [0, 0];
    for (let i = 0; i < fur.colors.length; i += 3)
      if ((fur.colors[i] ?? 0) > (fur.colors[i + 2] ?? 0)) front++;
      else back++;
    expect(front).toBeGreaterThan(200);
    expect(back).toBe(0);
  });
});
