// The middle distance (LOD1) keeps what the hall is made of. Failure first: its walls were cut into upright
// columns, its panes were blank, and block pallets as wide as a pallet came out through their tarps.
import { describe, expect, it } from 'bun:test';
import type { Lod, Mesh } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { COURSE, HALF_X, PLINTH } from './plan.ts';
import {
  rts_barracks,
  rts_barracks_foundation,
  rts_barracks_foundation_damaged,
} from './rts_barracks.ts';

const part = (asset: typeof rts_barracks, lod: Lod, name: string): Mesh => {
  const m = compiled(asset, lod).parts.find((p) => p.name === name)?.mesh;
  if (!m) throw new Error(`no ${name} at LOD${lod}`);
  return m;
};
const at = (m: Mesh, v: number): readonly [number, number, number] => [
  m.positions[v * 3] ?? 0,
  m.positions[v * 3 + 1] ?? 0,
  m.positions[v * 3 + 2] ?? 0,
];

describe('the hall at LOD1', () => {
  it('has its courses: one in two is a shade darker, on the walls and the towers', () => {
    for (const name of ['walls', 'tower_l', 'tower_r']) {
      const m = part(rts_barracks, 1, name);
      const shades: number[][] = [[], []];
      for (let t = 0; t < m.indices.length; t += 3) {
        const ids = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
        const zs = ids.map((v) => at(m, v)[2]);
        const [low, high] = [Math.min(...zs), Math.max(...zs)];
        // Upright faces of one course, over the damp and under the eaves.
        if (Math.abs(high - low - COURSE) > 0.02 || low < 2 || high > 4.6) continue;
        const from = name === 'walls' ? PLINTH : 1;
        const g = ids.reduce((sum, v) => sum + (m.colors[v * 3 + 1] ?? 0) / 3, 0);
        shades[Math.round((low - from) / COURSE) % 2]?.push(g);
      }
      const mean = (x: readonly number[] = []): number => x.reduce((a, b) => a + b, 0) / x.length;
      expect([name, shades.every((s) => s.length > 5)]).toEqual([name, true]);
      expect(mean(shades[1])).toBeLessThan(0.92 * mean(shades[0]));
    }
  });

  it('has the glazing bars in its windows', () => {
    const m = part(rts_barracks, 1, 'window_frames');
    // Two cross bars a window, at a third and two thirds of its 1.2 m, over the sill at 2 m.
    const rows = new Set<string>();
    for (let v = 0; v < m.positions.length / 3; v++) {
      const up = at(m, v)[2] - (PLINTH + 4 * COURSE + 0.05);
      for (const k of [1, 2]) if (Math.abs(up - 0.4 * k) < 0.06) rows.add(`${k}`);
    }
    expect([...rows].sort()).toEqual(['1', '2']);
  });
});

describe('the yard far off', () => {
  it('keeps the blocks inside their tarps', () => {
    for (const asset of [rts_barracks_foundation, rts_barracks_foundation_damaged])
      for (const lod of [0, 1, 2] as const) {
        const wide = (name: string, from: number): number => {
          const m = part(asset, lod, name);
          let w = 0;
          for (let v = 0; v < m.positions.length / 3; v++) {
            const [x, y, z] = at(m, v);
            const [dx, dy] = [Math.abs(x - HALF_X - 2.6), Math.abs(y - 4.2)];
            if (Math.max(dx, dy) < 1.2 && z > from) w = Math.max(w, dx, dy);
          }
          return w;
        };
        const stone = wide('materials', 0.3);
        expect(stone).toBeGreaterThan(0.4);
        expect([asset.name, lod, stone < wide('tarps', 0.3)]).toEqual([asset.name, lod, true]);
      }
  });

  it('leaves the dye of the tarps whole', () => {
    for (const lod of [0, 1] as const) {
      const m = part(rts_barracks_foundation_damaged, lod, 'tarps');
      let bare = 0;
      for (let v = 0; v < m.positions.length / 3; v++) {
        // The dye is a deep red; dust over it is nearly as green as it is red.
        const [r = 0, g = 0] = m.colors.subarray(v * 3, v * 3 + 2);
        if (g > 0.3 * r) bare++;
      }
      expect([lod, bare]).toEqual([lod, 0]);
    }
  });
});
