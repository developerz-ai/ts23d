// The Brinehound far off. Failure first: the plates of LOD2 have corners at the fender line only, and the mud,
// the rain runs and the soot between them were gone (whole 4.9 from LOD0, the hull 16).

import { describe, expect, it } from 'bun:test';
import { lodColour } from '@developerz.ai/ts23d/qa';
import { compiled } from '@developerz.ai/ts23d/testing';
import { rts_tank } from './rts_tank.ts';

const LODS = [0, 1, 2] as const;

describe.each([rts_tank].map((a) => [a.name, a] as const))('%s from afar', (_, asset) => {
  it('keeps its colour when an engine switches LODs', () => {
    for (const { lod, apart } of lodColour(LODS.map((l) => compiled(asset, l))))
      expect({ lod, near: apart < 3 }).toEqual({ lod, near: true });
  });

  it('keeps the dirt and the soot of its hull', () => {
    const alone = LODS.map((l) => {
      const a = compiled(asset, l);
      return { ...a, parts: a.parts.filter((p) => p.name === 'hull') };
    });
    for (const { lod, apart } of lodColour(alone))
      expect({ lod, near: apart < 5 }).toEqual({ lod, near: true });
  });
});
