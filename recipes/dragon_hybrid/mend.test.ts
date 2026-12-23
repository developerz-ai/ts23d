// The nine scars the paint step cut are gone from the finished drake: flank, haunch, neck and the
// slashes along the wing (as painted: 3.3 to 7.4 times the hide beside them).

import { afterEach, expect, it } from 'bun:test';
import { join } from 'node:path';
import { clearNeuralSources, type Vec3 } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { provideRecipeNeural } from '../../src/cli/neural-store.ts';
import { type Stroke, strokeAt } from '../_lib/creature/hybrid/noise.ts';
import { bonesOf } from '../_lib/creature/hybrid/rest.ts';
import { bodyMaps, standsOff } from '../_lib/creature/hybrid/scar-fixture.ts';
import { dragon_hybrid } from './dragon_hybrid.ts';
import { healMask, sailCentre } from './mend.ts';
import { DRAKE } from './spec.ts';
import { drakeCuts, wingAt } from './wear.ts';

const SLOW = 300_000;
/** The scars as painted stood off by 1.38 or more; hair and scales alone reach 1.3. */
const TRACE = 1.35;
afterEach(() => clearNeuralSources());

it('heals a place by how strongly it was painted: hardly at a hundredth, wholly from a fifth on', () => {
  const at: Vec3 = [0, 0, 0];
  const skin = { at, normal: at, half: 0.02, reach: 0.1, wobble: 0, seed: 1 };
  const cut = { skin, lip: { ...skin, half: 0.046, reach: 0.105 } };
  const by = (share: number) => healMask([cut], { where: () => share, wider: 1.2 })(at);
  expect([by(1), by(0.2), by(0)]).toEqual([1, 1, 0]);
  expect(by(0.01)).toBeGreaterThan(0);
  expect(by(0.01)).toBeLessThan(0.01);
});

it('heals the lip to its ends: it runs on past the hairless skin, and it is what was darkened', () => {
  const skin: Stroke = {
    at: [0, 0, 0],
    normal: [1, 0, 0],
    half: 0.02,
    reach: 0.3,
    wobble: 0.01,
    seed: 3,
  };
  const lip = { ...skin, half: 2.3 * skin.half, reach: 1.05 * skin.reach };
  const mask = healMask([{ skin, lip }], { where: () => 1, wider: 2.3 });
  let past = 0;
  for (let i = -60; i <= 60; i++)
    for (let j = 0; j <= 400; j++) {
      const p: Vec3 = [i * 0.001, 0, j * 0.0008];
      if (strokeAt(lip, p) < 0.2) continue;
      if (p[2] > skin.reach) past++;
      expect(mask(p)).toBe(1);
    }
  expect(past).toBeGreaterThan(20);
});

it(
  'no painted band is left on the hide or the membrane',
  async () => {
    clearNeuralSources();
    await provideRecipeNeural(join(import.meta.dir, 'dragon_hybrid.ts'), ['dragon_hybrid'], true);
    const asset = compiled(dragon_hybrid, 0);
    const maps = bodyMaps(asset);
    const bone = bonesOf({ fitted: asset.skeleton?.bones ?? [] });
    const wing = wingAt(bone, DRAKE.height);
    const cuts = drakeCuts(bone, DRAKE.height, sailCentre(maps, wing));
    expect([cuts.hide.length, cuts.wing.length]).toEqual([6, 3]);
    const right = (on: (p: Vec3) => boolean) => (p: Vec3) => p[1] < 0 && on(p);
    for (const cut of cuts.hide)
      expect(
        standsOff(
          maps,
          cut,
          right((p) => wing(p) < 0.1),
        ),
      ).toBeLessThan(TRACE);
    for (const cut of cuts.wing)
      expect(
        standsOff(
          maps,
          cut,
          right((p) => wing(p) > 0.9),
        ),
      ).toBeLessThan(TRACE);
  },
  SLOW,
);
