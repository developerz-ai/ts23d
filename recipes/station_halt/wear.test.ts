// Rust on the canopy's sheets. Failure first: their top was one clean grey from end to end.
import { describe, expect, it } from 'bun:test';
import { createRng, type Vec3 } from '@developerz.ai/ts23d';
import { canopyWear } from './wear.ts';

const ZINC: Vec3 = [0.4, 0.4, 0.4];
const worn = canopyWear(createRng(3), { wallX: 0, edgeX: 3 });
/** How much redder than grey a point of the canopy is, `up` 1 on its top and −1 under it. */
const rust = (x: number, y: number, up: 1 | -1): number => {
  const [r, g] = worn([x, y, 3], [0, 0, up], ZINC);
  return r / g;
};
const along = Array.from({ length: 400 }, (_, i) => i * 0.05 - 10);

describe('the canopy', () => {
  it('has rusted in runs: some sheets, not most', () => {
    const share = along.filter((y) => rust(2.5, y, 1) > 1.2).length / along.length;
    expect(share).toBeWithin(0.03, 0.4);
  });

  it('lets the rust run down the slope: where the edge is red, the sheet above it is too', () => {
    const red = along.filter((y) => rust(2.9, y, 1) > 1.25);
    expect(red.length).toBeGreaterThan(5);
    const above = red.filter((y) => rust(1.5, y, 1) > 1.05).length;
    expect(above / red.length).toBeGreaterThan(0.8);
  });

  it('keeps it off the soffit, which is sooted', () => {
    for (const y of along) expect(rust(2.5, y, -1)).toBeLessThan(1.12);
  });
});
