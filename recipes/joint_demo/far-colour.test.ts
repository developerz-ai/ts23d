// The bench far off. Failure first: LOD2 had none of the pale plates on the slope of its base, and the front
// went brown (5.5 from LOD0).

import { describe, expect, it } from 'bun:test';
import { lodColour } from '@developerz.ai/ts23d/qa';
import { compiled } from '@developerz.ai/ts23d/testing';
import { joint_demo } from './joint_demo.ts';

const LODS = [0, 1, 2] as const;

describe.each([joint_demo].map((a) => [a.name, a] as const))('%s from afar', (_, asset) => {
  it('keeps its colour when an engine switches LODs', () => {
    for (const { lod, apart } of lodColour(LODS.map((l) => compiled(asset, l))))
      expect({ lod, near: apart < 3 }).toEqual({ lod, near: true });
  });
});
