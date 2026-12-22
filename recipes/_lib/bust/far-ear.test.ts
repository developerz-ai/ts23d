import { describe, expect, it } from 'bun:test';
import type { Mesh, Vec3 } from '@developerz.ai/ts23d';
import { topology } from '@developerz.ai/ts23d/testing';
import { GRAFT as ELF, SK as ELF_SKULL } from '../../elf_head/spec.ts';
import { GRAFT as GOBLIN, SK as GOBLIN_SKULL } from '../../goblin_head/spec.ts';
import { farEars } from './far-ear.ts';
import { cross, dot, sub } from './kit.ts';

const SKIN: Vec3 = [0.6, 0.45, 0.35];
const HOLLOW: Vec3 = [0.3, 0.2, 0.15];
const ears = [
  { name: 'elf', m: farEars(ELF_SKULL, ELF, SKIN, HOLLOW) },
  { name: 'goblin', m: farEars(GOBLIN_SKULL, GOBLIN, SKIN, HOLLOW) },
];

/** The triangles of `m` on one side of the head. */
const half = (m: Mesh, side: 1 | -1): Mesh => {
  const kept: number[] = [];
  for (let t = 0; t < m.indices.length; t += 3) {
    const tri = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
    if (tri.every((v) => (m.positions[v * 3 + 1] ?? 0) * side > 0)) kept.push(...tri);
  }
  return { ...m, indices: Uint32Array.from(kept) };
};

describe('the far ears', () => {
  it('are closed shells, turned outward, one on each side', () => {
    for (const { name, m } of ears)
      for (const side of [1, -1] as const) {
        const ear = half(m, side);
        // (The dish and the back met at the rims only: one saw into the ear at its tip.)
        const { boundary, misoriented, volume } = topology(ear);
        expect({ name, side, boundary, misoriented }).toEqual({
          name,
          side,
          boundary: 0,
          misoriented: 0,
        });
        expect(volume).toBeGreaterThan(1e-6);
        expect(ear.indices.length).toBe(m.indices.length / 2);
      }
  });

  it('has a root cap that covers its section once: no triangle lies over another, turned back', () => {
    for (const { name, m } of ears) {
      const ear = half(m, 1);
      const at = (a: Float32Array, v: number): Vec3 => [
        a[v * 3] ?? 0,
        a[v * 3 + 1] ?? 0,
        a[v * 3 + 2] ?? 0,
      ];
      const T = ear.indices;
      let [flat, back] = [0, 0];
      for (let t = 0; t < T.length; t += 3) {
        const v = [T[t] ?? 0, T[t + 1] ?? 0, T[t + 2] ?? 0] as const;
        const [n, n1, n2] = v.map((i) => at(m.normals, i));
        // (The cap's corners all look one way, into the head.)
        if (!n || !n1 || !n2 || dot(n, n1) < 0.9999 || dot(n, n2) < 0.9999) continue;
        flat++;
        const [a, b, c] = [at(m.positions, v[0]), at(m.positions, v[1]), at(m.positions, v[2])];
        if (dot(cross(sub(b, a), sub(c, a)), n) <= 0) back++;
      }
      expect({ name, flat, back }).toEqual({ name, flat: 2, back: 0 });
    }
  });

  it('a shell that lost a triangle is seen', () => {
    for (const { m } of ears) {
      const ear = half(m, 1);
      expect(topology({ ...ear, indices: ear.indices.slice(3) }).boundary).toBeGreaterThan(0);
    }
  });
});
