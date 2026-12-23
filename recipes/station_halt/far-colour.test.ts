// The station far off. Failure first: at LOD2 the roof was a bare blue-grey slab, without lichen or the cream
// boards round it (whole 5.1 from LOD0, the roof 15).

import { describe, expect, it } from 'bun:test';
import { lodColour } from '@developerz.ai/ts23d/qa';
import { compiled } from '@developerz.ai/ts23d/testing';
import { station_halt } from './station_halt.ts';

const LODS = [0, 1, 2] as const;

describe.each([station_halt].map((a) => [a.name, a] as const))('%s from afar', (_, asset) => {
  it('keeps its colour when an engine switches LODs', () => {
    for (const { lod, apart } of lodColour(LODS.map((l) => compiled(asset, l))))
      expect({ lod, near: apart < 3 }).toEqual({ lod, near: true });
  });

  it('keeps the slates and the cream boards of its roof', () => {
    const alone = LODS.map((l) => {
      const a = compiled(asset, l);
      return { ...a, parts: a.parts.filter((p) => /^roof(_slates)?$/.test(p.name)) };
    });
    for (const { lod, apart } of lodColour(alone))
      expect({ lod, near: apart < 5 }).toEqual({ lod, near: true });
  });
});
