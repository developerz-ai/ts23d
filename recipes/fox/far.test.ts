// The far fox beside the near one: the same colours place by place, legs with joints in them, and at every
// LOD a waist behind the ribs.

import { describe, expect, it } from 'bun:test';
import { creaturePlan, worldMeshes } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { farJoints } from '../_lib/creature/coat-fixtures.ts';
import { lodDrift } from '../_lib/creature/lod-drift.ts';
import { fox } from './fox.ts';
import { FOX } from './spec.ts';

const SLOW = 120_000;
const { bones } = creaturePlan(FOX);

describe('the fox at the LOD switch', () => {
  it(
    'keeps its colours, place by place, at LOD1 and LOD2',
    () => {
      const far = lodDrift(fox, 2);
      expect(far.squares).toBeGreaterThan(50);
      expect(far.mean).toBeLessThan(2.9);
      expect(lodDrift(fox, 1).mean).toBeLessThan(1.2);
    },
    SLOW,
  );

  it('stands on legs with a wrist and a hock, not on pipes (1.12 and 0.99 before)', () => {
    for (const k of farJoints(fox, bones.legs)) expect(k).toBeGreaterThan(1.2);
  });
});

describe('the fox’s trunk', () => {
  /** Depth of the coated trunk at x, its middle alone, ÷ the shoulder height. */
  const parts = worldMeshes(compiled(fox, 1).parts);
  const depth = (x: number): number => {
    let [lo, hi] = [Infinity, 0];
    for (const [name, m] of parts) {
      if (name !== 'body' && name !== 'fur') continue;
      for (let i = 0; i < m.positions.length; i += 3) {
        const [px, py, pz] = [0, 1, 2].map((k) => m.positions[i + k] ?? 0) as [
          number,
          number,
          number,
        ];
        if (Math.abs(px - x) > 0.02 * bones.height || Math.abs(py) > 0.05 * bones.height) continue;
        [lo, hi] = [Math.min(lo, pz), Math.max(hi, pz)];
      }
    }
    return (hi - lo) / bones.height;
  };
  const [hip, shoulder] = ['hind', 'fore'].map(
    (n) => bones.legs.find((l) => l.name === n)?.joints[0]?.[0] ?? 0,
  ) as [number, number];
  const at = (t: number): number => depth(hip + (shoulder - hip) * t);

  it('is a chest and a waist, not one long tube (0.81 before)', () => {
    const chest = at(0.65);
    expect(chest).toBeGreaterThan(0.5);
    expect(chest).toBeLessThan(0.68);
    expect(Math.min(at(0.2), at(0.3), at(0.4)) / chest).toBeLessThan(0.76);
  });
});
