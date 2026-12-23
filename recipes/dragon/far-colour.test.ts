// The dragon far off. Failure first: at LOD2 the tail and the legs were the bare flank colour, without the
// saddle and the seams of the scales, and the spines were bone (the tail 16 from LOD0).

import { describe, expect, it } from 'bun:test';
import { lodColour } from '@developerz.ai/ts23d/qa';
import { compiled } from '@developerz.ai/ts23d/testing';
import { dragon } from './dragon.ts';

const LODS = [0, 1, 2] as const;

describe.each([dragon].map((a) => [a.name, a] as const))('%s from afar', (_, asset) => {
  it('keeps its colour when an engine switches LODs', () => {
    for (const { lod, apart } of lodColour(LODS.map((l) => compiled(asset, l))))
      expect({ lod, near: apart < 3 }).toEqual({ lod, near: true });
  }, 120_000);

  it('keeps the dark saddle of its tail', () => {
    const alone = LODS.map((l) => {
      const a = compiled(asset, l);
      return { ...a, parts: a.parts.filter((p) => p.name === 'tail') };
    });
    for (const { lod, apart } of lodColour(alone))
      expect({ lod, near: apart < 6 }).toEqual({ lod, near: true });
  }, 120_000);
});
