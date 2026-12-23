// Broken scales, a hollow horn, an eye that looks at you. Failure first: horn shields laid over the
// shoulder had no scales and looked like torn stickers; the snapped horn ended in a flat lid with its old
// tip sticking out sideways; the glow painted the slit pupil yellow.
import { describe, expect, it } from 'bun:test';
import { dmath, type Mesh, stripRect } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { BROKEN } from './broken-scales.ts';
import { dragon } from './dragon.ts';
import { HIDE } from './hide.ts';

const part = (name: string, lod: 0 | 1 | 2): Mesh => {
  const m = compiled(dragon, lod).parts.find((p) => p.name === name)?.mesh;
  if (!m) throw new Error(name);
  return m;
};
const at = (m: Mesh, v: number): [number, number, number] => [
  m.positions[v * 3] ?? 0,
  m.positions[v * 3 + 1] ?? 0,
  m.positions[v * 3 + 2] ?? 0,
];

describe('the broken scales', () => {
  for (const lod of [0, 1] as const)
    it(`LOD${lod}: lie on the right shoulder, each no larger than one printed scale`, () => {
      const m = part('broken_scales', lod);
      const seen = new Set<number>();
      for (let v = 0; v < m.positions.length / 3; v++) {
        const [x, y, z] = at(m, v);
        expect(y).toBeLessThan(-0.25);
        const d = BROKEN.map((b) => Math.sqrt((x - b.x) * (x - b.x) + (z - b.z) * (z - b.z)));
        const near = d.indexOf(Math.min(...d));
        // A scale there is some 20 cm wide and 30 long, and only its tip is gone.
        expect(d[near] ?? 9).toBeLessThan(0.26);
        seen.add(near);
      }
      expect(seen.size).toBe(BROKEN.length);
    });

  it('leave the hide itself on its scales: no smooth slab lies over the shoulder', () => {
    const m = part('body', 0);
    const r = stripRect(HIDE);
    let [on, all] = [0, 0];
    for (let v = 0; v < m.positions.length / 3; v++) {
      const [x, y, z] = at(m, v);
      if (y > -0.4 || Math.abs(x - 1.09) > 0.2 || Math.abs(z - 1.84) > 0.2) continue;
      all++;
      const w = m.uvs[v * 2 + 1] ?? 0;
      if (w >= r.v0 && w <= r.v1) on++;
    }
    expect(all).toBeGreaterThan(20);
    expect(on / all).toBeGreaterThan(0.95);
    expect(compiled(dragon, 0).parts.some((p) => p.name === 'shoulder_plates')).toBe(false);
  });
});

it('the eyes gleam and do not glow: the slit pupil stays dark', () => {
  const [glow] = dragon.glow ?? [];
  expect(glow?.strength ?? 1).toBeLessThan(0.3);
});

it('the far eye stands out of its lids', () => {
  // Failure first: the far lids are one ball of 8 cm radius round an eye of 6.2 cm, and a dark knob with an
  // amber speck was all there was to see.
  const eye = part('eye_l', 2);
  let out = 0;
  for (let v = 0; v < eye.positions.length / 3; v++)
    out = Math.max(out, dmath.hypot(...at(eye, v)));
  expect(out).toBeGreaterThan(0.086);
  expect(out).toBeLessThan(0.11);
});
