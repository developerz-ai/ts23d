// far-locks.ts: a far lock is one triangle facing the way its card did, and the far coat goes where
// the animal's outline is, not on its flanks.

import { describe, expect, it } from 'bun:test';
import {
  CREATURE_MATERIALS,
  createRng,
  defineMaterial,
  hairCards,
  type Mesh,
  MeshBuilder,
  strandCells,
  type Vec3,
} from '@developerz.ai/ts23d';
import { farOutline, farShade, pointed } from './far-locks.ts';

const H = 0.8;
const TRUNK = { height: H, shoulder: 0.35, hip: -0.3 };
const [UP, DOWN, OUT, AHEAD, BEHIND]: Vec3[] = [
  [0, 0, 1],
  [0, 0, -1],
  [0, 1, 0],
  [1, 0, 0],
  [-1, 0, 0],
] as Vec3[];

/** A square metre of level skin, combed back. */
function skin(): { surface: Mesh; flow: Float32Array } {
  const b = new MeshBuilder();
  const at = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ].map(([x = 0, y = 0]) => b.vertex({ p: [x, y, 0], n: [0, 0, 1], uv: [0, 0], color: [1, 1, 1] }));
  b.quad(at[0] ?? 0, at[1] ?? 0, at[2] ?? 0, at[3] ?? 0);
  return { surface: b.build(), flow: new Float32Array([-1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0]) };
}

/** Face normals (unnormalised), one per triangle. */
function faces(m: Mesh, every: number): Vec3[] {
  const out: Vec3[] = [];
  const p = (i: number): Vec3 => [
    m.positions[i * 3] ?? 0,
    m.positions[i * 3 + 1] ?? 0,
    m.positions[i * 3 + 2] ?? 0,
  ];
  for (let t = 0; t < m.indices.length; t += 3 * every) {
    const [a, b, c] = [0, 1, 2].map((k) => p(m.indices[t + k] ?? 0)) as [Vec3, Vec3, Vec3];
    const [u, v] = [b, c].map((q): Vec3 => [q[0] - a[0], q[1] - a[1], q[2] - a[2]]) as [Vec3, Vec3];
    out.push([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]);
  }
  return out;
}

describe('pointed', () => {
  defineMaterial(CREATURE_MATERIALS.fur_clumps);
  const cards = hairCards({
    ...skin(),
    rng: createRng(3),
    segments: 1,
    zones: [
      {
        name: 'lock',
        density: () => 60,
        length: 0.06,
        width: 0.03,
        roll: 1.2,
        cells: strandCells('fur_clumps', 'guard'),
      },
    ],
  }).mesh;
  const locks = pointed(cards);

  it('spends one triangle where the card spent two', () => {
    expect(cards.indices.length).toBeGreaterThan(60);
    expect(locks.indices.length).toBe(cards.indices.length / 2);
    expect(locks.positions.length).toBe((cards.positions.length / 4) * 3);
    expect(locks.uvs.length / 2).toBe(locks.positions.length / 3);
    expect(Math.max(...locks.indices)).toBe(locks.positions.length / 3 - 1);
  });

  it('faces the way the card did, rolled over or not', () => {
    const [was, is] = [faces(cards, 2), faces(locks, 1)];
    is.forEach((n, i) => {
      const o = was[i] ?? n;
      expect(n[0] * o[0] + n[1] * o[1] + n[2] * o[2]).toBeGreaterThan(0);
    });
  });
});

describe('farOutline', () => {
  const at = farOutline(TRUNK);

  it('leaves the flank bare: a lock there faces the viewer as a chip', () => {
    expect(at([0, 0.13, 0.55 * H], OUT as Vec3)).toBe(0);
  });

  it('stands along the back, the chest, the breeches and the belly', () => {
    expect(at([0, 0, H], UP as Vec3)).toBe(1);
    expect(at([0.45, 0, 0.6 * H], AHEAD as Vec3)).toBe(1);
    expect(at([-0.4, 0.06, 0.6 * H], BEHIND as Vec3)).toBeGreaterThan(0.5);
    expect(at([0, 0, 0.5 * H], DOWN as Vec3)).toBeGreaterThan(0.5);
    // Not the soles.
    expect(at([0.35, 0.08, 0.02], DOWN as Vec3)).toBe(0);
  });
});

describe('farShade', () => {
  it('shades the belly to the depth asked for, and neither the back nor the feet', () => {
    const k = farShade(H, 0.45);
    expect(k([0, 0, 0.5 * H], DOWN as Vec3)).toBeCloseTo(0.45, 9);
    expect(k([0, 0, H], UP as Vec3)).toBe(1);
    expect(k([0.35, 0.08, 0.1], DOWN as Vec3)).toBe(1);
  });
});
