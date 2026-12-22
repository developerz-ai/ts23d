// Cutting a surface along the sheet's rows must not lose any of it, and far LODs may enlarge the
// texture but not smear it. A cut exactly through a corner once left a hole along a sword's fuller,
// and enlarging one way only smeared the bark round a log.

import { describe, expect, it } from 'bun:test';
import { type Mesh, MeshBuilder, stripRect, type Vec2, type Vec3 } from '@developerz.ai/ts23d';
import { type Board, cutToBoard, MARGIN } from './sheet-map.ts';

const FINE: Board = { rows: ['steel_painted', 'leather', 'oak'], band: 0.0085 };
const COARSE: Board = { rows: ['steel_painted', 'leather', 'oak'], band: 0.1 };

/** A flat wall, 0.3 m along the board and `y0` to `y1` across it. */
function wall(y0: number, y1: number): Mesh {
  const b = new MeshBuilder();
  const at = (x: number, y: number): number =>
    b.vertex({ p: [x, y, 0], n: [0, 0, 1], uv: [0, 0], color: [1, 1, 1] });
  const [a, c, d, e] = [at(0, y0), at(0.3, y0), at(0.3, y1), at(0, y1)];
  b.tri(a, c, d);
  b.tri(a, d, e);
  return b.build();
}

const lifted =
  (by: number) =>
  (p: Vec3): Vec2 => [p[0], p[1] + by];

const area = (m: Mesh): number => {
  let sum = 0;
  const at = (t: number, axis: number): number => m.positions[(m.indices[t] ?? 0) * 3 + axis] ?? 0;
  for (let t = 0; t < m.indices.length; t += 3)
    sum +=
      Math.abs(
        (at(t + 1, 0) - at(t, 0)) * (at(t + 2, 1) - at(t, 1)) -
          (at(t + 1, 1) - at(t, 1)) * (at(t + 2, 0) - at(t, 0)),
      ) / 2;
  return sum;
};

const range = (m: Mesh, k: number): number => {
  const vs = Array.from({ length: m.uvs.length / 2 }, (_, i) => m.uvs[i * 2 + k] ?? 0);
  return Math.max(...vs) - Math.min(...vs);
};

describe('cutToBoard', () => {
  it('keeps the whole surface when an edge lies on a row border, whatever the rounding', () => {
    for (const by of [0.0255, 0.0085 * 3, 0.0085 + 0.017, 0.0255 - 1e-9, 0.0255 + 1e-9])
      expect(area(cutToBoard(wall(0, 0.0021), FINE, lifted(by)))).toBeCloseTo(0.3 * 0.0021, 9);
  });

  it('stays inside the painted part of every row it crosses', () => {
    const m = cutToBoard(wall(-0.02, 0.021), FINE, lifted(0.0255));
    const inside = (v: number): boolean =>
      FINE.rows.some((id) => {
        const r = stripRect(id);
        const pad = MARGIN * (r.v1 - r.v0) - 1e-6;
        return v >= r.v0 + pad && v <= r.v1 - pad;
      });
    for (let i = 1; i < m.uvs.length; i += 2) expect(inside(m.uvs[i] ?? 0)).toBe(true);
  });

  it('enlarges the texture both ways alike for a far LOD', () => {
    const near = cutToBoard(wall(0.01, 0.09), COARSE, lifted(0));
    const far = cutToBoard(wall(0.01, 0.09), COARSE, lifted(0), [4, 4]);
    expect(range(near, 0) / range(far, 0)).toBeCloseTo(4, 4);
    expect(range(near, 1) / range(far, 1)).toBeCloseTo(4, 4);
  });

  it('can keep the scale along the board, for marks painted at their own place', () => {
    const near = cutToBoard(wall(0.01, 0.09), COARSE, lifted(0));
    const far = cutToBoard(wall(0.01, 0.09), COARSE, lifted(0), [1, 4]);
    expect(range(far, 0)).toBeCloseTo(range(near, 0), 6);
  });
});
