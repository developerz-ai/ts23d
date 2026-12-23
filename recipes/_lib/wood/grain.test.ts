// The measures themselves: what they must not let pass. Failure first: a stave whose grain does not move
// at all scored as upright, and a board smeared from one texel as no blur at all.

import { describe, expect, it } from 'bun:test';
import type { Mesh } from '@developerz.ai/ts23d';
import { texelAcross, uprightShare } from './grain.ts';

/** One face of a stave, 10 cm wide and 1 m tall, with these UVs at its four corners. */
const face = (uvs: readonly number[]): Mesh => ({
  positions: new Float32Array([0, 0, 0, 0.1, 0, 0, 0.1, 0, 1, 0, 0, 1]),
  normals: new Float32Array([0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0]),
  colors: new Float32Array(12),
  uvs: new Float32Array(uvs),
  indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
});
const upright = face([0, 0.1, 0, 0.12, 0.3, 0.12, 0.3, 0.1]);

describe('uprightShare', () => {
  it('is all of a face whose grain climbs', () => expect(uprightShare(upright)).toBe(1));
  it('is none of one whose grain runs round, or does not run', () => {
    expect(uprightShare(face([0, 0.1, 0.3, 0.1, 0.3, 0.12, 0, 0.12]))).toBe(0);
    expect(uprightShare(face([0.3, 0.1, 0.3, 0.12, 0.3, 0.12, 0.3, 0.1]))).toBe(0);
  });
});

describe('texelAcross', () => {
  const all = (): boolean => true;
  it('is the wood one texel covers across the strip', () =>
    expect(texelAcross(upright, 2048, all)).toBeCloseTo(0.1 / (0.02 * 2048), 5));
  it('is endless where there is no such face: nothing looked at is nothing proved', () =>
    expect(texelAcross(upright, 2048, () => false)).toBe(Infinity));
  it('is endless where the strip is collapsed to a line', () =>
    expect(texelAcross(face([0, 0.1, 0.3, 0.1, 0.3, 0.1, 0, 0.1]), 2048, all)).toBe(Infinity));
});
