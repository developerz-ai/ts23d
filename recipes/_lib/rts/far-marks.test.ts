// The far units' marks: painted faces, faces left off, the belt and the peak. Failure first: the belt as
// one sheet faced one way all round, so half of it looked inward.

import { describe, expect, it } from 'bun:test';
import { box, cross, dot, type Mesh, stripRect, sub, type Vec3 } from '@developerz.ai/ts23d';
import { clearance } from './clearance.ts';
import { CORNER, farBelt, farCloth, marked, peak, without } from './far-marks.ts';
import { flatOf, limb, type Station, st } from './limb.ts';

const RED: Vec3 = [1, 0, 0];
const cube = box({ size: [1, 1, 1], color: [0.2, 0.2, 0.2] });
/** Each triangle's centre and its unscaled normal by winding. */
const faces = (m: Mesh): { at: Vec3; n: Vec3; red: boolean }[] =>
  Array.from({ length: m.indices.length / 3 }, (_, t) => {
    const v = [0, 1, 2].map((k) => m.indices[t * 3 + k] ?? 0);
    const p = v.map(
      (i): Vec3 => [
        m.positions[i * 3] ?? 0,
        m.positions[i * 3 + 1] ?? 0,
        m.positions[i * 3 + 2] ?? 0,
      ],
    );
    const [a, b, c] = [p[0] ?? [0, 0, 0], p[1] ?? [0, 0, 0], p[2] ?? [0, 0, 0]] as [
      Vec3,
      Vec3,
      Vec3,
    ];
    return {
      at: [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3],
      n: cross(sub(b, a), sub(c, a)),
      red: v.every((i) => m.colors[i * 3] === 1 && m.colors[i * 3 + 1] === 0),
    };
  });

describe('far marks', () => {
  it('paints the faces that look one way, and no other', () => {
    const seen = faces(marked(cube, RED, ({ n }) => n[0] > 0.9));
    expect(seen.length).toBe(12);
    for (const f of seen) expect(f.red).toBe(f.at[0] > 0.4);
  });

  it('leaves off the faces nobody sees', () => {
    const left = faces(without(cube, ({ n }) => n[2] < -0.9));
    expect(left.length).toBe(10);
    expect(left.some((f) => f.at[2] < -0.4)).toBe(false);
  });

  it('turns every face of the belt and of a peak outward', () => {
    const trunk = {
      stations: [st([0, 0, 0], 0.1, 0.1, 0.15), st([0, 0, 0.4], 0.1, 0.1, 0.15)],
      outside: [0, 1, 0] as Vec3,
      flat: flatOf(6),
    };
    const belt = faces(farBelt(trunk, 0.1, 0.15, 0.01, RED));
    expect(belt.length).toBe(12);
    for (const f of belt) expect(dot(f.n, [f.at[0], f.at[1], 0])).toBeGreaterThan(0);
    const lamp = faces(
      peak(
        [
          [-1, -1, 0],
          [1, -1, 0],
          [1, 1, 0],
          [-1, 1, 0],
        ],
        [0, 0, 1],
        RED,
      ),
    );
    expect(lamp.length).toBe(4);
    for (const f of lamp) expect(dot(f.n, [f.at[0], f.at[1], 0])).toBeGreaterThan(0);
  });

  it('keeps to its strip whichever end its rows are given from', () => {
    const { v0, v1 } = stripRect('plain');
    const stations = [0, 0.9].map((z) => st([0, 0, z], 0.15, 0.14, 0.2, { sq: 0.3 }));
    for (const rows of [
      [0.05, 0.4, 0.8],
      [0.8, 0.4, 0.05],
    ]) {
      const { uvs } = farCloth({
        on: { stations, outside: [0, 1, 0], flat: flatOf(6) },
        sides: 6,
        rows: rows.map((along) => ({ along, angles: [-CORNER, CORNER] })),
        lift: 0.01,
        color: RED,
      });
      const v = uvs.filter((_, i) => i % 2 === 1);
      expect(Math.min(...v)).toBeGreaterThan(v0);
      expect(Math.max(...v)).toBeLessThan(v1);
    }
  });

  it('lays cloth on the flats of the body as it is drawn, as proud all over as it says', () => {
    const wide = st([0, 0, 0], 0.15, 0.14, 0.2, { sq: 0.3 });
    const off = (top: Station): number => {
      const stations = [wide, top];
      const cloth = farCloth({
        on: { stations, outside: [0, 1, 0], flat: flatOf(6) },
        sides: 6,
        // (A hair inside the body's ends: on them there is nothing behind it to stand off.)
        rows: [0.002, 0.298].map((along) => ({ along, angles: [-0.7, -CORNER, CORNER, 0.7] })),
        lift: 0.01,
        color: RED,
      });
      const { least, looked } = clearance(
        cloth,
        [limb({ lod: 2, stations, segments: 6, color: RED })],
        1,
      );
      expect(looked).toBeGreaterThan(100);
      return least;
    };
    expect(off({ ...wide, at: [0, 0, 0.3] })).toBeGreaterThan(0.0099);
    // On a body that narrows, cloth and body halve their twisted quads along different diagonals.
    expect(off(st([0.01, 0, 0.3], 0.1, 0.12, 0.16, { sq: 0.2 }))).toBeGreaterThan(0.007);
  });
});
