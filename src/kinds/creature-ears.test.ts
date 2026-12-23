// Ears are thin closed shells with an open cup, not lumps: a wall a few percent of the height, faces
// outward, the cup to the front. Sculpted from cells wider than the wall they came out as horns.

import { describe, expect, it } from 'bun:test';
import type { Vec3 } from '../core/index.ts';
import { v3 } from './creature-curve.ts';
import { earMesh } from './creature-ears.ts';
import { headLayout } from './creature-head.ts';
import { earFrame } from './creature-head-parts.ts';
import { bonesOf } from './creature-skeleton.ts';
import type { CreatureSpec } from './creature-spec.ts';

const WOLF: CreatureSpec = {
  skeleton: 'quadruped',
  family: 'canid',
  mass: 40,
  length: 1.15,
  height: 0.8,
  face: { preset: 'canid', ears: 'erect' },
  colours: {
    coat: [0.4, 0.35, 0.3],
    nose: [0.02, 0.02, 0.02],
    iris: [0.6, 0.4, 0.1],
    keratin: [0.1, 0.09, 0.08],
  },
};
const BACK: Vec3 = [1, 0, 0];
const CUP: Vec3 = [0, 0, 1];

describe.each(['erect', 'round'] as const)('%s ears', (ears) => {
  const spec: CreatureSpec = {
    ...WOLF,
    face: { preset: ears === 'round' ? 'ursid' : 'canid', ears },
  };
  const l = headLayout(bonesOf(spec), spec);
  const m = earMesh(l, spec, 0, { back: () => BACK, inside: () => CUP });
  if (!m) throw new Error('no ears');
  const at = (i: number): Vec3 => [
    m.positions[i * 3] ?? 0,
    m.positions[i * 3 + 1] ?? 0,
    m.positions[i * 3 + 2] ?? 0,
  ];

  it('are closed shells that face outward, a wall under a tenth of the ear thick', () => {
    let [volume, area] = [0, 0];
    for (let t = 0; t < m.indices.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => at(m.indices[t + k] ?? 0)) as [Vec3, Vec3, Vec3];
      volume += v3.dot(a, v3.cross(b, c)) / 6;
      area += v3.len(v3.cross(v3.sub(b, a), v3.sub(c, a))) / 2;
    }
    expect(volume).toBeGreaterThan(0);
    // A sheet's mean wall: its volume over the area of one side.
    expect(volume / (area / 2)).toBeLessThan(l.earHeight / 10);
  });

  it('shade as they face, the closed root too: big ears failed the head on it (normals-winding)', () => {
    for (const lod of [0, 1, 2] as const) {
      const ear = earMesh(l, spec, lod, { back: () => BACK, inside: () => CUP });
      if (!ear) throw new Error('no ears');
      const vec = (a: Float32Array, i: number): Vec3 => [
        a[i * 3] ?? 0,
        a[i * 3 + 1] ?? 0,
        a[i * 3 + 2] ?? 0,
      ];
      let [opposed, area] = [0, 0];
      for (let t = 0; t < ear.indices.length; t += 3) {
        const v = [0, 1, 2].map((k) => ear.indices[t + k] ?? 0);
        const [p, q, r] = v.map((i) => vec(ear.positions, i)) as [Vec3, Vec3, Vec3];
        const face = v3.cross(v3.sub(q, p), v3.sub(r, p));
        area += v3.len(face);
        if (v.reduce((s, i) => s + v3.dot(face, vec(ear.normals, i)), 0) < 0)
          opposed += v3.len(face);
      }
      // What is left is the thin rim between the two skins.
      expect(opposed / area).toBeLessThan(0.018);
    }
  });

  it('keep their inside in order across a narrow blade: the wall was thicker than its bend', () => {
    for (const lod of [0, 1, 2] as const) {
      const narrow: CreatureSpec = { ...spec, face: { ...spec.face, earWidth: 0.5 } };
      const ear = earMesh(headLayout(bonesOf(narrow), narrow), narrow, lod, {
        back: () => BACK,
        inside: () => CUP,
      });
      if (!ear) throw new Error('no ears');
      const { side } = earFrame();
      // Both skins are laid row by row from the same edge: along a row the points go one way.
      const [rows, cols] = [
        [14, 12],
        [8, 6],
        [5, 4],
      ][lod] as [number, number];
      const width = cols + 1;
      for (const skin of [0, 1])
        for (let i = 0; i <= rows; i++) {
          const across = (j: number): number => {
            const v = (skin * (rows + 1) + i) * width + j;
            const [x = 0, y = 0, z = 0] = ear.positions.slice(v * 3, v * 3 + 3);
            return v3.dot([x, y, z], side);
          };
          // (Past 90° of bend the rims turn back in over the cup: the middle half says which way.)
          const [a, z] = [cols / 4, (3 * cols) / 4].map(Math.round) as [number, number];
          expect(across(z) - across(a)).toBeGreaterThan(0);
        }
    }
  });

  it('open their cups to the front and side: the inside faces that way, the back away', () => {
    const { face } = earFrame();
    let [front, rear] = [0, 0];
    for (let i = 0; i < m.positions.length / 3; i++) {
      if ((m.positions[i * 3 + 1] ?? 0) < 0) continue;
      const n: Vec3 = [m.normals[i * 3] ?? 0, m.normals[i * 3 + 1] ?? 0, m.normals[i * 3 + 2] ?? 0];
      if ((m.colors[i * 3] ?? 0) > 0.5) rear += v3.dot(n, face);
      else front += v3.dot(n, face);
    }
    expect(front).toBeGreaterThan(0);
    expect(rear).toBeLessThan(0);
  });
});
