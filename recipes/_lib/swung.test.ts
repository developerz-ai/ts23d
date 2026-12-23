// The pose must be the clip's, carried down to what rides on a part. Failure first: at the loop's
// start nothing has moved, and an asset looked at there tells nothing about its open lid.

import { describe, expect, it } from 'bun:test';
import {
  type Bounds,
  boundsOf,
  box,
  type CompiledAsset,
  compile,
  defineAsset,
  worldMeshes,
} from '@developerz.ai/ts23d';
import { swung } from './swung.ts';

const cube = (at: readonly [number, number, number]) =>
  box({ size: [0.2, 0.2, 0.2], at, color: [1, 1, 1] });
/** A lid that swings up 90° about its rear edge, with a knob riding on its far end. */
const chest = compile(
  defineAsset({
    name: 'chest',
    kind: 'prop',
    budget: { triangles: [36, 36, 36] },
    build: (ctx) => {
      ctx.part('base', cube([0, 0, 0]));
      ctx.part('lid', box({ size: [1, 0.2, 0.1], at: [0.5, 0, 0], color: [1, 1, 1] }), {
        at: [0, 0, 1],
        motion: { kind: 'sway', axis: [0, -1, 0], degrees: 90, hz: 0.25, oneWay: true },
      });
      ctx.part('knob', cube([0, 0, 0]), { parent: 'lid', at: [1, 0, 0] });
    },
  }),
  { lod: 0 },
);
const where = (asset: CompiledAsset, part: string): Bounds => {
  const mesh = worldMeshes(asset.parts).get(part);
  if (!mesh) throw new Error(`no ${part}`);
  return boundsOf(mesh);
};

describe('swung', () => {
  it('leaves everything where it rests at the start of the loop', () => {
    for (const part of ['base', 'lid', 'knob'])
      where(swung(chest, 0), part).max.forEach((v, k) => {
        expect(v).toBeCloseTo(where(chest, part).max[k] ?? 0, 5);
      });
  });

  it('half way, stands the lid on its hinge and the knob on top of it', () => {
    const open = swung(chest);
    expect(where(open, 'lid').max[2]).toBeCloseTo(2, 5);
    expect(where(open, 'knob').min[2]).toBeCloseTo(1.9, 5);
    expect(where(open, 'base').max[2]).toBeCloseTo(where(chest, 'base').max[2], 5);
  });
});
