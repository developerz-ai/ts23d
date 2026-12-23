// The far fox beside the near one: the same colours place by place, legs with joints in them, and at every
// LOD a waist behind the ribs.

import { describe, expect, it } from 'bun:test';
import { creaturePlan, worldMeshes } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { faceCover, farJoints, profile } from '../_lib/creature/coat-fixtures.ts';
import { farIris, farMouth } from '../_lib/creature/face-fixtures.ts';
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

describe('its face from afar', () => {
  it('is furred at LOD1 (an eighth of its skin under cards before: bald)', () => {
    expect(faceCover(fox, 1)).toBeGreaterThan(0.7);
  });

  it('has a mouth and an eye with an iris at LOD2 (neither before)', () => {
    expect(farMouth(fox)).toBe(1);
    expect(farIris(fox, FOX.colours.iris)).toBeGreaterThan(20);
  });
});

describe('its back and neck', () => {
  const [hip, shoulder] = ['hind', 'fore'].map(
    (n) => bones.legs.find((l) => l.name === n)?.joints[0]?.[0] ?? 0,
  ) as [number, number];

  it('the back is a tenth shorter than its height, not as long', () => {
    expect((shoulder - hip) / bones.height).toBeLessThan(0.92);
  });

  it('the chest draws in to the elbow (a bag before the forelegs, 0.1)', () => {
    const { chest } = profile(fox, bones);
    expect(chest(0.7)).toBeGreaterThan(0.09);
    expect(chest(0.55)).toBeLessThan(0.07);
  });
});
