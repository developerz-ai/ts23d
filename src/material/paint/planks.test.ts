// Boards on a strip meet the row's edges mid-board: a slat or a sash bar thinner than a board shows
// clean timber, not the joint, and the bands of a tall wall run on into each other.

import { describe, expect, it } from 'bun:test';
import { type Canvas, createCanvas } from './canvas.ts';
import { HOUSE_STRIPS } from './default-sheet.ts';
import { paintStrip } from './strip.ts';
import type { StripRecipe } from './types.ts';

const IDS = ['wood', 'oak', 'pine', 'wood_weathered', 'wood_painted'] as const;

function painted(id: (typeof IDS)[number], seed: number): Canvas {
  const r = HOUSE_STRIPS[id] as StripRecipe;
  const c = createCanvas(2048, 32, 4, r.scaleMetres, true);
  paintStrip(c, r, seed);
  return c;
}

/** Mean difference in tone and second colour between rows `a` and `b`. */
function apart(c: Canvas, a: number, b: number): number {
  let d = 0;
  for (let x = 0; x < c.w; x++)
    for (const m of [c.tone, c.mix]) d += Math.abs((m[a * c.w + x] ?? 0) - (m[b * c.w + x] ?? 0));
  return d / c.w;
}

describe('planks on a strip', () => {
  it('the last row runs on into the first, as any two rows of a board do', () => {
    for (const id of IDS) {
      const c = painted(id, 5);
      const steps = Array.from({ length: c.h - 1 }, (_, y) => apart(c, y, y + 1)).sort(
        (a, b) => a - b,
      );
      // Joints are the few largest steps: the wrap must not be one.
      const usual = steps[Math.floor(steps.length * 0.7)] ?? 0;
      expect({ id, ok: apart(c, c.h - 1, 0) <= usual * 1.2 }).toEqual({ id, ok: true });
    }
  });

  it('paint chips no more at the row’s edges than inside it', () => {
    let edge = 0;
    let all = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const c = painted('wood_painted', seed);
      const bare = (y: number): number =>
        c.mix.subarray(y * c.w, (y + 1) * c.w).filter((m) => m > 0.5).length / c.w;
      for (let y = 0; y < c.h; y++) all += bare(y) / c.h;
      edge += (bare(0) + bare(c.h - 1)) / 2;
    }
    expect(edge).toBeLessThan(all);
  });
});
