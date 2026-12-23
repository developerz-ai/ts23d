// The barracks far off, in all their states. Failure first: soot is laid corner by corner and a far wall has
// corners at its ends only, so the burnt hall was clean at LOD2 (4.6 from LOD0); and the yard, one ring of
// dry rim, was far paler than the trodden earth near by (12).

import { describe, expect, it } from 'bun:test';
import { MeshBuilder } from '@developerz.ai/ts23d';
import { lodColour } from '@developerz.ai/ts23d/qa';
import { compiled } from '@developerz.ai/ts23d/testing';
import { soot } from '../_lib/rts/finish.ts';
import { meanSoot } from './far-soot.ts';
import * as barracks from './rts_barracks.ts';

const LODS = [0, 1, 2] as const;
const STATES = Object.values(barracks).flatMap((a) =>
  typeof a === 'object' && 'build' in a ? [[a.name, a] as const] : [],
);

describe.each(STATES)('%s from afar', (_, asset) => {
  it('keeps its colour when an engine switches LODs', () => {
    for (const { lod, apart } of lodColour(LODS.map((l) => compiled(asset, l))))
      expect({ lod, near: apart < 3 }).toEqual({ lod, near: true });
  });
  it('keeps its trodden yard', () => {
    const alone = LODS.map((l) => {
      const a = compiled(asset, l);
      return { ...a, parts: a.parts.filter((p) => p.name === 'apron') };
    });
    for (const { lod, apart } of lodColour(alone))
      expect({ lod, near: apart < 7 }).toEqual({ lod, near: true });
  });
});

describe('soot on a wall of one quad', () => {
  const b = new MeshBuilder();
  const ids = (
    [
      [-4, 0],
      [4, 0],
      [4, 4],
      [-4, 4],
    ] as const
  ).map(([x, z]) => b.vertex({ p: [x, 0, z], n: [0, -1, 0], uv: [0, 0], color: [0.6, 0.6, 0.6] }));
  b.quad(ids[0] ?? 0, ids[1] ?? 0, ids[2] ?? 0, ids[3] ?? 0);
  const wall = b.build();
  const zones = [{ at: [0, 0, 2], radius: 2, strength: 0.9 }] as const;

  it('is lost corner by corner, and kept as the mean of the face', () => {
    expect(Math.min(...soot(wall, zones).colors)).toBeCloseTo(0.6, 5);
    const far = meanSoot(wall, (m) => soot(m, zones));
    expect(far.indices.length).toBe(wall.indices.length);
    // The disc covers two fifths of the wall. One tone for all of it: no seam between its two triangles.
    const red = far.colors.filter((_, i) => i % 3 === 0);
    expect(Math.max(...red)).toBeWithin(0.3, 0.5);
    expect(Math.max(...red) - Math.min(...red)).toBeLessThan(1e-6);
  });
});
