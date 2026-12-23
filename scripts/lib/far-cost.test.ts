import { expect, it } from 'bun:test';
import { farCost } from './far-cost.ts';

const note = (ms: readonly number[]): string[] =>
  farCost('recipes/lamp/lamp.ts', 'lamp', ms).map((v) => v.message);

it('names a far LOD that takes far longer than LOD0', () => {
  // The street lamp: its far rust was fitted to 700,000 points held as objects.
  expect(note([18, 8, 8719])).toEqual(['lamp: LOD2 takes 8.7 s to compile, LOD0 18 ms']);
});

it('says nothing of a heavy asset whose LODs all take long, or of a quick one on a busy machine', () => {
  expect(note([2873, 2090, 5193])).toEqual([]);
  expect(note([20, 4, 400])).toEqual([]);
  expect(note([])).toEqual([]);
});
