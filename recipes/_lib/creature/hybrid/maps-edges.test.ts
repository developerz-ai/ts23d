// The map kit where a model's charts are awkward: laid askew, side by side a fraction of a texel
// apart, with nothing whole to copy from. And what it must leave alone: maps it cannot index, relief
// under a brush that only colours, normals and bones of skin that did not move.

import { describe, expect, it } from 'bun:test';
import { encodePng, type Mesh, type Vec3 } from '@developerz.ai/ts23d';
import { heal } from './heal.ts';
import { each, Maps } from './paint.ts';
import { smoothMesh } from './smooth.ts';
import { frameOf, point, surfaceOf } from './surface.ts';

const SIZE = 128;
type Rgb = readonly [number, number, number];
type Corners = readonly [Vec3, Vec3, Vec3, Vec3];

/** Quads facing +Y, each from its corners and the span of the map's width it fills. */
function quads(...list: readonly (readonly [Corners, number, number])[]): Mesh {
  const n = list.length * 4;
  return {
    positions: new Float32Array(list.flatMap(([at]) => at.flat())),
    normals: new Float32Array(Array.from({ length: n }, () => [0, 1, 0]).flat()),
    uvs: new Float32Array(list.flatMap(([, a, b]) => [a, 1, b, 1, b, 0, a, 0])),
    colors: new Float32Array(n * 3).fill(1),
    indices: new Uint32Array(list.flatMap((_, q) => [0, 2, 1, 0, 3, 2].map((i) => i + q * 4))),
  };
}
/** 20 cm square: the map's right is +X, its up is +Z. */
const SQUARE: Corners = [
  [0, 0, 0],
  [0.2, 0, 0],
  [0.2, 0, 0.2],
  [0, 0, 0.2],
];
/** The same width, its up leaning: the chart's two axes have a dot product of 0.6. */
const ASKEW: Corners = [
  [0, 0, 0],
  [0.2, 0, 0],
  [0.32, 0, 0.16],
  [0.12, 0, 0.16],
];

const png = (at: (x: number) => Rgb, width = SIZE, height = SIZE): Uint8Array =>
  encodePng(
    width,
    height,
    Uint8Array.from({ length: width * height * 4 }, (_, i) =>
      i % 4 === 3 ? 255 : (at((i >> 2) % width)[(i % 4) as 0 | 1 | 2] ?? 0),
    ),
  );
const SKIN: Rgb = [120, 100, 80];
const FLAT: Rgb = [128, 128, 255];
/** A normal leaning 45° against the map's right: a slope of [1, 0]. */
const STEEP: Rgb = [37, 128, 218];

const maps = (
  corners: Corners,
  normal: Rgb = FLAT,
  rough: (x: number) => number = () => 200,
): Maps =>
  new Maps({
    lods: [quads([corners, 0, 1])],
    textures: {
      name: 'sheet',
      albedo: png(() => SKIN),
      normal: png(() => normal),
      orm: png((x) => [255, rough(x), 0]),
    },
  });
const MIDDLE = SIZE * 64 + 64;
/** A patch of 1 cm across round a place. */
const near =
  (c: Vec3) =>
  (p: Vec3): number =>
    Math.abs(p[0] - c[0]) < 0.005 && Math.abs(p[2] - c[2]) < 0.005 ? 1 : 0;

describe('a chart laid askew', () => {
  it('is read along square axes, as a renderer reads its normal map', () => {
    const [right, up] = frameOf(surfaceOf(quads([ASKEW, 0, 1]), SIZE), MIDDLE);
    for (const [k, c] of ([1, 0, 0] as const).entries()) expect(right[k]).toBeCloseTo(c, 6);
    for (const [k, c] of ([0, 0, 1] as const).entries()) expect(up[k]).toBeCloseTo(c, 6);
  });

  it('gives a healed place the relief of its donor, not a slope along the other axis too', () => {
    const m = maps(ASKEW, STEEP);
    const [u, v] = m.slope(MIDDLE);
    heal(m, { mask: near(point(m.coarse, MIDDLE)), steps: [[-0.1, 0, 0]], tone: 0.04 });
    expect(m.slope(MIDDLE)[0]).toBeCloseTo(u, 1);
    expect(m.slope(MIDDLE)[1]).toBeCloseTo(v, 1);
  });
});

describe('heal', () => {
  it('leaves relief and roughness as they are where no step lands on skin', () => {
    // A baked normal is seldom exactly one long: written back, it would be rounded anew.
    const m = maps(ASKEW, [90, 90, 180]);
    const bytes = (): string =>
      [m.normal, m.orm, m.albedo].map((map) => Bun.hash(map.data).toString(16)).join();
    const was = bytes();
    heal(m, { mask: near(point(m.coarse, MIDDLE)), steps: [[5, 0, 0]], tone: 0.04 });
    expect(bytes()).toBe(was);
  });

  it('copies the nearest whole skin, though it lies over the edge of a look-up cell', () => {
    // Whole skin at 0.8 mm (rough 50) and from 10.2 mm on (rough 200); between them the mark
    // (rough 120), whose texel at 8.6 mm shares its centimetre with the first and lies five times
    // nearer to the second.
    const m = maps(SQUARE, FLAT, (x) => (x === 0 ? 50 : x < 6 ? 120 : 200));
    const at = SIZE * 64 + 5;
    expect(point(m.coarse, at)[0]).toBeCloseTo(0.0086, 4);
    expect(m.orm.data[at * 4 + 1]).toBe(120);
    heal(m, {
      mask: (p) => (p[0] > 0.0015 && p[0] < 0.01 ? 1 : 0),
      steps: [[0, 0, 0]],
      tone: 0.04,
    });
    expect(m.orm.data[at * 4 + 1]).toBe(200);
  });
});

describe('surfaceOf', () => {
  it('keeps a texel with the triangle it lies in, not with a neighbour chart that reaches over', () => {
    // The first chart ends 0.3 texels past the middle of column 64; the second starts there.
    const edge = 64.8 / SIZE;
    const lifted = SQUARE.map(([x, , z]) => [x, 1, z] as Vec3) as unknown as Corners;
    const s = surfaceOf(quads([SQUARE, 0, edge], [lifted, edge, 1]), SIZE);
    expect(point(s, MIDDLE)[1]).toBeCloseTo(0, 6);
    expect(point(s, MIDDLE + 1)[1]).toBeCloseTo(1, 6);
  });

  it('pads each chart by twelve texels; one reached from both sides goes to the left', () => {
    const lifted = SQUARE.map(([x, , z]) => [x, 1, z] as Vec3) as unknown as Corners;
    const s = surfaceOf(quads([SQUARE, 0, 32 / SIZE], [lifted, 43 / SIZE, 64 / SIZE]), SIZE);
    const row = SIZE * 64;
    // Columns 32 to 42 lie between the two: 37 is six from either.
    expect(point(s, row + 37)[1]).toBeCloseTo(0, 6);
    expect(point(s, row + 38)[1]).toBeCloseTo(1, 6);
    expect(s.tri[row + 64 + 11]).not.toBe(-1);
    expect(s.tri[row + 64 + 12]).toBe(-1);
  });
});

describe('Maps', () => {
  const made = (albedo: Uint8Array, orm: Uint8Array) => () =>
    new Maps({
      lods: [quads([SQUARE, 0, 1])],
      textures: { name: 'sheet', albedo, normal: png(() => FLAT), orm },
    });

  it('refuses maps it would index wrongly: one that is not square, relief and roughness of two sizes', () => {
    const [skin, rough] = [png(() => SKIN), png(() => [255, 200, 0])];
    expect(made(skin, rough)).not.toThrow();
    expect(
      made(
        png(() => SKIN, 2, 1),
        rough,
      ),
    ).toThrow(/2 × 1/);
    expect(
      made(
        skin,
        png(() => [255, 200, 0], 64, 64),
      ),
    ).toThrow(/64 × 64/);
  });

  it('asks a colour brush once per texel of the skin, not again for the relief', () => {
    const m = maps(SQUARE);
    let [texels, asked] = [0, 0];
    each(m.skin, () => texels++);
    m.dab(() => {
      asked++;
      return { shade: 0.5 };
    });
    expect(asked).toBe(texels);
  });
});

describe('smoothMesh', () => {
  /** A flat sheet of 5 × 5 points with normals of its own and a bone per column. */
  const sheet = (): Mesh => {
    const [n, cells] = [5, [0, 1, 2, 3]];
    const all = Array.from({ length: n * n }, (_, i) => [i % n, Math.floor(i / n)] as const);
    return {
      positions: new Float32Array(all.flatMap(([x, z]) => [x * 0.1, 0, z * 0.1])),
      normals: new Float32Array(all.flatMap(([x]) => [0.6, 0.8, x * 0])),
      uvs: new Float32Array(n * n * 2),
      colors: new Float32Array(n * n * 3).fill(1),
      joints: new Uint16Array(all.flatMap(([x]) => [x, 40, 0, 0])),
      weights: new Float32Array(all.flatMap(() => [0.75, 0.25, 0, 0])),
      indices: new Uint32Array(
        cells.flatMap((z) =>
          cells.flatMap((x) => {
            const a = z * n + x;
            return [a, a + n, a + 1, a + 1, a + n, a + n + 1];
          }),
        ),
      ),
    };
  };

  it('leaves the normals and bones of skin that did not move: a flat sheet has no rim', () => {
    const before = sheet();
    const after = smoothMesh(before, { where: () => 1, radius: 0.2, rim: true });
    expect(after.positions).toEqual(before.positions);
    expect(after.normals).toEqual(before.normals);
    expect(after.joints).toEqual(before.joints);
    expect(after.weights).toEqual(before.weights);
  });

  it('leaves the normals and bones of a point pulled by less than its place can show', () => {
    // The middle of a flat sheet is pulled to the mean of its neighbours: 4e-9 m away, as 0.1 and
    // 0.3 are rounded, where 32-bit places near 0.2 lie 1.5e-8 m apart.
    const before = sheet();
    const after = smoothMesh(before, {
      where: (p) => (Math.abs(p[0] - 0.2) < 0.01 && Math.abs(p[2] - 0.2) < 0.01 ? 1 : 0),
      radius: 0.1,
    });
    expect(after.positions).toEqual(before.positions);
    expect(after.normals).toEqual(before.normals);
    expect(after.joints).toEqual(before.joints);
    expect(after.weights).toEqual(before.weights);
  });

  it('blends the bones of what moves with its neighbours’, and only there', () => {
    const before = sheet();
    before.positions[12 * 3 + 1] = 0.03;
    const after = smoothMesh(before, {
      where: (p) => (Math.abs(p[0] - 0.2) < 0.01 && Math.abs(p[2] - 0.2) < 0.01 ? 1 : 0),
      radius: 0.1,
    });
    expect(after.positions[12 * 3 + 1]).toBeLessThan(0.025);
    const bones = [0, 1, 2, 3].map((k) => after.joints?.[12 * 4 + k]);
    expect(bones.toSorted((a, b) => (a ?? 0) - (b ?? 0))).toEqual([1, 2, 3, 40]);
    const share = [0, 1, 2, 3].reduce((sum, k) => sum + (after.weights?.[12 * 4 + k] ?? 0), 0);
    expect(share).toBeCloseTo(1, 6);
    expect(after.joints?.slice(0, 48)).toEqual(before.joints?.slice(0, 48));
  });
});
