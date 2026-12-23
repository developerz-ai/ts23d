// What the dragon loses on its way out. Failure first: the whole horn was cut off at the tip like the
// snapped one, the spade was a round paddle at LOD1, and the far upper fangs hung below the jaw in the air.
import { describe, expect, it } from 'bun:test';
import { dmath, type Mesh } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { dragon } from './dragon.ts';
import { TAIL_PIVOT } from './skeleton.ts';
import { tailTip } from './tail.ts';
import { UPPER, upperTeeth } from './teeth.ts';

const part = (name: string, lod: 0 | 1 | 2): Mesh => {
  const m = compiled(dragon, lod).parts.find((p) => p.name === name)?.mesh;
  if (!m) throw new Error(name);
  return m;
};
const at = (m: Mesh, v: number): readonly [number, number, number] => [
  m.positions[v * 3] ?? 0,
  m.positions[v * 3 + 1] ?? 0,
  m.positions[v * 3 + 2] ?? 0,
];

describe('the dragon from near to far', () => {
  it('has one whole horn: it ends in a point', () => {
    const wide = (name: string): number => {
      const m = part(name, 0);
      const all = Array.from({ length: m.positions.length / 3 }, (_, v) => at(m, v));
      const top = all.reduce((a, b) => (b[2] > a[2] ? b : a));
      const near = all.filter((p) => top[2] - p[2] < 0.04);
      return Math.max(...near.map((p) => dmath.hypot(p[0] - top[0], p[1] - top[1])));
    };
    expect(wide('horn_l')).toBeLessThan(0.025);
  });

  it('has a flat spade with its points at every LOD', () => {
    const tip = tailTip().map((c, k) => c - (TAIL_PIVOT[k] ?? 0));
    for (const lod of [0, 1, 2] as const) {
      const m = part('tail', lod);
      let [low, high, reach] = [9, -9, 0];
      for (let v = 0; v < m.positions.length / 3; v++) {
        const p = at(m, v);
        const out = dmath.hypot(p[0] - (tip[0] ?? 0), p[1] - (tip[1] ?? 0));
        // The flukes and the point, clear of the tail itself.
        if (out < 0.55 || out > 1.1 || p[0] > (tip[0] ?? 0) + 0.3) continue;
        [low, high, reach] = [Math.min(low, p[2]), Math.max(high, p[2]), Math.max(reach, out)];
      }
      expect([lod, reach > 0.8, high - low < 0.09]).toEqual([lod, true, true]);
    }
  });

  it('roots its far upper fangs in the skull', () => {
    for (const o of upperTeeth(2)) expect(o.base[2] - UPPER.z).toBeGreaterThan(0.1);
    // And they still bite where the near ones do.
    const foot = (lod: number): number =>
      Math.min(...upperTeeth(lod).map((o) => o.base[2] - o.length));
    expect(Math.abs(foot(2) - foot(0))).toBeLessThan(0.01);
  });
});
