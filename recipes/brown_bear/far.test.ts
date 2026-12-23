// The far bear beside the near one: the same colours place by place, and legs that narrow above the wrist
// and the heel and stay over the ground.

import { describe, expect, it } from 'bun:test';
import { worldMeshes } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { lodDrift } from '../_lib/creature/lod-drift.ts';
import { brown_bear } from './brown_bear.ts';

const SLOW = 120_000;

describe('the bear at the LOD switch', () => {
  it(
    'keeps its colours, light and dark, place by place, at LOD1 and LOD2',
    () => {
      const far = lodDrift(brown_bear, 2);
      expect(far.squares).toBeGreaterThan(120);
      expect(far.mean).toBeLessThan(2.15);
      expect(lodDrift(brown_bear, 1).mean).toBeLessThan(1.05);
    },
    SLOW,
  );

  it('has its feet on the ground, not 3 cm of a leg under it', () => {
    const body = new Map(worldMeshes(compiled(brown_bear, 2).parts)).get('body');
    let low = 1;
    for (let i = 2; body && i < body.positions.length; i += 3)
      low = Math.min(low, body.positions[i] ?? 1);
    expect(low).toBeGreaterThan(-0.002);
  });
});
