// The four scars the paint step cut are gone from the finished wolf: no stroke stands off the coat
// beside it (as painted: 1.51, 1.42, 1.38 and 3.37 times its colour).

import { afterEach, expect, it } from 'bun:test';
import { join } from 'node:path';
import { clearNeuralSources, encodePng, type Vec3 } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { provideRecipeNeural } from '../../src/cli/neural-store.ts';
import { each, Maps } from '../_lib/creature/hybrid/paint.ts';
import { bonesOf } from '../_lib/creature/hybrid/rest.ts';
import { bodyMaps, missed, standing, standsOff } from '../_lib/creature/hybrid/scar-fixture.ts';
import { EVERYWHERE } from '../_lib/creature/hybrid/surface.ts';
import { coat, noseOf, unscar } from './mend.ts';
import { WOLF } from './spec.ts';
import { wolfCuts } from './wear.ts';
import { wolf_hybrid } from './wolf_hybrid.ts';

const SLOW = 300_000;
/** The scars as painted stood off by 1.38 or more; hair and scales alone reach 1.3. */
const TRACE = 1.35;
afterEach(() => clearNeuralSources());

it('grows each patch of coat whole: its box cuts none of it off', () => {
  for (const { where, within } of coat(standing, 1)) {
    const { all, out } = missed(where, within ?? EVERYWHERE);
    expect(all).toBeGreaterThan(100);
    expect(out).toBe(0);
  }
});

it('mends the muzzle where the scar was painted, not the strip up to the midline it began beside', () => {
  // A 20 cm sheet at the nose of a wolf 1 m tall, seen from above; its left half is +Y.
  const SIZE = 256;
  const map = (rgb: readonly number[]): Uint8Array =>
    encodePng(
      SIZE,
      SIZE,
      Uint8Array.from({ length: SIZE * SIZE * 4 }, (_, i) =>
        i % 4 === 3 ? 255 : (rgb[i % 4] ?? 0),
      ),
    );
  const maps = new Maps({
    lods: [
      {
        positions: new Float32Array([0.3, 0.1, 0, 0.5, 0.1, 0, 0.5, -0.1, 0, 0.3, -0.1, 0]),
        normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]),
        uvs: new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]),
        colors: new Float32Array(12).fill(1),
        indices: new Uint32Array([0, 2, 1, 0, 3, 2]),
      },
    ],
    textures: {
      name: 'sheet',
      albedo: map([120, 100, 80]),
      normal: map([128, 128, 255]),
      orm: map([255, 200, 0]),
    },
  });
  const far: Vec3 = [-5, 0, 0];
  unscar(maps, () => ({ head: far, tail: far }), 1);
  let [strip, side] = [0, 0];
  each(maps.skin, (o, p) => {
    if (maps.albedo.data[o * 4] === 120) return;
    if (p[1] > -0.006) strip++;
    else side++;
  });
  expect(side).toBeGreaterThan(100);
  expect(strip).toBe(0);
});

it(
  'no painted band is left on the shoulder or the muzzle',
  async () => {
    clearNeuralSources();
    await provideRecipeNeural(join(import.meta.dir, 'wolf_hybrid.ts'), ['wolf_hybrid'], true);
    const asset = compiled(wolf_hybrid, 0);
    const maps = bodyMaps(asset);
    const bone = bonesOf({ fitted: asset.skeleton?.bones ?? [] });
    const cuts = wolfCuts(bone, WOLF.height, noseOf(maps, WOLF.height));
    expect(cuts).toHaveLength(4);
    for (const cut of cuts) expect(standsOff(maps, cut, (p) => p[1] < 0)).toBeLessThan(TRACE);
  },
  SLOW,
);
