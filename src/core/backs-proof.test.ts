// What `showsNoBack` proves, the picture must bear out: no body it lets pass shows a back pixel.
// What it cannot prove costs a picture and nothing else, so only the first kind of error counts.

import { describe, expect, it } from 'bun:test';
import { box, cylinder, lathe } from '../primitives/index.ts';
import { backMap, type Eye, SHEET_EYES } from './backs.ts';
import { showsNoBack } from './backs-proof.ts';
import type { CompiledAsset } from './definition.ts';
import { compile, defineAsset, type Mesh, merge, type Vec3 } from './index.ts';
import { createRng } from './rng.ts';

const color: Vec3 = [0.5, 0.5, 0.5];
const WIDE: Vec3 = [4, 4, 4];
const cube = (size: number, at: Vec3 = [0, 0, 0]): Mesh =>
  box({ size: [size, size, size], at, color });
const turned = (m: Mesh): Mesh => ({
  ...m,
  indices: m.indices.map((_, i, all) => all[i - (i % 3) + (2 - (i % 3))] ?? 0),
});
const moved = (m: Mesh, f: (v: number, i: number) => number): Mesh => ({
  ...m,
  positions: m.positions.map(f),
});
/** The profile turned about Z, closed at both ends. */
const spun = (profile: ReadonlyArray<readonly [number, number]>, segments = 12): Mesh =>
  lathe({ profile: [...profile], segments, color });
const asset = (m: Mesh): CompiledAsset =>
  compile(
    defineAsset({
      name: 'body',
      kind: 'prop',
      budget: { triangles: [9999, 9999, 9999] },
      build: (ctx) => ctx.part('body', m),
    }),
  );
/** From the sheet's eyes, each turned a tenth of a degree: seen square on, pixel centres fall on the
 *  very seam of two triangles, where rounding can make both refuse them, and a back shows through a
 *  line that is not there. */
const EYES: readonly Eye[] = SHEET_EYES.map((eye) => ({
  ...eye,
  dir: [eye.dir[0] + 0.00137, eye.dir[1] + 0.00211, eye.dir[2] - 0.00173],
}));
const backPixels = (m: Mesh): number =>
  EYES.reduce(
    (n, eye) => n + backMap(asset(m), eye, { size: 160 }).back.reduce((s, b) => s + (b ? 1 : 0), 0),
    0,
  );

describe('showsNoBack', () => {
  it('proves no body that is turned, open, or crosses itself with a lobe turned in', () => {
    expect(showsNoBack([turned(cube(1))], WIDE)).toBe(false);
    expect(showsNoBack([{ ...cube(1), indices: cube(1).indices.slice(3) }], WIDE)).toBe(false);
    // Up the outside to 1 m, and a waist run through: the small upper lobe is inside out, though
    // the volume of the whole is positive.
    const hourglass = spun([
      [0, 0],
      [0.5, 0],
      [0.3, 0.6],
      [0.05, 0.9],
      [0.3, 0.7],
      [0, 0.5],
    ]);
    const lobe = spun([
      [0.5, 0],
      [0.8, 0],
      [0.45, 0.6],
      [0.75, 0.6],
      [0.5, 0],
    ]);
    expect(showsNoBack([lobe], WIDE)).toBe(false);
    expect(showsNoBack([hourglass], WIDE)).toBe(false);
    // One corner pulled out through the far side.
    const through = moved(cube(1), (v, i) => {
      const at = cube(1).positions.subarray(i - (i % 3), i - (i % 3) + 3);
      return at.every((x) => x > 0.4) && i % 3 === 0 ? -1.5 : v;
    });
    expect(showsNoBack([through], WIDE)).toBe(false);
    expect(backPixels(through)).toBeGreaterThan(20);
  });

  it('proves boxes, cylinders, pots and pipes, alone, in one mesh, and through each other', () => {
    const pot = spun([
      [0, 0],
      [0.2, 0],
      [0.25, 0.3],
      [0.22, 0.3],
      [0.18, 0.03],
      [0, 0.03],
    ]);
    const pipe = spun([
      [0.1, 0],
      [0.2, 0],
      [0.2, 0.5],
      [0.1, 0.5],
      [0.1, 0],
    ]);
    const rod = cylinder({ radius: 0.1, length: 2, segments: 16, color });
    for (const m of [cube(1), pot, pipe, rod, merge([cube(1), rod, pot, cube(1, [0.9, 0, 0])])]) {
      expect(showsNoBack([m], WIDE)).toBe(true);
      expect(backPixels(m)).toBe(0);
    }
    expect(showsNoBack([cube(1), pot, pipe], WIDE)).toBe(true);
    expect(showsNoBack([cube(1), turned(pot)], WIDE)).toBe(false);
  });

  it('proves nothing where bodies share an edge: a pair of faces may join one turned inside out', () => {
    const [A, B, C, D, E, F]: Vec3[] = [
      [0, 0, 0],
      [0, 0, 1],
      [2, 0, 0],
      [0, 2, 0],
      [-1, 0, 0],
      [0, -1, 0],
    ];
    // ABCD is wound outward, ABEF inward and smaller; the four faces at AB come first, in the order
    // that pairs a face of one with a face of the other.
    const faces = [A, B, D, A, F, B, A, C, B, A, B, E, A, D, C, B, C, D, A, E, F, B, F, E];
    const m: Mesh = {
      positions: Float32Array.from(faces.flatMap((v) => v ?? [])),
      normals: new Float32Array(72),
      uvs: new Float32Array(48),
      colors: new Float32Array(72).fill(0.5),
      indices: new Uint32Array(24).map((_, k) => k),
    };
    expect(backPixels(m)).toBeGreaterThan(1000);
    expect(showsNoBack([m], WIDE)).toBe(false);
    // Nothing wrong with these two, but the proof cannot tell: the picture says so.
    const pair = merge([cube(1), cube(1, [1, 0, 0])]);
    expect(showsNoBack([pair], WIDE)).toBe(false);
    expect(backPixels(pair)).toBe(0);
  });

  it('proves nothing where rounding is no small thing beside the picture, or a corner is lost', () => {
    const far = moved(cube(0.01), (v, i) => (i % 3 === 0 ? v + 1000 : v));
    expect(showsNoBack([far], [0.01, 0.01, 0.01])).toBe(false);
    for (const bad of [Number.NaN, Infinity])
      expect(showsNoBack([moved(cube(1), (v, i) => (i === 4 ? bad : v))], WIDE)).toBe(false);
  });

  it('proves nothing of a face that only the welding of corners makes disappear', () => {
    const face = (...corners: Vec3[]): Mesh => ({
      positions: Float32Array.from(corners.flat()),
      normals: new Float32Array(9),
      uvs: new Float32Array(6),
      colors: new Float32Array(9).fill(0.5),
      indices: Uint32Array.of(0, 1, 2),
    });
    // Two corners 0.06 µm apart, in one cell: a sliver, and turned one way it is a back.
    const sliver: [Vec3, Vec3, Vec3] = [
      [1, 0, 0],
      [1 - 1 / 16_777_216, 0, 0],
      [0, 1, 0],
    ];
    expect(showsNoBack([face(...sliver)], WIDE)).toBe(false);
    expect(showsNoBack([merge([cube(1), face(...sliver)])], WIDE)).toBe(false);
    // Two corners in the very same place cover nothing: the pole of a lathe.
    const pole = face([0, 0, 1], [0, 0, 1], [0, 1, 0]);
    expect(showsNoBack([merge([cube(1), pole])], WIDE)).toBe(true);
  });

  it('never lets a double pyramid pass that shows a back: all its faces share corners', () => {
    const rng = createRng(8);
    const point = (): Vec3 => [rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)];
    const seen = { proved: 0, crossed: 0 };
    for (let i = 0; i < 120; i++) {
      const [a, b, c, top, low] = [point(), point(), point(), point(), point()];
      const faces = [top, a, b, top, b, c, top, c, a, low, b, a, low, c, b, low, a, c];
      const body: Mesh = {
        positions: Float32Array.from(faces.flat()),
        normals: new Float32Array(54),
        uvs: new Float32Array(36),
        colors: new Float32Array(54).fill(0.5),
        indices: new Uint32Array(18).map((_, k) => k),
      };
      const backs = backPixels(body);
      if (showsNoBack([body], WIDE)) {
        seen.proved++;
        expect([i, backs]).toEqual([i, 0]);
      } else if (backs > 0 && !showsNoBack([turned(body)], WIDE)) seen.crossed++;
    }
    expect(seen.proved).toBeGreaterThan(15);
    expect(seen.crossed).toBeGreaterThan(15);
  }, 120_000);

  it('never lets a body pass that shows a back: bent and crossed ones', () => {
    const rng = createRng(5);
    let proved = 0;
    let refused = 0;
    for (let i = 0; i < 300; i++) {
      const n = 4 + Math.floor(rng.range(0, 4));
      const points = Array.from({ length: n }, (_, k): [number, number] => [
        k === 0 || k === n - 1 ? 0 : rng.range(0.05, 0.6),
        // Rising by and large, often enough not: that is where profiles cross.
        k * 0.2 + rng.range(-0.18, 0.18) * (i % 3),
      ]);
      const bent = moved(spun(points, 3 + (i % 5)), (v) => v + rng.range(-1, 1) * (i % 4) * 0.004);
      const whole = i % 4 === 0 ? spun(points, 3 + (i % 5)) : bent;
      if (!showsNoBack([whole], WIDE)) refused++;
      else {
        proved++;
        if (proved <= 40) expect([i, backPixels(whole)]).toEqual([i, 0]);
      }
    }
    expect(proved).toBeGreaterThan(40);
    expect(refused).toBeGreaterThan(40);
  }, 120_000);
});
