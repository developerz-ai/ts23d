// The nine scars the paint step cut are gone from the finished drake: flank, haunch, neck and the
// slashes along the wing (as painted: 3.3 to 7.4 times the hide beside them).

import { afterEach, expect, it } from 'bun:test';
import { join } from 'node:path';
import { clearNeuralSources, compile, type Vec3 } from '@developerz.ai/ts23d';
import { provideRecipeNeural } from '../../src/cli/neural-store.ts';
import { bonesOf } from '../_lib/creature/hybrid/rest.ts';
import { bodyMaps, standsOff } from '../_lib/creature/hybrid/scar-fixture.ts';
import { dragon_hybrid } from './dragon_hybrid.ts';
import { sailCentre } from './mend.ts';
import { DRAKE } from './spec.ts';
import { drakeCuts, wingAt } from './wear.ts';

const SLOW = 300_000;
/** The scars as painted stood off by 1.38 or more; hair and scales alone reach 1.3. */
const TRACE = 1.35;
afterEach(() => clearNeuralSources());

it(
  'no painted band is left on the hide or the membrane',
  async () => {
    clearNeuralSources();
    await provideRecipeNeural(join(import.meta.dir, 'dragon_hybrid.ts'), ['dragon_hybrid'], true);
    const asset = compile(dragon_hybrid, { lod: 0 });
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
