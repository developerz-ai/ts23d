// The Warden far off. Failure first: his torso was one bone-coloured body at LOD2, and from behind the olive
// jacket turned white (his bare torso 45 from LOD0, the dressed trunk 7.9).

import { describe, expect, it } from 'bun:test';
import { lodColour } from '@developerz.ai/ts23d/qa';
import { compiled } from '@developerz.ai/ts23d/testing';
import { rts_soldier } from './rts_soldier.ts';

const LODS = [0, 1, 2] as const;
/** The trunk with what covers it: bare, the bone under the red breastplate would count too. */
const DRESSED =
  /^(torso|neck|chest_plates|chest_stripe|webbing|belt|pauldron_[lr]|pack|pack_flap)$/;

describe.each([rts_soldier].map((a) => [a.name, a] as const))('%s from afar', (_, asset) => {
  it('keeps its colour when an engine switches LODs', () => {
    for (const { lod, apart } of lodColour(LODS.map((l) => compiled(asset, l))))
      expect({ lod, near: apart < 3 }).toEqual({ lod, near: true });
  });

  it('keeps the jacket behind his plates', () => {
    const alone = LODS.map((l) => {
      const a = compiled(asset, l);
      return { ...a, parts: a.parts.filter((p) => DRESSED.test(p.name)) };
    });
    for (const { lod, apart } of lodColour(alone))
      expect({ lod, near: apart < 5 }).toEqual({ lod, near: true });
  });
});
