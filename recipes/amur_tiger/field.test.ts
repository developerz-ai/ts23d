// The tiger's old wounds lie in its coat. Failure first: hairless pale pink on orange read as chalk drawn
// across the shoulder, and on a black stripe as white paint.

import { describe, expect, it } from 'bun:test';
import type { Vec3 } from '@developerz.ai/ts23d';
import { WEAR } from './field.ts';

const lum = (c: Vec3): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const ORANGE: Vec3 = [0.62, 0.27, 0.07];
const STRIPE: Vec3 = [0.03, 0.025, 0.022];
const scarOn = (coat: Vec3, colour: typeof WEAR.scarColour): Vec3 =>
  typeof colour === 'function' ? colour(coat) : (colour ?? coat);

describe('healed rakes', () => {
  it('sees the old pale skin as brighter than the coat', () => {
    expect(lum(scarOn(ORANGE, [0.62, 0.46, 0.42]))).toBeGreaterThan(lum(ORANGE));
  });
  it('are never lighter than the orange they cross, and barely show on a stripe', () => {
    const on = lum(scarOn(ORANGE, WEAR.scarColour));
    expect(on).toBeLessThan(lum(ORANGE));
    expect(on).toBeGreaterThan(lum(ORANGE) * 0.5);
    expect(lum(scarOn(STRIPE, WEAR.scarColour))).toBeLessThan(0.12);
  });
});
