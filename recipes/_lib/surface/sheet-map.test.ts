// Cutting a surface along the sheet's rows must not lose any of it, and far LODs may enlarge the
// texture but not smear it. A cut exactly through a corner once left a hole along a sword's fuller,
// and enlarging one way only smeared the bark round a log.

import { describe, expect, it } from 'bun:test';
import {
  createRng,
  dmath,
  type Mesh,
  MeshBuilder,
  stripRect,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { farLogs } from '../../walker_mech/far.ts';
import { BARK } from '../../walker_mech/materials.ts';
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

/** The row of `board` triangle `t` (its first index) is painted with, −1 when it lies on none. */
function rowOf(m: Mesh, t: number, board: Board): number {
  const v = [0, 1, 2].map((k) => m.uvs[(m.indices[t + k] ?? 0) * 2 + 1] ?? 0);
  return board.rows.findIndex((id) => {
    const r = stripRect(id);
    return v.every((x) => x > r.v0 && x < r.v1);
  });
}
const rowsOf = (m: Mesh, board: Board): number[] => [
  ...new Set(Array.from({ length: m.indices.length / 3 }, (_, t) => rowOf(m, t * 3, board))),
];

/** World metres to a painted metre along and across `board`, for every triangle that faces sideways
 *  off the X axis. Each must lie on the board and cover some of it. */
function stretchRound(m: Mesh, board: Board): Vec2[] {
  const out: Vec2[] = [];
  for (let t = 0; t < m.indices.length; t += 3) {
    const at = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
    const x = at.map((i) => [0, 1, 2].map((c) => m.positions[i * 3 + c] ?? 0));
    const edge = (k: number): number[] => (x[k] ?? []).map((q, c) => q - (x[0]?.[c] ?? 0));
    const [e, f] = [edge(1), edge(2)];
    const [ex = 0, ey = 0, ez = 0] = e;
    const [fx = 0, fy = 0, fz = 0] = f;
    const n = [ey * fz - ez * fy, ez * fx - ex * fz, ex * fy - ey * fx];
    if (Math.abs(n[0] ?? 0) > 0.5 * dmath.norm(n)) continue;
    const row = rowOf(m, t, board);
    expect(row, `triangle ${t / 3} is on the board`).toBeGreaterThanOrEqual(0);
    const r = stripRect(board.rows[row] ?? 'plain');
    const uv = at.map((i) => [
      ((m.uvs[i * 2] ?? 0) / (r.u1 - r.u0)) * r.metres,
      ((m.uvs[i * 2 + 1] ?? 0) / (r.v1 - r.v0) / (1 - 2 * MARGIN)) * board.band,
    ]);
    const go = (k: number, c: number): number => (uv[k]?.[c] ?? 0) - (uv[0]?.[c] ?? 0);
    const [a1, b1, a2, b2] = [go(1, 0), go(1, 1), go(2, 0), go(2, 1)];
    const det = a1 * b2 - a2 * b1;
    expect(Math.abs(det), `triangle ${t / 3} covers some of it`).toBeGreaterThan(1e-9);
    const length = (k1: number, k2: number): number =>
      dmath.norm(e.map((q, c) => (k1 * q + k2 * (f[c] ?? 0)) / det));
    out.push([length(b2, -b1), length(-a2, a1)]);
  }
  return out;
}

const range = (m: Mesh, k: number): number => {
  const vs = Array.from({ length: m.uvs.length / 2 }, (_, i) => m.uvs[i * 2 + k] ?? 0);
  return Math.max(...vs) - Math.min(...vs);
};

describe('cutToBoard', () => {
  it('keeps the whole surface when an edge lies on a row border, whatever the rounding', () => {
    for (const by of [0.0255, 0.0085 * 3, 0.0085 + 0.017, 0.0255 - 1e-9, 0.0255 + 1e-9])
      expect(area(cutToBoard(wall(0, 0.0021), FINE, lifted(by)))).toBeCloseTo(0.3 * 0.0021, 9);
    // On a wide row (0.4 m) a face a fifth of a micron under the border is on it, not lost between two.
    const under = (p: Vec3): Vec2 => [p[0], 0.4 - 2e-7 + p[1] * 1e-6];
    expect(area(cutToBoard(wall(0, 0.1), COARSE, under, [1, 4]))).toBeCloseTo(0.03, 8);
  });

  it('puts on every row it crosses the whole piece that lies there', () => {
    const m = cutToBoard(wall(-0.02, 0.021), FINE, lifted(0.0255));
    const y = (i: number): number => (m.positions[(m.indices[i] ?? 0) * 3 + 1] ?? 0) + 0.0255;
    const got = [0, 0, 0, 0, 0, 0];
    for (let t = 0; t < m.indices.length; t += 3) {
      const row = Math.floor((y(t) + y(t + 1) + y(t + 2)) / 3 / FINE.band);
      got[row] = (got[row] ?? 0) + area({ ...m, indices: m.indices.slice(t, t + 3) });
    }
    // The wall runs from 5.5 to 46.5 mm of the board: a part of the first row and of the last.
    [0.003, 0.0085, 0.0085, 0.0085, 0.0085, 0.004].forEach((tall, row) => {
      expect(got[row], `row ${row}`).toBeCloseTo(0.3 * tall, 8);
    });
  });

  it('gives a face that lies along a border to the one row it is in', () => {
    // A tenth of a micron high, just under 0.4 m, where the first of these wide rows ends.
    const under = cutToBoard(wall(0, 0.1), COARSE, (p) => [p[0], 0.4 - 2e-7 + p[1] * 1e-6], [1, 4]);
    expect(area(under)).toBeCloseTo(0.03, 8);
    expect(rowsOf(under, COARSE)).toEqual([0]);
    // The same over a border of a narrow board: once on both rows, one painted over the other.
    const over = cutToBoard(wall(0, 0.1), FINE, (p) => [p[0], 0.0085 - 5e-8 + p[1] * 1e-6]);
    expect(area(over)).toBeCloseTo(0.03, 8);
    expect(over.indices.length / 3).toBe(2);
  });

  it('paints every point of a face once, on the row it lies in, however near a border', () => {
    const rng = createRng(7);
    const wrong: string[] = [];
    for (let n = 0; n < 10_000; n++) {
      const band = [0.0085, 0.1, 0.4, 2][n % 4] ?? 1;
      // What counts as on the border; faces from thinner than that to two and a half rows high.
      const hair = Math.max(1e-7, 1e-6 * band);
      const from = rng.int(-3, 3) * band + rng.range(-3, 3) * hair;
      const tall =
        (rng.pick([2 * hair * rng.next(), 1e-3 * band, band, 2.5 * band]) ?? 0) *
        (n % 8 < 4 ? 1 : -1);
      const tip = rng.next();
      const b = new MeshBuilder();
      const at = (x: number, y: number): number =>
        b.vertex({ p: [x, y, 0], n: [0, 0, 1], uv: [0, 0], color: [1, 1, 1] });
      b.tri(at(0, 0), at(1, 0), at(tip, 1));
      const board = { rows: FINE.rows, band };
      const m = cutToBoard(b.build(), board, (p) => [p[0], from + p[1] * tall]);
      const [u, y] = [rng.range(0.05, 0.45), rng.range(0.05, 0.45)];
      const x = u + y * tip;
      const owners: number[] = [];
      for (let t = 0; t < m.indices.length; t += 3) {
        const q = [0, 1, 2, 0].map((k) => (m.indices[t + k] ?? 0) * 3);
        const turn = [0, 1, 2].map((k) => {
          const [i, j] = [q[k] ?? 0, q[k + 1] ?? 0];
          const [ix, iy] = [m.positions[i] ?? 0, m.positions[i + 1] ?? 0];
          const [jx, jy] = [m.positions[j] ?? 0, m.positions[j + 1] ?? 0];
          return (jx - ix) * (y - iy) - (jy - iy) * (x - ix);
        });
        if (Math.min(...turn) > 0) owners.push(rowOf(m, t, board));
      }
      const row = (v: number): number => Math.floor((from + v * tall) / band);
      const near = Math.abs((from + y * tall) / band - Math.round((from + y * tall) / band));
      const sure = row(0) === row(1) || near * band > 1.5 * hair;
      const want = ((row(y) % 3) + 3) % 3;
      if (Math.abs(area(m) - 0.5) > 1e-4 || owners.length !== 1 || (sure && owners[0] !== want))
        wrong.push(`band ${band} from ${from} tall ${tall}: area ${area(m)}, rows ${owners}`);
    }
    expect(wrong).toEqual([]);
  });

  it('puts on every row it crosses the whole piece that lies there', () => {
    const m = cutToBoard(wall(-0.02, 0.021), FINE, lifted(0.0255));
    const y = (i: number): number => (m.positions[(m.indices[i] ?? 0) * 3 + 1] ?? 0) + 0.0255;
    const got = [0, 0, 0, 0, 0, 0];
    for (let t = 0; t < m.indices.length; t += 3) {
      const row = Math.floor((y(t) + y(t + 1) + y(t + 2)) / 3 / FINE.band);
      got[row] = (got[row] ?? 0) + area({ ...m, indices: m.indices.slice(t, t + 3) });
    }
    // The wall runs from 5.5 to 46.5 mm of the board: a part of the first row and of the last.
    [0.003, 0.0085, 0.0085, 0.0085, 0.0085, 0.004].forEach((tall, row) => {
      expect(got[row], `row ${row}`).toBeCloseTo(0.3 * tall, 8);
    });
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

  // The case that was wrong: the logs in the walker's grapple, their bark smeared round them (D686).
  it('leaves the bark on the far logs of the walker as long as it is wide', () => {
    const bark = stretchRound(farLogs(), BARK);
    expect(bark.length).toBeGreaterThan(20);
    for (const [along, across] of bark) expect(across / along).toBeWithin(0.95, 1.5);
  });

  it('can keep the scale along the board, for marks painted at their own place', () => {
    const near = cutToBoard(wall(0.01, 0.09), COARSE, lifted(0));
    const far = cutToBoard(wall(0.01, 0.09), COARSE, lifted(0), [1, 4]);
    expect(range(far, 0)).toBeCloseTo(range(near, 0), 6);
  });
});
