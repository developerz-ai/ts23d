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

it('carries its fuel drums far off, where the plain side read as another tank', () => {
  const fittings = compiled(t34, 2).parts.find((p) => p.name === 'fittings')?.mesh;
  const above = (y: number): number[] => {
    const xs: number[] = [];
    for (let i = 0; fittings && i < fittings.positions.length; i += 3)
      if ((fittings.positions[i + 1] ?? 0) * y > 1.4 && (fittings.positions[i + 2] ?? 0) > 1.4)
        xs.push(fittings.positions[i] ?? 0);
    return xs;
  };
  for (const side of [1, -1]) {
    expect(Math.min(...above(side))).toBeCloseTo(-2.41, 1);
    expect(Math.max(...above(side))).toBeCloseTo(-0.89, 1);
  }
});
