// The cut takes the bag of chest before the forelegs and leaves the point of the shoulder and the neck.

import { describe, expect, it } from 'bun:test';
import { type Bones, creaturePlan, type Vec3 } from '@developerz.ai/ts23d';
import { brisket } from './brisket.ts';
import { WOLF } from './wolf-spec.ts';

const { bones } = creaturePlan(WOLF);
const H = bones.height;
const O = { point: 0.17, elbow: 0.075, heights: [0.68, 0.46] } as const;
const shoulder = bones.legs.find((l) => l.name === 'fore')?.joints[0]?.[0] ?? 0;

/** Whether the cut takes the place `x` before the shoulder joint at height `z`, both ÷ the withers. */
const taken = (b: Bones, x: number, z: number): boolean => {
  const [edit] = brisket(b, O);
  if (!edit || !('field' in edit)) throw new Error('the brisket is one cut by a field');
  const p: Vec3 = [shoulder + x * H, 0, z * H];
  return edit.field(p) < 0;
};

describe('the brisket', () => {
  it('has nothing to cut on an animal without forelegs', () => {
    expect(brisket({ ...bones, legs: bones.legs.filter((l) => l.name !== 'fore') }, O)).toEqual([]);
  });

  it('is taken a tenth of the height before the elbow, not at the point of the shoulder', () => {
    expect(taken(bones, 0.12, 0.47)).toBe(true);
    expect(taken(bones, 0.12, 0.66)).toBe(false);
    expect(taken(bones, 0.05, 0.47)).toBe(false);
  });

  it('leaves the neck over it alone, however far forward', () => {
    expect(taken(bones, 0.4, 0.66)).toBe(true);
    expect(taken(bones, 0.4, 0.75)).toBe(false);
  });
});
