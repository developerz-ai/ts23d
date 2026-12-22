// Panels with thickness: a panel may taper to a point and still turn its edge properly.

import { describe, expect, it } from 'bun:test';
import { dmath, type Vec3 } from '@developerz.ai/ts23d';
import { skin } from './grid.ts';

describe('skin', () => {
  it('gives the flange unit normals where the panel tapers to a point', () => {
    // Two rows that meet at their first column: there the edge has no way inward.
    const rows: Vec3[][] = [
      [0, 0.5, 1].map((x): Vec3 => [x, 0, 0]),
      [0, 0.5, 1].map((x): Vec3 => [x, x * 0.3, 0]),
    ];
    const up = rows.map((r) => r.map((): Vec3 => [0, 0, 1]));
    const m = skin(rows, up, { color: [1, 1, 1], thickness: 0.01 });
    for (const v of m.indices) {
      const n: Vec3 = [m.normals[v * 3] ?? 0, m.normals[v * 3 + 1] ?? 0, m.normals[v * 3 + 2] ?? 0];
      expect(dmath.norm(n)).toBeCloseTo(1, 5);
    }
  });
});
