// A plant that has lived a year. Failure first: thirteen fronds and eight hundred leaves were all
// perfect, and nothing dead lay or stood under them.
import { describe, expect, it } from 'bun:test';
import { dmath, type Mesh, stripRect, type Vec3 } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import {
  bush_dogwood,
  bush_dogwood_fruiting,
  fern_male,
  fern_male_young,
  grass_tuft_dry,
} from './ground_cover.ts';
import { LEAF_CELLS, leaf, PINNA, PINNA_CELLS, PINNA_DEAD, pinna } from './strips.ts';

const mesh = (asset: typeof fern_male, part: string, lod: 0 | 1 | 2): Mesh => {
  const m = compiled(asset, lod).parts.find((p) => p.name === part)?.mesh;
  if (!m) throw new Error(part);
  return m;
};
const even = { fine: 0.5, broad: 0.5, cell: () => 0.5 };

describe('ferns', () => {
  it.each([
    ['fern_male', fern_male],
    ['fern_male_young', fern_male_young],
  ] as const)('%s keeps last year’s frond, dry, flat on the ground', (_, asset) => {
    const m = mesh(asset, 'fronds', 0);
    const r = stripRect(PINNA);
    let dead = 0;
    let highest = 0;
    for (let v = 0; v < m.positions.length / 3; v++) {
      const [u = 0, w = 0] = [m.uvs[v * 2], m.uvs[v * 2 + 1]];
      if (w < r.v0 || w > r.v1) continue;
      if (Math.floor(((u - r.u0) / (r.u1 - r.u0)) * PINNA_CELLS) !== PINNA_DEAD) continue;
      dead++;
      highest = Math.max(highest, m.positions[v * 3 + 2] ?? 0);
    }
    expect(dead).toBeGreaterThan(60);
    expect(highest).toBeLessThan(0.12);
    const [r0 = 0, g0 = 0] = pinna(0.5, 0.5, even, 0).color;
    const [r1 = 0, g1 = 0] = pinna(0.5, 0.5, even, PINNA_DEAD).color;
    expect([g0 > r0, r1 > g1]).toEqual([true, true]);
  });
});

describe('dogwoods', () => {
  it('have been eaten: holes in one leaf cell, bites out of the margin of another', () => {
    const open = (cell: number): number => {
      let n = 0;
      for (let a = 0.2; a < 0.85; a += 0.01)
        for (let v = 0.2; v < 0.98; v += 0.02) {
          const whole = leaf(a, v, even, 1).inside > 0.02;
          if (whole && leaf(a, v, even, cell).inside <= 0) n++;
        }
      return n;
    };
    expect(open(LEAF_CELLS - 1)).toBeGreaterThan(60);
    expect(open(LEAF_CELLS - 2)).toBeGreaterThan(30);
    expect(open(2)).toBe(0);
  });

  it('stand on dead grey twigs, low down', () => {
    for (const asset of [bush_dogwood, bush_dogwood_fruiting]) {
      const m = mesh(asset, 'stems', 0);
      let grey = 0;
      for (let i = 0; i < m.colors.length; i += 3) {
        const [r = 0, g = 0, b = 0] = m.colors.slice(i, i + 3);
        // Red bark has a third as much green as red; bare wood nearly as much. Berries are higher.
        if (g > 0.75 * r && b > 0.6 * r && r > 0.05 && (m.positions[i + 2] ?? 1) < 0.55) grey++;
      }
      expect(grey).toBeGreaterThan(20);
    }
  });
});

describe('dry grass', () => {
  it('stays thin far off: no blade broader than 3.5 cm', () => {
    // Failure first: sixteen straps up to 4.75 cm wide.
    const m = mesh(grass_tuft_dry, 'blades', 2);
    const at = (i: number): Vec3 => {
      const v = (m.indices[i] ?? 0) * 3;
      return [m.positions[v] ?? 0, m.positions[v + 1] ?? 0, m.positions[v + 2] ?? 0];
    };
    const apart = (a: Vec3, b: Vec3): number => dmath.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    let widest = 0;
    // A blade is long and thin: the shortest side of each of its triangles is its width.
    for (let i = 0; i < m.indices.length; i += 3) {
      const [a, b, c] = [at(i), at(i + 1), at(i + 2)];
      widest = Math.max(widest, Math.min(apart(a, b), apart(b, c), apart(c, a)));
    }
    expect(widest).toBeWithin(0.01, 0.035);
  });
});
