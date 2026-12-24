// The signals far off. Failure first: at LOD2 the arms were red behind too, where they are white (5.0 from
// LOD0 with eight of them, each arm about 60 from the rear).

import { describe, expect, it } from 'bun:test';
import { lodColour } from '@developerz.ai/ts23d/qa';
import { compiled } from '@developerz.ai/ts23d/testing';
import { signal_gantry, signal_gantry_4 } from './signal_gantry.ts';

const LODS = [0, 1, 2] as const;

describe.each([signal_gantry, signal_gantry_4].map((a) => [a.name, a] as const))(
  '%s from afar',
  (_, asset) => {
    it('keeps its colour when an engine switches LODs', () => {
      for (const { lod, apart } of lodColour(LODS.map((l) => compiled(asset, l))))
        expect({ lod, near: apart < 3 }).toEqual({ lod, near: true });
    });

    it('keeps its arms red before and white behind', () => {
      const alone = LODS.map((l) => {
        const a = compiled(asset, l);
        return { ...a, parts: a.parts.filter((p) => p.name.endsWith('_blade')) };
      });
      for (const { lod, apart } of lodColour(alone))
        expect({ lod, near: apart < 6 }).toEqual({ lod, near: true });
    });
  },
);

describe('the rust of the lattice', () => {
  /** Mean red over blue of a part, weighed by vertex: 1.2 on clean black steel, more with rust. */
  const warmth = (lod: 0 | 1 | 2, name: string): number => {
    const m = compiled(signal_gantry, lod).parts.find((p) => p.name === name)?.mesh;
    if (!m) throw new Error(`no ${name}`);
    let [r, b] = [0, 0];
    for (let i = 0; i < m.colors.length; i += 3) {
      r += m.colors[i] ?? 0;
      b += m.colors[i + 2] ?? 0;
    }
    return r / b;
  };
  it.each(['post_l', 'post_r', 'girder'])('is on the bars of the %s, near and far', (name) => {
    // Failure first (D1435): rust ran down one corner angle in short slivers, and from the track the
    // hundred-year-old bridge was freshly painted.
    for (const lod of [0, 1, 2] as const) expect(warmth(lod, name)).toBeGreaterThan(1.5);
  });
});
