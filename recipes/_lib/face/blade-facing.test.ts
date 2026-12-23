import { expect, it } from 'bun:test';
import type { Mesh } from '@developerz.ai/ts23d';
import { against } from './blade-facing.ts';

/** Two triangles on z = 0, their corners looking up; the second is wound the other way. */
const pair: Mesh = {
  positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]),
  normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]),
  uvs: new Float32Array(8),
  colors: new Float32Array(12),
  indices: new Uint32Array([0, 1, 2, 1, 2, 3]),
};

it('is the share of the area turned over, and all of it where there is no hair to see', () => {
  expect(against(pair)).toBe(0.5);
  expect(against({ ...pair, indices: pair.indices.slice(0, 3) })).toBe(0);
  // (Vertices without a triangle are invisible: "nothing wrong" with them passed for good hair.)
  expect(against({ ...pair, indices: new Uint32Array() })).toBe(1);
  expect(against({ ...pair, indices: new Uint32Array([0, 1, 1]) })).toBe(1);
});
