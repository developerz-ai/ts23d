// The notice board far off. Failure first: its fade ran down one box from top to foot, and a board that is
// green to its middle near by was pale all over at LOD2 (8.5 from LOD0).

import { describe, expect, it } from 'bun:test';
import { lodColour } from '@developerz.ai/ts23d/qa';
import { compiled } from '@developerz.ai/ts23d/testing';
import { type_specimen } from './type_specimen.ts';

const LODS = [0, 1, 2] as const;

describe.each([type_specimen].map((a) => [a.name, a] as const))('%s from afar', (_, asset) => {
  it('keeps its colour when an engine switches LODs', () => {
    for (const { lod, apart } of lodColour(LODS.map((l) => compiled(asset, l))))
      expect({ lod, near: apart < 3 }).toEqual({ lod, near: true });
  });
});
