// The T-34 far off. Failure first: the belts were bare earth at LOD1 and LOD2, without the bright steel of the
// grousers (12 and 14 from LOD0).

import { describe, expect, it } from 'bun:test';
import { lodColour } from '@developerz.ai/ts23d/qa';
import { compiled } from '@developerz.ai/ts23d/testing';
import { t34, t34_1941 } from './t34.ts';

const LODS = [0, 1, 2] as const;

describe.each([t34, t34_1941].map((a) => [a.name, a] as const))('%s from afar', (_, asset) => {
  it('keeps its colour when an engine switches LODs', () => {
    for (const { lod, apart } of lodColour(LODS.map((l) => compiled(asset, l))))
      expect({ lod, near: apart < 3 }).toEqual({ lod, near: true });
  });

  it('keeps the steel in its tracks', () => {
    const alone = LODS.map((l) => {
      const a = compiled(asset, l);
      return { ...a, parts: a.parts.filter((p) => p.name.startsWith('track_')) };
    });
    for (const { lod, apart } of lodColour(alone))
      expect({ lod, near: apart < 9 }).toEqual({ lod, near: true });
  });
});
