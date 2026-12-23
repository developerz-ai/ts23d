// The four claw scars the paint step cut are gone from the finished bear (as painted 1.70, 1.40,
// 1.76 and 1.69 times the coat beside them), and the ragged fold on its chest is drawn smooth.

import { afterEach, expect, it } from 'bun:test';
import { join } from 'node:path';
import { clearNeuralSources } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { provideRecipeNeural } from '../../src/cli/neural-store.ts';
import { bonesOf } from '../_lib/creature/hybrid/rest.ts';
import { bodyMaps, missed, standing, standsOff } from '../_lib/creature/hybrid/scar-fixture.ts';
import { bear_hybrid } from './bear_hybrid.ts';
import { brisket, brisketBox } from './mend.ts';
import { BEAR } from './spec.ts';
import { bearCuts } from './wear.ts';

const SLOW = 300_000;
/** The scars as painted stood off by 1.38 or more; hair and scales alone reach 1.3. */
const TRACE = 1.35;
afterEach(() => clearNeuralSources());

it('grows the chest whole: its box cuts none of it off, however deep it starts', () => {
  for (const deep of [0, 0.2]) {
    const { all, out } = missed(brisket(standing, 1, deep), brisketBox(standing, 1));
    expect(all).toBeGreaterThan(100);
    expect(out).toBe(0);
  }
});

it(
  'no painted band is left on the shoulder or the flank',
  async () => {
    clearNeuralSources();
    await provideRecipeNeural(join(import.meta.dir, 'bear_hybrid.ts'), ['bear_hybrid'], true);
    const asset = compiled(bear_hybrid, 0);
    const maps = bodyMaps(asset);
    const cuts = bearCuts(bonesOf({ fitted: asset.skeleton?.bones ?? [] }), BEAR.height);
    expect(cuts).toHaveLength(4);
    for (const [k, cut] of cuts.entries())
      expect(standsOff(maps, cut, (p) => (k < 3 ? p[1] < 0 : p[1] > 0))).toBeLessThan(TRACE);
  },
  SLOW,
);
