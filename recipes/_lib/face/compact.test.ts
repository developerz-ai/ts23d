import { expect, test } from 'bun:test';
import type { Mesh } from '@developerz.ai/ts23d';
import { compact } from './compact.ts';

test('fails on a skin or a morph left in the old order: every attribute follows its vertex', () => {
  // Two triangles apart; the second is kept, so vertices 0 to 2 go.
  const v = [0, 1, 2, 3, 4, 5];
  const each = (width: number): number[] => v.flatMap((i) => Array(width).fill(i));
  const m: Mesh = {
    positions: Float32Array.from(each(3)),
    normals: Float32Array.from(each(3)),
    uvs: Float32Array.from(each(2)),
    colors: Float32Array.from(each(3)),
    joints: Uint16Array.from(each(4)),
    weights: Float32Array.from(each(4)),
    morphs: [{ name: 'blink', positions: Float32Array.from(each(3)) }],
    indices: Uint32Array.from(v),
  };
  const cut = compact(m, [3, 4, 5]);
  const kept = (width: number): number[] => [3, 4, 5].flatMap((i) => Array(width).fill(i));
  expect([...cut.indices]).toEqual([0, 1, 2]);
  expect([...cut.positions]).toEqual(kept(3));
  expect([...cut.uvs]).toEqual(kept(2));
  expect([...(cut.joints ?? [])]).toEqual(kept(4));
  expect([...(cut.weights ?? [])]).toEqual(kept(4));
  expect(cut.morphs?.map((d) => [d.name, ...d.positions])).toEqual([['blink', ...kept(3)]]);
});
