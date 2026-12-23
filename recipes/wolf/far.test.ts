// The far wolf beside the near one: the same colours place by place, and legs with joints in them.

import { describe, expect, it } from 'bun:test';
import { creaturePlan, type Vec3 } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { faceCover, farJoints, profile } from '../_lib/creature/coat-fixtures.ts';
import { farIris, farMouth } from '../_lib/creature/face-fixtures.ts';
import { lodDrift } from '../_lib/creature/lod-drift.ts';
import { WOLF, wolf } from './wolf.ts';

const SLOW = 120_000;

describe('the wolf at the LOD switch', () => {
  it(
    'keeps its colours: LOD2 within ΔE 4.5 on the mean square (5.9 as painted blocks, a grey wolf)',
    () => {
      const far = lodDrift(wolf, 2);
      expect(far.squares).toBeGreaterThan(100);
      expect(far.mean).toBeLessThan(4.5);
      expect(lodDrift(wolf, 1).mean).toBeLessThan(2);
    },
    SLOW,
  );

  it('stands on legs with a wrist and a hock, not on pipes (1.09 and 0.99 before)', () => {
    for (const k of farJoints(wolf, creaturePlan(WOLF).bones.legs)) expect(k).toBeGreaterThan(1.2);
  });
});

describe('its stance', () => {
  it('has the hock a hand behind the hip (3 cm: four posts), the paw under it', () => {
    const hind = creaturePlan(WOLF).bones.legs.find((l) => l.name === 'hind');
    const [hip, , hock] = (hind?.joints ?? []) as Vec3[];
    const back = (hip?.[0] ?? 0) - (hock?.[0] ?? 0);
    expect(back).toBeGreaterThan(0.05);
    expect(back).toBeLessThan(0.12);
    expect(compiled(wolf, 2).parts.length).toBeGreaterThan(1);
  });
});

describe('its face from afar', () => {
  it('is furred at LOD1 (a fifth of its skin under cards before: bald)', () => {
    expect(faceCover(wolf, 1)).toBeGreaterThan(0.8);
  });

  it('has a mouth and an eye with an iris at LOD2 (neither before)', () => {
    expect(farMouth(wolf)).toBe(1);
    expect(farIris(wolf, WOLF.colours.iris)).toBeGreaterThan(20);
  });
});

describe('its trunk from the side', () => {
  const { chest, belly } = profile(wolf, creaturePlan(WOLF).bones);

  it('leaves the legs half the height: the belly 3 to 4 cm higher than it hung (0.50, 0.46)', () => {
    expect(belly(0.5)).toBeGreaterThan(0.52);
    expect(belly(0.65)).toBeGreaterThan(0.48);
  });

  it('draws in from the point of the shoulder to the elbow (a bag before the forelegs, 0.09)', () => {
    expect(chest(0.7)).toBeGreaterThan(0.11);
    expect(chest(0.55)).toBeLessThan(0.07);
  });
});
