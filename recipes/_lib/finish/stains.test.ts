// A stain has no edge: along its rim it is the wall. Failure first: rust, moss and mud lay on doors, walls
// and crates as rectangles of one colour, ruled along every edge.

import { describe, expect, it } from 'bun:test';
import { box, type Mesh, type Vec3 } from '@developerz.ai/ts23d';
import { chippedEdge, flake, footStain, moved, run, stainOn, wallOf } from './stains.ts';

const GREY: Vec3 = [0.5, 0.5, 0.5];
const RUST: Vec3 = [0.3, 0.1, 0];
const wall = wallOf({ x: 1, side: 1, w: 1, h: 2 }, 'concrete', GREY);
const plain = (m: Mesh, v: number): boolean =>
  [0, 1, 2].every((k) => Math.abs((m.colors[v * 3 + k] ?? 0) - 0.5) < 1e-6);
const stained = (m: Mesh): number[] =>
  Array.from({ length: m.positions.length / 3 }, (_, v) => v).filter((v) => !plain(m, v));

describe('a stain', () => {
  it('up from the foot is the bare wall along its top', () => {
    const m = footStain(wall, 1, [0.2, 0.1, 0.3], [0, 0, 0], [0.1, 0.1, 0.1]);
    for (const [v, top] of [
      [6, 0.2],
      [7, 0.1],
      [8, 0.3],
    ] as const)
      expect(m.positions[v * 3 + 2]).toBeCloseTo(top, 5);
    expect(stained(m)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('of too few points says so: its corners were NaN, and the part it lay on was gone', () => {
    expect(() => footStain(wall, 1, [0.3], RUST, RUST)).toThrow('1 given, at least 2');
    expect(() => flake(wall, [], RUST)).toThrow('0 given, at least 3');
    const edge = { along: 0, into: 1, from: 0, to: 1, deep: [0.01], rim: 0.002 } as const;
    expect(() => chippedEdge(wall, edge, RUST, GREY)).toThrow('1 given, at least 2');
  });

  it('that runs down is the bare wall at both sides and its foot, and rust where it starts', () => {
    const m = run(wall, { along: 0, up: 1, w: 0.1, len: 0.5 }, RUST);
    expect(stained(m)).toEqual([4, 7]);
    expect(m.positions[7 * 3 + 2]).toBeCloseTo(1, 5);
  });

  it('looks out of the wall as a flake and along either arris', () => {
    const up = (m: Mesh): number[] =>
      Array.from({ length: m.indices.length / 3 }, (_, t) => {
        const [a = [], b = [], c = []] = [0, 1, 2].map((k) => {
          const v = (m.indices[t * 3 + k] ?? 0) * 3;
          return [m.positions[v + 1] ?? 0, m.positions[v + 2] ?? 0];
        });
        return Math.sign(
          ((b[0] ?? 0) - (a[0] ?? 0)) * ((c[1] ?? 0) - (a[1] ?? 0)) -
            ((b[1] ?? 0) - (a[1] ?? 0)) * ((c[0] ?? 0) - (a[0] ?? 0)),
        );
      });
    const chip = flake(
      wall,
      [
        [0.1, 1],
        [0.13, 1.02],
        [0.11, 1.05],
      ],
      RUST,
    );
    const edge = (into: 1 | -1): Mesh =>
      chippedEdge(
        wall,
        { along: -into * 0.5, into, from: 0.8, to: 1.2, deep: [0.01, 0.02, 0.01], rim: 0.002 },
        RUST,
        GREY,
      );
    for (const m of [chip, edge(1), edge(-1)]) expect(new Set(up(m))).toEqual(new Set([1]));
  });

  it('looks out of the wall on every side of a box', () => {
    for (const turned of [false, true])
      for (const side of [1, -1] as const) {
        const m = footStain(
          moved(wallOf({ x: 1, side, w: 1, h: 2, turned }, 'concrete', GREY), [0, 0, 0.5]),
          1,
          [0.2, 0.3],
          RUST,
          RUST,
        );
        const at = (i: number, k: number): number => m.positions[(m.indices[i] ?? 0) * 3 + k] ?? 0;
        const [a, up] = [turned ? 0 : 1, 2];
        const turn =
          (at(1, a) - at(0, a)) * (at(2, up) - at(0, up)) -
          (at(1, up) - at(0, up)) * (at(2, a) - at(0, a));
        // Counter-clockwise as seen from outside: along +Y seen from +X, along −X seen from +Y.
        expect([turned, side, Math.sign(turn)]).toEqual([turned, side, turned ? -side : side]);
        expect(at(0, 2)).toBeCloseTo(0.5, 5);
      }
  });

  it('on a weathered mesh ends in the colour the mesh has there, not in the one it was painted', () => {
    const faded: Vec3 = [0.7, 0.65, 0.6];
    const body = box({ size: [2, 1, 2], at: [0, 0, 0], color: faded, strip: 'concrete' });
    const m = stainOn(body, wall, 0.8, [0.2, 0.3], RUST);
    const color = (v: number): number[] => [0, 1, 2].map((k) => m.colors[v * 3 + k] ?? 0);
    for (const v of [4, 5])
      for (const [k, c] of color(v).entries()) expect(c).toBeCloseTo(faded[k] ?? 0, 5);
    expect(color(0)[0]).toBeLessThan(0.4);
  });
});
