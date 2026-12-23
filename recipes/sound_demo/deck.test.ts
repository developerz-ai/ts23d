// The stand is a deck of planks. Failure first: it was one slab wearing a picture of a floor.

import { describe, expect, it } from 'bun:test';
import { backMap, box } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { boardsAt } from '../_lib/wood/grain.ts';
import { GAP, T } from './deck.ts';
import { sound_demo } from './sound_demo.ts';

describe('the deck', () => {
  it('sees a slab as one board', () =>
    expect(boardsAt(box({ size: [1.2, 3.4, T], color: [1, 1, 1] }), T)).toHaveLength(1));
  for (const lod of [0, 1, 2] as const)
    it(`is separate planks with a gap to drain at LOD${lod}`, () => {
      const m = compiled(sound_demo, lod).parts.find((p) => p.name === 'deck')?.mesh;
      if (!m) throw new Error('no deck');
      const boards = boardsAt(m, T);
      expect(boards).toHaveLength(24);
      for (const [i, [lo, hi]] of boards.entries()) {
        expect(hi - lo).toBeLessThan(0.15);
        if (i > 0) expect(lo - (boards[i - 1]?.[1] ?? 0)).toBeGreaterThan(GAP * 0.9);
      }
    });

  // The boards stand out over the frame, and had no underside: from low down one saw into them.
  for (const lod of [0, 1, 2] as const)
    it(`is closed where the boards stand out over the frame at LOD${lod}`, () => {
      const stand = compiled(sound_demo, lod);
      const deck = { ...stand, parts: stand.parts.filter((p) => p.name === 'deck') };
      for (const [label, dir, up] of [
        ['straight up', [0, 0, 1], [1, 0, 0]],
        ['under an end', [-1, 0, 0.35], [0, 0, 1]],
        ['under a side', [0, -1, 0.35], [0, 0, 1]],
      ] as const)
        expect([label, backMap(deck, { label, dir, up }, { px: 0.004 }).share]).toEqual([label, 0]);
    });
});
