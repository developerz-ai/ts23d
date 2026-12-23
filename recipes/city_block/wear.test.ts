// Stains under the sills. Failure first: every one was the same hard-edged funnel, darkest along its two
// sides' upper ends, and on brick it wore its courses upright like a curtain.

import { describe, expect, it } from 'bun:test';
import { createRng, type Mesh, stripRect, type Vec3 } from '@developerz.ai/ts23d';
import { sillRuns, sillStains } from './wear.ts';

const WALL: Vec3 = [0.8, 0.75, 0.7];
const on = { wall: WALL, strip: 'brick', t: 3, z: 1.31, band: 2.7, course: 0.075 } as const;
const run = { left: -0.4, right: 0.4, foot: 1.2, lean: 0.05, k: 0.9 };
const at = (m: Mesh, v: number): number[] => [0, 1, 2].map((k) => m.positions[v * 3 + k] ?? 0);
const isWall = (m: Mesh, v: number): boolean =>
  WALL.every((c, k) => Math.abs((m.colors[v * 3 + k] ?? 0) - c) < 1e-6);

describe('sillStains', () => {
  it('are the bare wall along both sides and at the foot', () => {
    const m = sillStains([run], on);
    const rim = [0, 1, 2, 3, 4].filter((v) => isWall(m, v)).map((v) => at(m, v));
    expect(rim.map(([, y = 0, z = 0]) => [y.toFixed(2), z.toFixed(2)])).toEqual([
      ['-0.40', '0.00'],
      ['0.40', '0.00'],
      ['0.05', '-1.20'],
    ]);
  });

  it('look out of the wall', () => {
    const m = sillStains([run], on);
    for (let t = 0; t < m.indices.length; t += 3) {
      const [a = [], b = [], c = []] = [0, 1, 2].map((k) => at(m, m.indices[t + k] ?? 0));
      const turn =
        ((b[1] ?? 0) - (a[1] ?? 0)) * ((c[2] ?? 0) - (a[2] ?? 0)) -
        ((b[2] ?? 0) - (a[2] ?? 0)) * ((c[1] ?? 0) - (a[1] ?? 0));
      expect(turn).toBeGreaterThan(0);
    }
  });

  it('wear the courses of their wall: level, at its scale, and in its phase', () => {
    const m = sillStains([run], on);
    const r = stripRect('brick');
    const up = (v: number): number => (((m.uvs[v * 2 + 1] ?? 0) - r.v0) / (r.v1 - r.v0)) * on.band;
    for (let v = 0; v < 5; v++) {
      const [, y = 0, z = 0] = at(m, v);
      expect(((m.uvs[v * 2] ?? 0) - r.u0) / (r.u1 - r.u0)).toBeCloseTo((on.t + y) / r.metres, 5);
      // Whole pairs of courses apart, or a course would end in the middle of the one beside it.
      const pairs = (up(v) - (on.z + z)) / (2 * on.course);
      expect(Math.abs(pairs - Math.round(pairs))).toBeLessThan(1e-3);
    }
  });
});

describe('sillRuns', () => {
  const rng = createRng(3);
  const all = Array.from({ length: 200 }, () => sillRuns(rng, 1.1, 1.4));
  it('leave some sills clean and give the others one run or two, none past its reach', () => {
    expect(new Set(all.map((r) => r.length))).toEqual(new Set([0, 1, 2]));
    for (const { foot } of all.flat()) expect(foot).toBeLessThanOrEqual(1.4);
  });
  it('are no two alike', () => {
    const shapes = all.flat().map((r) => `${(r.right - r.left).toFixed(3)} ${r.foot.toFixed(3)}`);
    expect(new Set(shapes).size).toBe(shapes.length);
  });
});
