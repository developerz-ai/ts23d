// Convex broken stone: closed, wound outward, inside its box, and cheap. Failure first: a mesh with a
// face left out must fail the closed test the others pass.

import { describe, expect, it } from 'bun:test';
import { createRng, dot, type Mesh, sub, type Vec3 } from '@developerz.ai/ts23d';
import { brokenBlock, cut, facets, plane } from './facets.ts';

const GREY: Vec3 = [0.4, 0.4, 0.4];
const point = (m: Mesh, i: number): Vec3 => [
  m.positions[i * 3] ?? 0,
  m.positions[i * 3 + 1] ?? 0,
  m.positions[i * 3 + 2] ?? 0,
];

/** Signed volume by the divergence theorem: only a closed, outward mesh gives the solid's own. */
function volume(m: Mesh, about: Vec3): number {
  let v = 0;
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => sub(point(m, m.indices[t + k] ?? 0), about)) as [
      Vec3,
      Vec3,
      Vec3,
    ];
    v +=
      dot(a, [b[1] * c[2] - b[2] * c[1], b[2] * c[0] - b[0] * c[2], b[0] * c[1] - b[1] * c[0]]) / 6;
  }
  return v;
}
/** A closed mesh has one volume wherever it is measured from. */
const drift = (m: Mesh): number => Math.abs(volume(m, [0, 0, 0]) - volume(m, [3, -2, 5]));

const mesh = (faces: ReturnType<typeof cut>, rim = 0): Mesh =>
  facets(faces, { rim, color: () => GREY, strip: 'plain' });

describe('cut + facets', () => {
  const corner = cut([1, 1, 1], [plane([1, 1, 1], [0.5, 0.5, 0.5])]);

  it('fails a solid with a face missing', () => {
    expect(drift(mesh(corner.slice(1)))).toBeGreaterThan(0.1);
  });

  it('a cube with one corner off is closed, outward and the right size', () => {
    // The corner cut off is a pyramid of legs 1.5: 1.5³ / 6.
    for (const rim of [0, 0.1]) {
      const m = mesh(corner, rim);
      expect(drift(m)).toBeLessThan(1e-4);
      expect(volume(m, [0, 0, 0])).toBeCloseTo(8 - (1.5 * 1.5 * 1.5) / 6, 3);
    }
  });

  it('a plane that misses the block changes nothing', () => {
    expect(cut([1, 1, 1], [plane([1, 0, 0], [2, 0, 0])])).toHaveLength(6);
  });
});

describe('brokenBlock', () => {
  it('is closed, inside its size, and under 200 triangles for any seed', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const size: Vec3 = [1.2, 0.9, 0.5];
      const m = brokenBlock({
        rng: createRng(seed),
        size,
        cuts: 8,
        rim: 0.03,
        color: () => GREY,
        strip: 'concrete',
      });
      expect(drift(m)).toBeLessThan(1e-4);
      expect(volume(m, [0, 0, 0])).toBeGreaterThan(0.25 * size[0] * size[1] * size[2]);
      expect(m.indices.length / 3).toBeLessThan(200);
      for (let i = 0; i < m.positions.length / 3; i++)
        for (const k of [0, 1, 2] as const)
          expect(Math.abs(point(m, i)[k])).toBeLessThanOrEqual(size[k] / 2 + 1e-6);
    }
  });
});
