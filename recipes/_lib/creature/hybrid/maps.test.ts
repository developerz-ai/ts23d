// The map kit on a small sheet of skin with a painted stripe: texels know their place, the noise is
// the Blender paint step's own, a healed stripe leaves no trace, the coat stays in its patch, a
// torn rim loses its teeth and nothing outside a weight moves.

import { describe, expect, it } from 'bun:test';
import { encodePng, type Mesh, type Vec3 } from '@developerz.ai/ts23d';
import { fur } from './fur.ts';
import { heal } from './heal.ts';
import { fbm, type Stroke, strokeAt, vnoise } from './noise.ts';
import { each, ink, Maps } from './paint.ts';
import { smoothMesh } from './smooth.ts';
import { frameOf, point, surfaceOf } from './surface.ts';

const SIZE = 128;
/** A 20 cm square facing +Y: the map's right is +X, its up is +Z. */
const sheet = (): Mesh => ({
  positions: new Float32Array([0, 0, 0, 0.2, 0, 0, 0.2, 0, 0.2, 0, 0, 0.2]),
  normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]),
  uvs: new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]),
  colors: new Float32Array(12).fill(1),
  indices: new Uint32Array([0, 2, 1, 0, 3, 2]),
});
const flat = (rgb: readonly number[]): Uint8Array =>
  encodePng(
    SIZE,
    SIZE,
    Uint8Array.from({ length: SIZE * SIZE * 4 }, (_, i) => (i % 4 === 3 ? 255 : (rgb[i % 4] ?? 0))),
  );
const skin = (): Maps =>
  new Maps({
    lods: [sheet()],
    textures: {
      name: 'sheet',
      albedo: flat([120, 100, 80]),
      normal: flat([128, 128, 255]),
      orm: flat([255, 200, 0]),
    },
  });
const stripe: Stroke = {
  at: [0.1, 0, 0.1],
  normal: [1, 0, 0],
  half: 0.012,
  reach: 0.08,
  wobble: 0,
  seed: 1,
};
const shareOff = (maps: Maps, was: Vec3): number => {
  let [off, all] = [0, 0];
  each(maps.skin, (o) => {
    all++;
    if (maps.colour(o).some((c, k) => Math.abs(c - (was[k] ?? 0)) > 0.02)) off++;
  });
  return off / all;
};

describe('surfaceOf', () => {
  it('gives each texel its place in metres and the map its axes on the body', () => {
    const s = surfaceOf(sheet(), SIZE);
    const [x, , z] = point(s, 0);
    expect(x).toBeCloseTo(0, 2);
    expect(z).toBeCloseTo(0.2, 2);
    const [right, up] = frameOf(s, SIZE * 64 + 64);
    expect(right.map((c) => Math.round(c))).toEqual([1, 0, 0]);
    expect(up.map((c) => Math.round(c))).toEqual([0, 0, 1]);
  });
});

describe('noise', () => {
  it('is the paint step’s own, number for number (values from KIT run in numpy)', () => {
    const stroke = { ...stripe, at: [0.3, -0.1, 0.76], normal: [0.86, 0, 0.5] } as const;
    const cut: Stroke = { ...stroke, half: 0.018, reach: 0.14, wobble: 0.006, seed: 51 };
    const p: Vec3 = [0.31, -0.12, 0.77];
    expect(vnoise(p, 0.06, 51)).toBeCloseTo(0.8600674, 5);
    expect(fbm(p, 0.09, 13)).toBeCloseTo(0.5733532, 5);
    expect(strokeAt(cut, p)).toBeCloseTo(0.9976724, 5);
  });
});

describe('heal', () => {
  it('takes a painted stripe out; left alone the stripe is there', () => {
    const maps = skin();
    const was = maps.colour(0);
    maps.dab((p) => ({ tint: { to: ink('#d4a390'), amount: strokeAt(stripe, p) } }));
    expect(shareOff(maps, was)).toBeGreaterThan(0.05);
    heal(maps, {
      mask: (p) => (strokeAt(stripe, p, 1.2) > 0 ? 1 : 0),
      steps: [
        [0.5, 0, 0], // Off the skin: the next one is taken.
        [0.05, 0, 0],
      ],
      tone: 0.04,
    });
    expect(shareOff(maps, was)).toBe(0);
  });
});

describe('fur', () => {
  it('draws hair and relief inside its patch and touches nothing outside it', () => {
    const maps = skin();
    fur(maps, {
      where: (p) => (p[0] < 0.1 ? 1 : 0),
      flow: [0, 0, -1],
      lock: 0.02,
      length: 0.08,
      depth: 0.5,
      seed: 3,
    });
    let [inside, outside, relief] = [0, 0, 0];
    each(maps.skin, (o, p) => {
      if (maps.albedo.data[o * 4] === 120) return;
      if (p[0] < 0.1) inside++;
      else outside++;
    });
    each(maps.coarse, (o, p) => {
      if (p[0] < 0.1 && Math.abs(maps.slope(o)[0]) > 0.02) relief++;
    });
    expect(inside).toBeGreaterThan(0.3 * SIZE * SIZE);
    expect(relief).toBeGreaterThan(0.2 * SIZE * SIZE);
    expect(outside).toBe(0);
  });
});

/** A 2 cm thick band 1 m long whose top edge is a saw: teeth 5 cm high, 5 cm apart. */
function saw(): Mesh {
  const [positions, indices]: [number[], number[]] = [[], []];
  const N = 40;
  for (let i = 0; i <= N; i++)
    for (const y of [-0.01, 0.01]) {
      positions.push(i / N, y, 0);
      positions.push(i / N, y, 0.3 + (i % 2) * 0.05);
    }
  for (let i = 0; i < N; i++) {
    const [a, b] = [i * 4, i * 4 + 4];
    const quad = (p: number, q: number, r: number, s: number) => indices.push(p, q, r, p, r, s);
    quad(a, b, b + 1, a + 1); // -y face
    quad(b + 2, a + 2, a + 3, b + 3); // +y face
    quad(a + 1, b + 1, b + 3, a + 3); // top rim
    quad(b, a, a + 2, b + 2); // bottom rim
  }
  const n = positions.length / 3;
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(n * 3).fill(0.577),
    uvs: new Float32Array(n * 2),
    colors: new Float32Array(n * 3).fill(1),
    indices: new Uint32Array(indices),
  };
}

describe('smoothMesh', () => {
  const tops = (m: Mesh, from: number, to: number): number[] =>
    Array.from({ length: m.positions.length / 3 }, (_, v) => v)
      .filter(
        (v) => v % 2 === 1 && (m.positions[v * 3] ?? 0) > from && (m.positions[v * 3] ?? 0) < to,
      )
      .map((v) => m.positions[v * 3 + 2] ?? 0);
  const spread = (z: readonly number[]) => Math.max(...z) - Math.min(...z);

  it('takes the teeth off a torn rim and leaves the rest where it was', () => {
    const before = saw();
    expect(spread(tops(before, 0.05, 0.4))).toBeCloseTo(0.05, 5);
    const after = smoothMesh(before, {
      where: (p) => (p[0] < 0.5 && p[2] > 0.1 ? 1 : 0),
      radius: 0.1,
      rim: true,
    });
    expect(spread(tops(after, 0.05, 0.4))).toBeLessThan(0.015);
    expect(tops(after, 0.55, 1)).toEqual(tops(before, 0.55, 1));
    expect(after.uvs).toBe(before.uvs);
  });
});
