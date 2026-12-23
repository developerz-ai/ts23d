import { describe, expect, test } from 'bun:test';
import { dmath, type Mesh, MeshBuilder } from '@developerz.ai/ts23d';
import { add, cross, dot, mul, norm, sub, type V } from '../kit.ts';
import { type ClothSpec, clothPatch, faceOf } from './cloth.ts';
import { seams } from './cloth-checks.ts';
import { openEdge } from './creases.ts';
import { reach } from './dressed.ts';
import type { Form } from './form.ts';
import { poking } from './worn-checks.ts';

/** A drum 0.2 m across and 0.2 m high as a form: t runs down it. */
const R = 0.1;
const at = (a: number, t: number): V => [R * dmath.cos(a), R * dmath.sin(a), 0.2 * (1 - t)];
const normal = (a: number): V => [dmath.cos(a), dmath.sin(a), 0];
const drum: Form = {
  at,
  normal,
  off: (a, t, off) => add(at(a, t), mul(normal(a), off)),
  locate: (p) => ({
    a: dmath.atan2(p[1], p[0]),
    t: 1 - p[2] / 0.2,
    out: dmath.hypot(p[0], p[1]) - R,
  }),
  axis: [0, 0],
  length: () => 0.2,
  field: (p) => dmath.hypot(p[0], p[1]) - R,
};
const LIFT = 0.004;
const spec: ClothSpec = {
  top: () => 0.2,
  bottom: () => 0.8,
  lift: LIFT,
  thick: 0.003,
  color: () => [0.5, 0.5, 0.5],
  size: [96, 16],
};

const point = (m: Mesh, i: number): V => [
  m.positions[i * 3] ?? 0,
  m.positions[i * 3 + 1] ?? 0,
  m.positions[i * 3 + 2] ?? 0,
];
/** How deep the wall under the edge at height `z` goes, from the cloth's face inward, metres. */
const wall = (m: Mesh, z: number): number => {
  const r: number[] = [];
  for (let i = 0; i < m.positions.length / 3; i++) {
    const p = point(m, i);
    if (Math.abs(p[2] - z) < 0.004) r.push(dmath.hypot(p[0], p[1]));
  }
  return Math.max(...r) - Math.min(...r);
};

describe('a piece of cloth on the form', () => {
  test('its hem has a wall: cloth is as thick as it says at every free edge', () => {
    // A bare sheet has none: this is what paint on skin measures.
    const sheet = clothPatch(drum, { ...spec, thick: 0, tuck: 0 });
    expect(wall(sheet, 0.16)).toBeLessThan(1e-4);
    const m = clothPatch(drum, spec);
    expect(wall(m, 0.16)).toBeGreaterThan(spec.thick);
    expect(wall(m, 0.04)).toBeGreaterThan(spec.thick);
  });

  test('its edges are the lines it was cut on (D477, D616), not the steps of a cell', () => {
    // A neckline that dips 4 cm in front, on the near grid and on a far one.
    const top = (a: number): number => 0.2 + 0.1 * (1 + dmath.cos(a));
    for (const size of [
      [96, 16],
      [24, 4],
    ] as const) {
      const m = clothPatch(drum, { ...spec, top, size });
      for (let k = 0; k < size[0]; k++) {
        const a = -Math.PI + (2 * Math.PI * k) / size[0];
        let high = -1;
        for (let i = 0; i < m.positions.length / 3; i++) {
          const p = point(m, i);
          if (p[0] * dmath.cos(a) + p[1] * dmath.sin(a) > 0.9995 * dmath.hypot(p[0], p[1]))
            high = Math.max(high, p[2]);
        }
        // (The hem rolls its own thickness past the line.)
        expect(Math.abs(high - 0.2 * (1 - top(a)))).toBeLessThan(spec.thick + 0.0015);
      }
    }
  });

  test('its faces look outward', () => {
    const m = clothPatch(drum, spec);
    let [out, all] = [0, 0];
    for (let t = 0; t < m.indices.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => point(m, m.indices[t + k] ?? 0));
      if (!a || !b || !c) continue;
      const [u, v] = [sub(b, a), sub(c, a)];
      const n: V = [
        u[1] * v[2] - u[2] * v[1],
        u[2] * v[0] - u[0] * v[2],
        u[0] * v[1] - u[1] * v[0],
      ];
      const mid: V = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, 0];
      if (dmath.hypot(mid[0], mid[1]) < R + LIFT - 1e-4) continue;
      all++;
      if (dot(n, mid) > 0) out++;
    }
    expect(all).toBeGreaterThan(2000);
    expect(out / all).toBeGreaterThan(0.98);
  });

  test('a grid too coarse for its folds keeps them down (they dent through what lies under)', () => {
    const relief = (a: number): number => 0.008 * dmath.sin(a * 40);
    const reach = (size: readonly [number, number]): number => {
      const m = clothPatch(drum, { ...spec, relief, size });
      let low = 1;
      for (let i = 0; i < m.positions.length / 3; i++) {
        const p = point(m, i);
        if (p[2] < 0.13 && p[2] > 0.07) low = Math.min(low, dmath.hypot(p[0], p[1]));
      }
      return low - R;
    };
    expect(reach([192, 20])).toBeLessThan(0);
    expect(reach([24, 6])).toBeGreaterThan(0.0015);
  });

  test('a trim lies on the cloth it is sewn to, on a grid too coarse for its folds as on a fine one', () => {
    const relief = (a: number): number => 0.008 * dmath.sin(a * 6);
    for (const size of [
      [24, 8],
      [96, 16],
    ] as const) {
      const c: ClothSpec = { ...spec, relief, size };
      const m = clothPatch(drum, c);
      const on = faceOf(drum, c);
      // Between the grid's lines the cloth is flat and the trim's line is not: by the bow of one cell
      // round the drum and of its folds (0.9 and 0.6 mm at 24 columns, where no small fitting is made).
      let bow = 0;
      for (let k = 0; k < 97; k++) {
        const [a, t] = [(k / 97) * 2 * Math.PI, 0.35 + (0.3 * (k % 7)) / 7];
        const { p } = on(a, t);
        const n = normal(a);
        const down = reach(m, add(p, mul(n, 0.02)), mul(n, -1));
        bow = Math.max(bow, Math.abs(down - 0.02));
      }
      expect([size[0], bow < (size[0] === 24 ? 0.0016 : 0.0003)]).toEqual([size[0], true]);
      let [seen, off] = [0, 0];
      for (let i = 0; i < m.positions.length / 3; i++) {
        const p = point(m, i);
        // (The face's own vertices: a hem's stand lower, or past the edge.)
        if (p[2] < 0.045 || p[2] > 0.155) continue;
        const q = drum.locate(p);
        off = Math.max(off, dmath.norm(sub(on(q.a, q.t).p, p)));
        seen++;
      }
      expect(seen).toBeGreaterThan(100);
      expect([size[0], off < 1e-6]).toEqual([size[0], true]);
    }
  });

  test('a row of stitches is a seam, a clump of as many is not', () => {
    const shirt = { mesh: clothPatch(drum, spec) };
    const row = (step: number): { mesh: Mesh } => {
      const b = new MeshBuilder();
      const [n, side]: [V, V] = [normal(1), [-dmath.sin(1), dmath.cos(1), 0]];
      for (let i = 0; i < 10; i++) {
        const mid = drum.off(1, 0.5 + (step * (i - 4.5)) / 0.2, LIFT + 0.0005);
        const [a = 0, c = 0, d = 0, e = 0] = (
          [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
          ] as const
        ).map(([u, v]) =>
          b.vertex({
            p: add(add(mid, mul(side, 0.0003 * u)), [0, 0, 0.0025 * v]),
            n,
            uv: [0, 0],
            color: [1, 1, 1],
          }),
        );
        b.quad(a, c, d, e);
      }
      return { mesh: b.build() };
    };
    expect(seams([shirt, row(0.0085)], drum)).toBe(1);
    expect(seams([shirt, row(0.002)], drum)).toBe(0);
  });

  test('skin through it is seen however far it comes (D61): a hand out is worse than a finger', () => {
    const shirt = clothPatch(drum, spec);
    const skin = (off: number): Mesh => ({
      ...shirt,
      positions: new Float32Array(drum.off(1, 0.5, off)),
    });
    for (const off of [0.006, 0.017, 0.03])
      expect([off, poking(skin(off), shirt, drum).length]).toEqual([off, 1]);
    // Under the cloth, and on the form itself, it is hidden.
    for (const off of [0, 0.003]) expect([off, poking(skin(off), shirt, drum)]).toEqual([off, []]);
  });

  test('one side edge given is an open piece: it ends there and at the back, with no face across', () => {
    const half = clothPatch(drum, { ...spec, from: () => 0 });
    const longest = (m: Mesh): number => {
      let most = 0;
      for (let t = 0; t < m.indices.length; t++) {
        const next = m.indices[t % 3 === 2 ? t - 2 : t + 1] ?? 0;
        most = Math.max(most, dmath.norm(sub(point(m, m.indices[t] ?? 0), point(m, next))));
      }
      return most;
    };
    // Welded shut, its last column ran to its first straight through the drum, 20 cm.
    expect(longest(half)).toBeLessThan(0.02);
    // Hemmed down both sides: free edges at mid height in front and behind, none in a closed ring.
    const sides = (m: Mesh): number[] =>
      openEdge(m, 0.004)
        .filter((p) => Math.abs(p[2] - 0.1) < 0.01)
        .map((p) => Math.sign(p[0]));
    expect(sides(clothPatch(drum, spec))).toEqual([]);
    expect(new Set(sides(half))).toEqual(new Set([1, -1]));
  });

  test('a fold is as smooth on one side as on the other: quads split along the fold', () => {
    // One ridge slanting left, and its mirror image.
    const ridge =
      (side: number) =>
      (a: number, t: number): number => {
        const x = (a * side - 0.3 - 1.2 * (t - 0.5)) / 0.12;
        return Math.abs(x) < 1 ? 0.004 * dmath.pow(1 - x * x, 2) : 0;
      };
    const bend = (side: number): number => {
      const m = clothPatch(drum, { ...spec, relief: ridge(side), size: [120, 14] });
      const edges = new Map<string, V[]>();
      for (let t = 0; t < m.indices.length; t += 3) {
        const v = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
        const [a, b, c] = v.map((i) => point(m, i));
        if (!a || !b || !c) continue;
        // (The outer face only, away from the hems.)
        if (dmath.hypot(a[0], a[1]) < R + LIFT - 1e-6 || a[2] > 0.14 || a[2] < 0.06) continue;
        const n = norm(cross(sub(b, a), sub(c, a)));
        for (let e = 0; e < 3; e++) {
          const k = [v[e] ?? 0, v[(e + 1) % 3] ?? 0].sort((x, y) => x - y).join('|');
          edges.set(k, [...(edges.get(k) ?? []), n]);
        }
      }
      const turns = [...edges.values()].map(([n, o]) => (n && o ? 1 - dot(n, o) : 0));
      return Math.max(...turns);
    };
    expect(bend(1) / bend(-1)).toBeGreaterThan(0.8);
    expect(bend(1) / bend(-1)).toBeLessThan(1.25);
  });
});
