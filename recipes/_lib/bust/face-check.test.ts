import { beforeAll, describe, expect, it } from 'bun:test';
import type { Field } from '@developerz.ai/ts23d';
import { GOBLIN_BUST } from '../../goblin_head/build.ts';
import * as GOBLIN from '../../goblin_head/spec.ts';
import { skullLandmarks, skullOf } from '../face/skull.ts';
import type { FaceSpec } from '../face/spec.ts';
import { BUILD } from './bust-checks.ts';
import { earBlade, faceStructure, skinOf } from './face-bands.ts';
import { measureLips, thicknessAt } from './face-check.ts';
import { neckSeam } from './torso.ts';

describe('face structure on the built skin (D570–D572)', () => {
  faceStructure('goblin', GOBLIN_BUST, 0.05, 0.0085);
  it('gauges nothing where there is no skin', () => {
    expect(thicknessAt(() => 1, [0, 0, 0], [0, 1, 0])).toBe(0);
  });
});

describe('pointed ears (D573, D574)', () => {
  const k0 = GOBLIN.SK;
  earBlade('goblin', GOBLIN_BUST, GOBLIN.GRAFT);
  it('goblin: the old tip stood straight out of the ear’s top (edge-on from the side)', () => {
    const race: FaceSpec = {
      ...GOBLIN.CHARACTER.race,
      ears: { length: 2.6, tip: [0.04, 0.5, 0.1], out: 60 },
    };
    const k = skullLandmarks(skullOf({ ...GOBLIN.CHARACTER, race }, GOBLIN.SPEC));
    expect((k.earTop[0] - k.earTip[0]) / GOBLIN.H).toBeLessThan(0.1);
  });
  it('goblin: the tip sweeps back at least a tenth of the head behind the ear’s top', () => {
    const k = GOBLIN.SK;
    expect((k.earTop[0] - k.earTip[0]) / GOBLIN.H).toBeGreaterThanOrEqual(0.1);
  });
  it('goblin: the head/bust split bent up over the shoulders gave the ear tips to `bust` (D577)', () => {
    const seam = neckSeam(GOBLIN.LT).field;
    const tip: [number, number, number] = [k0.earTip[0], Math.abs(k0.earTip[1]), k0.earTip[2]];
    // The old split: the seam less twice the distance out past 5.5 cm, at any height.
    expect(seam(tip) - 2 * Math.max(0, tip[1] - 0.055)).toBeLessThan(0);
    expect(GOBLIN_BUST.split?.(tip)).toBeGreaterThan(0);
    // The shoulders' cloth still goes to `bust`.
    expect(GOBLIN_BUST.split?.([0, 0.1, GOBLIN.LT.mz - 0.02])).toBeLessThan(0);
  });
});

describe('mouth (D576)', () => {
  const k = GOBLIN.SK;
  const lips = (f: Field): number =>
    measureLips(f, k.stomion, Math.abs(k.cheilion[1]) * 0.4, 0.016 * GOBLIN.H);
  let slot = Number.NaN;
  let rolled = Number.NaN;
  beforeAll(() => {
    slot = lips(skinOf(GOBLIN_BUST, true));
    rolled = lips(skinOf(GOBLIN_BUST));
  }, BUILD);
  it('goblin: the base mouth is a slot (lips under 3 mm over the slit)', () => {
    expect(slot).toBeLessThan(0.003);
  });
  it('goblin: the lips roll at least 3 mm out over the mouth’s gap', () => {
    expect(rolled).toBeGreaterThanOrEqual(0.003);
  });
});
