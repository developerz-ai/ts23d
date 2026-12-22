import { describe, expect, it } from 'bun:test';
import { compile, defineAsset } from '../core/index.ts';
import { spaceOf } from './space.ts';

const spec = {
  params: {
    // Neither end has ten decimal digits: rounding a value must not push it over them.
    tilt: { min: 1 / 3, max: Math.PI, default: 1 },
  },
  objectives: [{ kind: 'art' }],
} as const;

describe('the search space', () => {
  it('never leaves a range whose ends round outwards: compile refuses such a value', () => {
    const space = spaceOf(spec);
    const asset = defineAsset({
      name: 'bounds',
      kind: 'prop',
      budget: { triangles: [1, 1, 1] },
      tune: spec,
      build(ctx) {
        ctx.group('pivot', { yaw: ctx.tuned('tilt') });
      },
    });
    for (const x of [-1, 0, 1, 2]) {
      const values = space.fromUnit([x]);
      expect(values['tilt']).toBeGreaterThanOrEqual(1 / 3);
      expect(values['tilt']).toBeLessThanOrEqual(Math.PI);
      expect(() => compile(asset, { tuned: values })).not.toThrow();
    }
  });
});
