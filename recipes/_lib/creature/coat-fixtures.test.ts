// What the coat's measurements say of a leg that is not all there. Failure first: a leg with a gap in its
// shaft had the narrowest waist of all.

import { describe, expect, it } from 'bun:test';
import { type Asset, defineAsset, merge, type Vec3 } from '@developerz.ai/ts23d';
import { type LegJoints, waistOf } from './coat-fixtures.ts';
import { blob, skinTube } from './lowpoly.ts';

/** Shoulder, elbow, wrist, foot of a straight leg. */
const LEG: LegJoints = [
  [0, 0.1, 0.8],
  [0, 0.1, 0.6],
  [0, 0.1, 0.2],
  [0, 0.1, 0.05],
];
const GREY: Vec3 = [0.5, 0.5, 0.5];
/** Shafts between these heights, 3 cm thick, and a wrist of 5 cm on them. */
const leg = (name: string, shafts: readonly (readonly [number, number])[], rings = 30): Asset =>
  defineAsset({
    name,
    kind: 'prop',
    budget: { triangles: [20_000, 20_000, 20_000] },
    build: (ctx) => {
      ctx.part(
        'body',
        merge([
          ...shafts.map(([lo, hi]) =>
            skinTube(
              Array.from({ length: rings }, (_, i) => ({
                at: [0, 0.1, lo + ((hi - lo) * i) / (rings - 1)] as Vec3,
                r: 0.03,
              })),
              { sides: 12, color: GREY },
            ),
          ),
          blob([0, 0.1, 0.2], [0.05, 0.05, 0.05], { rings: 9, sides: 12, color: GREY }),
        ]),
      );
    },
  });

describe('waistOf', () => {
  it('refuses a leg with no hide in part of its shaft: that was the best waist of all', () => {
    expect(() =>
      waistOf(
        leg('gap', [
          [0.03, 0.27],
          [0.38, 0.6],
        ]),
        LEG,
      ),
    ).toThrow(/no hide at z 0\.288/);
    expect(() => waistOf(leg('no_shaft', [[0.03, 0.24]]), LEG)).toThrow(/no hide/);
  });

  it('refuses one with no foot under its joint', () => {
    expect(() => waistOf(leg('no_foot', [[0.2, 0.6]]), LEG)).toThrow(/no hide at z 0\.0/);
  });

  it('sees a leg whose rings are further apart than its slices', () => {
    // (Two rings over all of the shaft: by vertices nearly every slice of it was empty.)
    const coarse = leg('coarse', [[0.03, 0.6]], 2);
    expect(waistOf(coarse, LEG)).toBeCloseTo(0.6, 1);
  });

  it('is the shaft over the joint', () => {
    expect(waistOf(leg('whole', [[0.03, 0.6]]), LEG)).toBeCloseTo(0.6, 1);
  });
});
