import { describe, expect, it } from 'bun:test';
import { Ts23dError, type Vec3 } from '../core/index.ts';
import { box } from '../primitives/index.ts';
import { weather } from './weather.ts';

const bleached = (color: Vec3) =>
  weather(box({ size: [1, 1, 1], color }), {
    seed: 1,
    age: 1,
    effects: { bleach: { amount: 1 } },
  }).mesh.colors;

describe('weather — bleach', () => {
  it('never pushes a pale or saturated paint past linear 1 (QA vertex-colors)', () => {
    for (const color of [
      [1, 1, 1],
      [0.9, 0.9, 0.85],
      [1, 0.2, 0.2],
    ] as Vec3[]) {
      const out = bleached(color);
      expect(out.reduce((m, c) => Math.max(m, c), 0)).toBeLessThanOrEqual(1);
      expect(out.reduce((m, c) => Math.min(m, c), 1)).toBeGreaterThanOrEqual(0);
    }
  });

  it('still fades a mid-tone paint toward a lighter grey', () => {
    const out = bleached([0.2, 0.3, 0.2]);
    expect(out.reduce((m, c) => Math.max(m, c), 0)).toBeGreaterThan(0.3);
  });

  it('refuses an effect strength outside 0..1, with the fix', () => {
    for (const strength of [1.5, -0.2, Number.NaN]) {
      let caught: unknown;
      try {
        weather(box({ size: [1, 1, 1], color: [0.5, 0.5, 0.5] }), {
          seed: 1,
          effects: { dust: { strength } },
        });
      } catch (e) {
        caught = e;
      }
      expect(caught).toBeInstanceOf(Ts23dError);
      expect((caught as Ts23dError).code).toBe('T3D_RECIPE_INVALID');
      expect((caught as Ts23dError).message).toMatch(/dust\.strength/);
    }
  });
});

describe('weather — a pattern the mesh can carry', () => {
  // Rust was drawn from 3 cm noise on any mesh. On vertices 4 cm apart each then decides for itself, and
  // on a regular grid that chance reads as ladders and speckle.
  it.each([0.02, 0.04, 0.1])('vertices %p m apart: marks are patches, not chance', (resolution) => {
    const panel = box({ size: [0.05, 0.9, 2], color: [0.5, 0.5, 0.5] });
    for (const name of ['rust', 'chips', 'mud', 'moss'] as const) {
      const { mesh } = weather(panel, {
        seed: 11,
        resolution,
        effects: { [name]: { where: 'side-facing', amount: 0.3 } },
      });
      const front = (v: number): boolean => (mesh.normals[v * 3] ?? 0) > 0.9;
      const marked = (v: number): boolean => Math.abs((mesh.colors[v * 3] ?? 0) - 0.5) > 0.1;
      const all = Array.from({ length: mesh.positions.length / 3 }, (_, v) => v).filter(front);
      const share = all.filter(marked).length / all.length;
      let [edges, differ] = [0, 0];
      for (let i = 0; i < mesh.indices.length; i++) {
        const a = mesh.indices[i] ?? 0;
        const b = mesh.indices[i % 3 === 2 ? i - 2 : i + 1] ?? 0;
        if (!front(a) || !front(b)) continue;
        edges++;
        if (marked(a) !== marked(b)) differ++;
      }
      // 1: neighbours agree no more often than strangers do.
      const chance = differ / edges / (2 * share * (1 - share));
      expect({ name, patches: chance < 0.65, chance }).toMatchObject({ name, patches: true });
    }
  });
});
