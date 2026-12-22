// The far belt is closed and can run: slabs share their corners all round, on both sides of the
// hull, and every vertex has its twin one pitch on.

import { describe, expect, it } from 'bun:test';
import { beltRun, dmath, shellsOf, type Vec2 } from '@developerz.ai/ts23d';
import { farBelt } from './far-belt.ts';

const WIDTH = 0.7;

describe('farBelt', () => {
  // As dense as `beltLine` draws one: on a coarse polygon the belt's tangents jump at the corners.
  const round: Vec2[] = Array.from({ length: 600 }, (_, i) => {
    const a = -(i / 600) * Math.PI * 2;
    return [2 * dmath.cos(a), 0.6 + 0.5 * dmath.sin(a)];
  });
  for (const y of [1.4, -1.4]) {
    const belt = farBelt(round, 20, {
      y,
      width: WIDTH,
      thickness: 0.06,
      color: [0, 0, 0],
      strip: 'plain',
    });
    it(`is one closed ribbon at y ${y}: neighbouring slabs share their corners`, () => {
      const corners = new Set<string>();
      for (let i = 0; i < belt.positions.length; i += 3)
        corners.add([0, 1, 2].map((k) => (belt.positions[i + k] ?? 0).toFixed(4)).join());
      expect(corners.size).toBe(20 * 4);
      // One piece all round, open along its inboard side only, both faces of it.
      expect(shellsOf(belt)).toHaveLength(1);
      const at = (i: number): string =>
        [0, 1, 2].map((k) => (belt.positions[i * 3 + k] ?? 0).toFixed(4)).join();
      const edges = new Map<string, { uses: number; y: number[] }>();
      for (let t = 0; t < belt.indices.length; t++) {
        const [i, j] = [t, t - (t % 3) + ((t + 1) % 3)].map((k) => belt.indices[k] ?? 0);
        const key = [at(i ?? 0), at(j ?? 0)].sort().join(' ');
        const y = [i, j].map((v) => belt.positions[(v ?? 0) * 3 + 1] ?? 0);
        edges.set(key, { uses: (edges.get(key)?.uses ?? 0) + 1, y });
      }
      const open = [...edges.values()].filter((e) => e.uses === 1);
      expect(open).toHaveLength(20 * 2);
      for (const e of open)
        for (const v of e.y) expect(Math.abs(v)).toBeCloseTo(Math.abs(y) - WIDTH / 2, 5);
    });
    it(`runs at y ${y}: every vertex has its twin one pitch on`, () => {
      const path = round.map(([x, z]) => [x, y, z] as const);
      let length = 0;
      round.forEach((p, i) => {
        const q = round[(i + 1) % round.length] ?? p;
        length += dmath.hypot(q[0] - p[0], q[1] - p[1]);
      });
      for (const way of [1, -1]) expect(beltRun(path, (way * length) / 20, belt).unmatched).toBe(0);
    });
  }
});
