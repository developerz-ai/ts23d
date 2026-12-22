// Convex broken stone: closed, wound outward, inside its box, and cheap. Failure first: a mesh with a
// face left out, or two opposite ones, must fail the closed test the others pass.

import { describe, expect, it } from 'bun:test';
import { createRng, dot, type Mesh, sub, type Vec3 } from '@developerz.ai/ts23d';
import { assertClosed, assertManifold } from '@developerz.ai/ts23d/testing';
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
/** Every edge has two triangles, walked once each way: no hole, no face drawn twice. */
const sound = (m: Mesh): void => {
  assertClosed(m);
  assertManifold(m);
};

const mesh = (faces: ReturnType<typeof cut>, rim = 0): Mesh =>
  facets(faces, { rim, color: () => GREY, strip: 'plain' });

describe('cut + facets', () => {
  const corner = cut([1, 1, 1], [plane([1, 1, 1], [0.5, 0.5, 0.5])]);

  it('fails a solid with a face missing, and one with two opposite faces missing', () => {
    expect(() => sound(mesh(corner.slice(1)))).toThrow(/open edge/);
    // The volume by the divergence theorem does not see this pair: their areas cancel.
    const tube = cut([1, 1, 1], []).filter((f) => Math.abs(f.n[0]) < 0.5);
    expect(tube).toHaveLength(4);
    expect(() => sound(mesh(tube))).toThrow(/open edge/);
  });

  it('a cube with one corner off is closed, outward and the right size', () => {
    // The corner cut off is a pyramid of legs 1.5: 1.5³ / 6.
    for (const rim of [0, 0.1]) {
      const m = mesh(corner, rim);
      sound(m);
      expect(volume(m, [0, 0, 0])).toBeCloseTo(8 - (1.5 * 1.5 * 1.5) / 6, 3);
    }
  });

  it('a plane that misses the block changes nothing', () => {
    expect(cut([1, 1, 1], [plane([1, 0, 0], [2, 0, 0])])).toHaveLength(6);
  });

  it('a plane that lies on a face, or touches an edge or a corner, changes nothing', () => {
    for (const [n, at] of [
      [
        [1, 0, 0],
        [1, 0, 0],
      ],
      [
        [1, 1, 0],
        [1, 1, 0],
      ],
      [
        [1, 1, 1],
        [1, 1, 1],
      ],
    ] as [Vec3, Vec3][]) {
      const faces = cut([1, 1, 1], [plane(n, at)]);
      expect(faces).toHaveLength(6);
      sound(mesh(faces));
    }
  });
});

it('a plane a hair inside a face leaves a closed solid, whichever side of the tolerance it falls', () => {
  // Between 0.1 and 0.2 µm the corners counted as cut off, but no new ones were made in their place.
  for (const hair of [0, 5e-8, 9e-8, 1.1e-7, 1.5e-7, 1.9e-7, 2.1e-7, 1e-6, 1e-5, 1e-3]) {
    const faces = cut([1, 1, 1], [plane([1, 0, 0], [1 - hair, 0, 0])]);
    expect([hair, faces.length]).toEqual([hair, 6]);
    sound(mesh(faces));
  }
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
      sound(m);
      expect(volume(m, [0, 0, 0])).toBeGreaterThan(0.25 * size[0] * size[1] * size[2]);
      expect(m.indices.length / 3).toBeLessThan(200);
      for (let i = 0; i < m.positions.length / 3; i++)
        for (const k of [0, 1, 2] as const)
          expect(Math.abs(point(m, i)[k])).toBeLessThanOrEqual(size[k] / 2 + 1e-6);
    }
  });
});
