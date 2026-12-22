// The container is one paint, near and far. Failure first: near, chips squeezed over 2.4 m posts
// ran down them as black lines; far, bays whose washed colour matched no strip rule fell onto the
// plain strip beside bays that did, a patchwork of grey and teal.
import { describe, expect, it } from 'bun:test';
import { compile, type Lod, stripRect } from '@developerz.ai/ts23d';
import { luminance } from '../_lib/finish/wear.ts';
import { HULL_ENAMEL_FAR } from '../_lib/hull/enamel.ts';
import { stretchedShare } from '../_lib/hull/stretch.ts';
import { cargo_container_scifi } from './cargo_container_scifi.ts';

const part = (lod: Lod, name: string) => {
  const m = compile(cargo_container_scifi, { lod }).parts.find((p) => p.name === name)?.mesh;
  if (!m) throw new Error(`no part ${name} at LOD${lod}`);
  return m;
};

describe('cargo_container_scifi paint', () => {
  for (const lod of [0, 1, 2] as const)
    it(`LOD${lod}: frame and shell carry the enamel unstretched`, () => {
      for (const name of ['frame', 'body'])
        expect(stretchedShare(part(lod, name), [HULL_ENAMEL_FAR], 1.75), name).toBeLessThan(0.001);
    });

  it('LOD2: every bay of a side is the same paint on the same strip', () => {
    const m = part(2, 'body');
    const r = stripRect(HULL_ENAMEL_FAR);
    const tones: number[] = [];
    for (let i = 0; i < m.positions.length / 3; i++) {
      const [z, ny] = [m.positions[i * 3 + 2] ?? 0, m.normals[i * 3 + 1] ?? 0];
      // The tall shell faces: feet at 0.5 m, heads under the top rail.
      if (Math.abs(ny) < 0.9 || (Math.abs(z - 0.5) > 1e-3 && z < 2.3)) continue;
      const v = m.uvs[i * 2 + 1] ?? 0;
      expect(v >= r.v0 && v <= r.v1).toBe(true);
      tones.push(
        luminance([m.colors[i * 3] ?? 0, m.colors[i * 3 + 1] ?? 0, m.colors[i * 3 + 2] ?? 0]),
      );
    }
    expect(tones.length).toBeGreaterThan(8);
    expect(Math.max(...tones) / Math.min(...tones)).toBeLessThan(2);
  });
});
