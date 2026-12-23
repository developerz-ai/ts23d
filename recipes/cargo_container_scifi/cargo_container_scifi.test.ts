// The container is one paint, near and far. Failure first: near, chips squeezed over 2.4 m posts
// ran down them as black lines; far, bays whose washed colour matched no strip rule fell onto the
// plain strip beside bays that did, a patchwork of grey and teal.
import { describe, expect, it } from 'bun:test';
import { type Lod, stripRect } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { luminance } from '../_lib/finish/wear.ts';
import { cornersOf, cross } from '../_lib/hull/bands.ts';
import { HULL_ENAMEL_FAR } from '../_lib/hull/enamel.ts';
import { coveredShare, stretchedShare } from '../_lib/hull/stretch.ts';
import { cargo_container_scifi, hexHead } from './cargo_container_scifi.ts';

const part = (lod: Lod, name: string) => {
  const m = compiled(cargo_container_scifi, lod).parts.find((p) => p.name === name)?.mesh;
  if (!m) throw new Error(`no part ${name} at LOD${lod}`);
  return m;
};

/** Least share of each part's area on the enamel, near to far. The rest is bare on purpose: hinges, louvre
 *  slots, seals and stencils, and far the dark floor and pocket. One armour panel is 0.9 % of the body. */
const PAINTED = {
  frame: [0.98, 0.98, 0.73],
  body: [0.852, 0.864, 0.982],
  door_l: [0.876, 0.908, 0.946],
  door_r: [0.874, 0.908, 0.946],
} as const;

describe('cargo_container_scifi paint', () => {
  for (const lod of [0, 1, 2] as const)
    it(`LOD${lod}: no painted panel fell off the enamel`, () => {
      for (const [name, least] of Object.entries(PAINTED))
        expect(coveredShare(part(lod, name), [HULL_ENAMEL_FAR]), name).toBeGreaterThan(least[lod]);
    }, 120_000);

  for (const lod of [0, 1, 2] as const)
    it(`LOD${lod}: frame and shell carry the enamel unstretched`, () => {
      for (const name of ['frame', 'body'])
        expect(stretchedShare(part(lod, name), [HULL_ENAMEL_FAR], 1.75), name).toBeLessThan(0.001);
    });

  it('LOD2: every bay of a side is the same paint on the same strip', () => {
    const m = part(2, 'body');
    const r = stripRect(HULL_ENAMEL_FAR);
    const tones: number[] = [];
    let louvres = 0;
    for (let i = 0; i < m.positions.length / 3; i++) {
      const [z, ny] = [m.positions[i * 3 + 2] ?? 0, m.normals[i * 3 + 1] ?? 0];
      // Everything on a side but the orange band (1.21–1.27 m), which is no enamel.
      if (Math.abs(ny) < 0.9 || (z > 1.2 && z < 1.28)) continue;
      const v = m.uvs[i * 2 + 1] ?? 0;
      expect([z, v >= r.v0 && v <= r.v1]).toEqual([z, true]);
      if (Math.abs(z - 1.5) < 1e-3 || Math.abs(z - 2.04) < 1e-3) louvres++;
      // One tone: the tall shell faces, feet at 0.5 m, heads under the top rail.
      if (Math.abs(z - 0.5) > 1e-3 && z < 2.3) continue;
      tones.push(
        luminance([m.colors[i * 3] ?? 0, m.colors[i * 3 + 1] ?? 0, m.colors[i * 3 + 2] ?? 0]),
      );
    }
    expect(louvres).toBeGreaterThanOrEqual(6 * 4);
    expect(tones.length).toBeGreaterThan(8);
    expect(Math.max(...tones) / Math.min(...tones)).toBeLessThan(2);
  });
});

describe('a hex bolt head', () => {
  for (const top of [0.006, -0.006])
    it(`shows its faces on the ${top > 0 ? '+' : '−'}Y side: where back faces are culled it was gone`, () => {
      const m = hexHead('y', top);
      let cap = 0;
      for (let t = 0; t < m.indices.length; t += 3) {
        const [a, b, c] = cornersOf(m, t);
        const n = cross(a.p, b.p, c.p);
        if (Math.abs(n[1]) > Math.max(Math.abs(n[0]), Math.abs(n[2]))) {
          cap++;
          // On this side of the plate, and looking away from it.
          for (const q of [a, b, c]) expect(q.p[1]).toBeCloseTo(top, 6);
          expect(n[1] * top).toBeGreaterThan(0);
        }
        // Away from the middle of the head: along the face's own corner.
        expect(n[0] * (a.p[0] + b.p[0]) + n[1] * a.p[1] + n[2] * (a.p[2] + b.p[2])).toBeGreaterThan(
          0,
        );
      }
      expect(cap).toBe(6);
    });
});
