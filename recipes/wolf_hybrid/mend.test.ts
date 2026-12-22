// The four scars the paint step cut are gone from the finished wolf: no stroke stands off the coat
// beside it (as painted: 1.51, 1.42, 1.38 and 3.37 times its colour).

import { afterEach, expect, it } from 'bun:test';
import { join } from 'node:path';
import { clearNeuralSources, compile } from '@developerz.ai/ts23d';
import { provideRecipeNeural } from '../../src/cli/neural-store.ts';
import { bonesOf } from '../_lib/creature/hybrid/rest.ts';
import { bodyMaps, standsOff } from '../_lib/creature/hybrid/scar-fixture.ts';
import { noseOf } from './mend.ts';
import { WOLF } from './spec.ts';
import { wolfCuts } from './wear.ts';
import { wolf_hybrid } from './wolf_hybrid.ts';

const SLOW = 300_000;
/** The scars as painted stood off by 1.38 or more; hair and scales alone reach 1.3. */
const TRACE = 1.35;
afterEach(() => clearNeuralSources());

it(
  'no painted band is left on the shoulder or the muzzle',
  async () => {
    clearNeuralSources();
    await provideRecipeNeural(join(import.meta.dir, 'wolf_hybrid.ts'), ['wolf_hybrid'], true);
    const asset = compile(wolf_hybrid, { lod: 0 });
    const maps = bodyMaps(asset);
    const bone = bonesOf({ fitted: asset.skeleton?.bones ?? [] });
    const cuts = wolfCuts(bone, WOLF.height, noseOf(maps, WOLF.height));
    expect(cuts).toHaveLength(4);
    for (const cut of cuts) expect(standsOff(maps, cut, (p) => p[1] < 0)).toBeLessThan(TRACE);
  },
  SLOW,
);
