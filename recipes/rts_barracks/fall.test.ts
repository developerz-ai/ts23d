// A ruin is not swept: the stones lie where the walls came down. Failure first: a few tidy heaps in the
// middle of a bare floor, however little of the wall was left standing.

import { describe, expect, it } from 'bun:test';
import { boundsOf, createRng, type Mesh, prism, worldMeshes } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { fallOf, onPlinth, topAt } from './fall.ts';
import { GATE_HALF, HALF_X, HALF_Y, PLINTH, ROWS, wallCells } from './plan.ts';
import * as hall from './rts_barracks.ts';
import { rubble } from './wreck.ts';

/** Share of a metre-wide strip along the inside of the walls that has a stone lying on it. */
function strewn(stones: Mesh): number {
  let [hit, all] = [0, 0];
  for (let x = -HALF_X + 0.6; x < HALF_X - 0.5; x += 0.25)
    for (let y = -HALF_Y + 0.6; y < HALF_Y - 0.5; y += 0.25) {
      const edge = Math.min(HALF_X - Math.abs(x), HALF_Y - Math.abs(y));
      if (edge > 1.6 || (x > 0 && Math.abs(y) < GATE_HALF)) continue;
      all++;
      if ((topAt(stones, x, y) ?? 0) > PLINTH) hit++;
    }
  return hit / all;
}

describe('where walls fall', () => {
  const list = wallCells('complete', 'rubble', createRng(5));
  const fall = fallOf(list, ROWS, createRng(6));
  it('a heap at the foot of what fell, inside and over the edge, never in the gate', () => {
    expect(fall.inside.length).toBeGreaterThan(6);
    expect(fall.outside.length).toBeGreaterThan(0);
    for (const [x, y] of fall.inside) {
      expect(Math.min(HALF_X - Math.abs(x), HALF_Y - Math.abs(y))).toBeLessThan(1.8);
      expect(onPlinth(x, y)).toBe(true);
      expect(x > HALF_X - 1.8 && Math.abs(y) < GATE_HALF - 0.5).toBe(false);
    }
    for (const [x, y] of fall.outside) expect(onPlinth(x, y)).toBe(false);
  });

  it('sees the old heaps leave the foot of the walls clean', () => {
    const old = rubble(0, createRng(9), [0, 0, 0], [HALF_X - 1, HALF_Y - 1, 2.4], 72, PLINTH);
    expect(strewn(old.stones)).toBeLessThan(0.12);
  });
  for (const asset of [hall.rts_barracks_rubble, hall.rts_barracks_scaffold_rubble])
    it(`${asset.name}: stones along the walls`, () => {
      const m = [...worldMeshes(compiled(asset, 0).parts)].find(([n]) => n === 'rubble')?.[1];
      if (!m) throw new Error('no rubble');
      expect(strewn(m)).toBeGreaterThan(0.2);
    });
});

describe('topAt', () => {
  it('is the height of the stone under a spot, not its highest corner', () => {
    // A roof-shaped stone: a block laid by its top height would hover beside the ridge.
    const roof = prism({
      profile: [
        [-1, 0],
        [1, 0],
        [0, 1],
      ],
      plane: 'yz',
      depth: 2,
      color: [1, 1, 1],
    });
    expect(boundsOf(roof).max[2]).toBeCloseTo(1, 6);
    expect(topAt(roof, 0.1, 0.5)).toBeCloseTo(0.5, 6);
    expect(topAt(roof, 0.1, 3)).toBeNull();
  });
});
