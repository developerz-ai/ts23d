// The check must see a face turned over, and must not see one where there is none: a closed body, or
// a sheet built with both its sides.

import { describe, expect, it } from 'bun:test';
import {
  box,
  type CompiledAsset,
  compile,
  defineAsset,
  type Mesh,
  merge,
} from '@developerz.ai/ts23d';
import { backsSeen } from './backs.ts';

const built = (mesh: Mesh): CompiledAsset =>
  compile(
    defineAsset({
      name: 'crate',
      kind: 'prop',
      budget: { triangles: [100, 100, 100] },
      build: (ctx) => ctx.part('crate', mesh),
    }),
    { lod: 0 },
  );
const turned = (m: Mesh): Mesh => ({ ...m, indices: m.indices.toReversed() });
const crate = box({ size: [1, 1, 1], color: [1, 1, 1] });
const lid = box({
  size: [1, 1, 1],
  color: [1, 1, 1],
  omit: ['front', 'back', 'left', 'right', 'bottom'],
});

describe('backsSeen', () => {
  it('sees nothing on a closed body or a two-sided sheet', () => {
    expect(backsSeen(built(crate), 0.01).size).toBe(0);
    expect(backsSeen(built(merge([lid, turned(lid)])), 0.01).size).toBe(0);
  });

  it('sees a body turned inside out, and a missing side through which one looks into it', () => {
    expect(backsSeen(built(turned(crate)), 0.01).get('crate')).toBeGreaterThan(1);
    const open = box({ size: [1, 1, 1], color: [1, 1, 1], omit: ['front'] });
    expect(backsSeen(built(open), 0.01).get('crate')).toBeGreaterThan(0.5);
  });
});
