import { describe, expect, it } from 'bun:test';
import { cross, normalize, quatFromAxisAngle, quatRotate } from './vec.ts';

describe('quaternions', () => {
  it('a zero axis is no turn, not a quaternion of length 0.7 that glTF readers reject', () => {
    expect(quatFromAxisAngle([0, 0, 0], Math.PI / 2)).toEqual([0, 0, 0, 1]);
  });

  it('turns right-handed, and back with the inverse', () => {
    const q = quatFromAxisAngle([0, 0, 2], Math.PI / 2);
    const x = quatRotate(q, [1, 0, 0]);
    [0, 1, 0].forEach((want, k) => {
      expect(x[k]).toBeCloseTo(want, 12);
    });
    const back = quatRotate(q, x, true);
    [1, 0, 0].forEach((want, k) => {
      expect(back[k]).toBeCloseTo(want, 12);
    });
  });

  it('a zero vector normalizes to itself, never to NaN', () => {
    expect(normalize([0, 0, 0])).toEqual([0, 0, 0]);
    expect(cross([1, 0, 0], [0, 1, 0])).toEqual([0, 0, 1]);
  });
});
