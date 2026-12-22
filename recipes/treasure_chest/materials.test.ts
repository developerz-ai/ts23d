// What the chest's painters owe the sheet: the oak board starts over without a seam, and the animals
// inside the lid are body colour within a brush line.

import { describe, expect, it } from 'bun:test';
import { oakAt } from './materials.ts';
import { painted } from './painting.ts';

describe('chest materials', () => {
  it('runs the oak board into itself across the grain', () => {
    const board = 5 * 0.045;
    const steps = Array.from({ length: 360 }, (_, i) => i * 0.01);
    const jump = steps.map((x) => Math.abs(oakAt(x, 0).tone - oakAt(x, board).tone));
    expect(Math.max(...jump)).toBeLessThan(1e-6);
  });

  it('fills the tails with body colour inside their outline', () => {
    const bare = { h: 0.5, tone: 0.5, a: 0, b: 0, rough: 0.7 };
    // The griffin's tail runs straight down here: its middle, and 4.5 mm out to either side.
    const [x, y] = [0.0453, 0.258];
    const across = [-0.0045, 0, 0.0045].map((d) => painted(x + d, y, bare));
    const [left, middle, right] = across;
    expect(middle?.a).toBeGreaterThan(0.3);
    expect(middle?.b).toBeLessThan(0.05);
    expect(Math.min(left?.b ?? 0, right?.b ?? 0)).toBeGreaterThan(0.3);
  });
});
