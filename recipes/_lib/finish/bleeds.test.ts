// Rust that has no edge. Failure first (D1434): runs were slivers of one rust colour with a texture of their own,
// laid on the wall, and read as stickers.
import { describe, expect, it } from 'bun:test';
import { box, createRng, dmath, lathe, type Mesh, merge, type Vec3 } from '@developerz.ai/ts23d';
import { type Bleed, bleeding } from './bleeds.ts';

const PAINT: Vec3 = [0.4, 0.5, 0.6];
const RUST: Vec3 = [0.1, 0.03, 0.01];
const at = (a: Float32Array, v: number): Vec3 => [
  a[v * 3] ?? 0,
  a[v * 3 + 1] ?? 0,
  a[v * 3 + 2] ?? 0,
];
/** Two boards of a wall, and a shelf of the same paint 20 cm in front of it. */
const wall = merge([
  box({ size: [2, 0.1, 1], at: [0, 0.05, 0], color: PAINT, strip: 'wood_weathered' }),
  box({ size: [2, 0.1, 1], at: [0, 0.05, 1], color: PAINT, strip: 'wood_weathered' }),
  box({ size: [2, 0.05, 1], at: [0, -0.2, 1], color: PAINT, strip: 'wood_weathered' }),
]);
const run: Bleed = { at: [0, 0, 1.8], out: [0, -1, 0], width: 0.2, long: 1.5 };
const vertices = (m: Mesh): { p: Vec3; c: Vec3 }[] =>
  Array.from({ length: m.positions.length / 3 }, (_, v) => ({
    p: at(m.positions, v),
    c: at(m.colors, v),
  }));

describe('a run of rust', () => {
  const m = bleeding(wall, [run], RUST, createRng(5));
  const all = vertices(m);

  it('lies on the wall it runs down, a hair proud, and on nothing before it', () => {
    expect(all.length).toBeGreaterThan(10);
    const foot = Math.min(...all.map(({ p }) => p[2])) + 1e-6;
    for (const { p } of all) {
      // (Its foot alone is let into the wall: it holds on by it.)
      expect(p[1]).toBeCloseTo(p[2] < foot ? 0.001 : -0.003, 5);
      expect(p[2]).toBeWithin(0.299, 1.801);
    }
  });

  it('is the wall at its rim and at its foot, and rust in the middle of its head', () => {
    for (const z of [1.8, 1.0]) {
      const row = all.filter(({ p }) => Math.abs(p[2] - z) < 1e-6).sort((a, b) => a.p[0] - b.p[0]);
      expect(row.length).toBeGreaterThan(2);
      for (const end of [row[0], row[row.length - 1]])
        expect(Math.abs((end?.c[0] ?? 0) - PAINT[0])).toBeLessThan(0.01);
      expect(Math.min(...row.map(({ c }) => c[0]))).toBeLessThan(z > 1.5 ? 0.16 : 0.3);
    }
    const low = Math.min(...all.map(({ p }) => p[2]));
    for (const { p, c } of all)
      if (p[2] < low + 1e-6) expect(Math.abs(c[0] - PAINT[0])).toBeLessThan(0.01);
  });

  it('keeps the texture of the wall: every corner has the UV the wall has there', () => {
    const board = box({
      size: [2, 0.1, 1],
      at: [0, 0.05, 1],
      color: PAINT,
      strip: 'wood_weathered',
    });
    const short = bleeding(board, [{ ...run, long: 0.7 }], RUST, createRng(5));
    // On one flat face U and V are straight functions of the place: taken from the face's own corners.
    const [a, b, c] = [0, 1, 2]
      .map((k) => {
        for (let t = 0; t < board.indices.length; t += 3)
          if (Math.abs((board.normals[(board.indices[t] ?? 0) * 3 + 1] ?? 0) + 1) < 1e-6)
            return board.indices[t + k] ?? 0;
        return 0;
      })
      .map((v) => ({
        p: at(board.positions, v),
        u: board.uvs[v * 2] ?? 0,
        w: board.uvs[v * 2 + 1] ?? 0,
      }));
    if (!a || !b || !c) throw new Error('no face');
    const [bx, bz, cx, cz] = [b.p[0] - a.p[0], b.p[2] - a.p[2], c.p[0] - a.p[0], c.p[2] - a.p[2]];
    const det = bx * cz - bz * cx;
    for (let v = 0; v < short.positions.length / 3; v++) {
      const p = at(short.positions, v);
      const [x, z] = [p[0] - a.p[0], p[2] - a.p[2]];
      const [i, j] = [(x * cz - z * cx) / det, (bx * z - bz * x) / det];
      expect(short.uvs[v * 2] ?? 0).toBeCloseTo(a.u + i * (b.u - a.u) + j * (c.u - a.u), 4);
      expect(short.uvs[v * 2 + 1] ?? 0).toBeCloseTo(a.w + i * (b.w - a.w) + j * (c.w - a.w), 4);
    }
  });

  it('follows a round post', () => {
    const post = lathe({
      profile: [
        [0.1, 0],
        [0.1, 2],
      ],
      segments: 16,
      color: PAINT,
    });
    const on = bleeding(
      post,
      [{ at: [0.1, 0, 1.8], out: [1, 0, 0], width: 0.12, long: 1 }],
      RUST,
      createRng(2),
    );
    const got = vertices(on);
    expect(got.length).toBeGreaterThan(8);
    // (Sixteen flats, the foot a millimetre in one.)
    for (const { p } of got) expect(dmath.hypot(p[0], p[1])).toBeWithin(0.097, 0.1035);
  });
});
