// wild-legs.ts: a coat's long hair must not end on the legs at a ruled height (a trouser hem at elbow
// and hock was what the animals' legs were marked down for), and the feather hangs behind the leg only.

import { describe, expect, it } from 'bun:test';
import type { Vec3 } from '@developerz.ai/ts23d';
import { legHair } from './wild-legs.ts';

const FORE: Vec3[] = [
  [0.4, 0.08, 0.55],
  [0.36, 0.08, 0.4],
  [0.37, 0.08, 0.1],
  [0.38, 0.08, 0.04],
];
const { rise, feather } = legHair([FORE], { height: 0.8, radius: 0.045, edge: [0.25, 0.6] });
/** Heights at which the hair is half risen, all round a leg and along a flank. */
const edge = Array.from({ length: 40 }, (_, i): number => {
  let z = 0;
  while (z < 0.8 && rise([0.2 + i * 0.012, 0.08, z]) < 0.5) z += 0.002;
  return z;
});

describe('legHair', () => {
  it('ends the long hair on no one height', () => {
    expect(Math.max(...edge) - Math.min(...edge)).toBeGreaterThan(0.06);
  });

  it('fades over more than a hand’s width, from close hair at the wrist to all of it on the trunk', () => {
    for (let i = 0; i < 20; i++) {
      const x = 0.2 + i * 0.02;
      expect(rise([x, 0.08, 0.05])).toBe(0);
      expect(rise([x, 0.08, 0.65])).toBe(1);
    }
  });

  it('feathers the back of the forearm, both sides, and neither its front nor the trunk', () => {
    const behind: Vec3 = [0.32, 0.08, 0.3];
    expect(feather(behind)).toBeGreaterThan(0.8);
    expect(feather([behind[0], -behind[1], behind[2]])).toBe(feather(behind));
    expect(feather([0.41, 0.08, 0.3])).toBe(0);
    expect(feather([0, 0.1, 0.6])).toBe(0);
    // Gone at the wrist.
    expect(feather([0.32, 0.08, 0.1])).toBeLessThan(0.05);
  });
});
