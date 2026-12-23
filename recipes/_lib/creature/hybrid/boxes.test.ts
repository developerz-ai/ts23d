// What makes the brushes quick changes nothing they paint: a box holds all of its brush, padding
// takes the answer of the texel it copies, and a colour's byte is the one the power gives.

import { describe, expect, it } from 'bun:test';
import { dmath, encodePng, type Mesh, type Vec3 } from '@developerz.ai/ts23d';
import { chest, chestBox } from './fur.ts';
import { fbm, noiseField, type Stroke, strokeAt, strokesBox, vnoise } from './noise.ts';
import { each, eachPlace, Maps } from './paint.ts';
import { type Box, point } from './surface.ts';
import { meanColour } from './tone.ts';

const SIZE = 128;
/** A 20 cm square facing +Y on the middle half of the map, so it has padding all round. */
const SHEET: Mesh = {
  positions: new Float32Array([0, 0, 0, 0.2, 0, 0, 0.2, 0, 0.2, 0, 0, 0.2]),
  normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]),
  uvs: new Float32Array([0.25, 0.75, 0.75, 0.75, 0.75, 0.25, 0.25, 0.25]),
  colors: new Float32Array(12).fill(1),
  indices: new Uint32Array([0, 2, 1, 0, 3, 2]),
};
const map = (at: (i: number) => number): Uint8Array =>
  encodePng(
    SIZE,
    SIZE,
    Uint8Array.from({ length: SIZE * SIZE * 4 }, (_, i) => at(i)),
  );
const sheet = (): Maps =>
  new Maps({
    lods: [SHEET],
    textures: {
      name: 'sheet',
      albedo: map((i) => (i * 37) % 251),
      normal: map((i) => [128, 128, 255, 255][i % 4] ?? 0),
      orm: map(() => 200),
    },
  });
const stroke = (k: number): Stroke => ({
  at: [0.1 * k, -0.05, 0.1],
  normal: [0.86, 0.1 * k, 0.5],
  half: 0.01,
  reach: 0.09,
  wobble: 0.008,
  seed: 51 + k,
});
const holds = ({ lo, hi }: Box, p: Vec3): boolean =>
  p.every((c, k) => c >= (lo[k] ?? 0) && c <= (hi[k] ?? 0));
/** Places on a lattice through the box from -1 to 1, or a part of it. */
function* lattice(from: number, to: number, n: number): Generator<Vec3> {
  const at = (i: number) => from + ((to - from) * i) / n;
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= n; j++) for (let k = 0; k <= n; k++) yield [at(i), at(j), at(k)];
}

describe('a box', () => {
  it('holds every place its strokes paint, swollen or not, and is no wider than they reach', () => {
    const strokes = [stroke(0), stroke(1)];
    const box = strokesBox(strokes);
    let painted = 0;
    for (const p of lattice(-0.2, 0.3, 60)) {
      const inside = strokes.some((s) => strokeAt(s, p, 2) > 0);
      if (inside) painted++;
      if (inside) expect(holds(box, p)).toBe(true);
    }
    expect(painted).toBeGreaterThan(500);
    expect(box.hi[0] - box.lo[0]).toBeCloseTo(0.28, 2);
  });

  it('holds the whole chest', () => {
    const bones: Record<string, Vec3> = {
      fore_r_0: [0.3, -0.1, 0.6],
      neck_0: [0.35, 0, 0.8],
      head: [0.6, 0, 1],
    };
    const bone = (name: string) => ({ head: bones[name] ?? [0, 0, 0], tail: [0, 0, 0] as Vec3 });
    const [where, box] = [chest(bone, 1), chestBox(bone, 1)];
    let grown = 0;
    for (const p of lattice(0, 1, 50)) {
      if (!(where(p) > 0)) continue;
      grown++;
      expect(holds(box, p)).toBe(true);
    }
    expect(grown).toBeGreaterThan(1000);
  });

  it('gives a brush the texels in it, in the map’s order, and none outside', () => {
    const { skin } = sheet();
    const box: Box = { lo: [0.05, -1, 0.02], hi: [0.08, 1, 0.17] };
    const [all, boxed]: [number[], number[]] = [[], []];
    each(skin, (t, p) => {
      if (holds(box, p)) all.push(t);
    });
    each(skin, (t) => boxed.push(t), box);
    expect(boxed.length).toBeGreaterThan(100);
    expect(boxed).toEqual(all);
  });
});

describe('padding', () => {
  it('is painted with the texel it copies: each texel once, all of a place together', () => {
    const { skin } = sheet();
    const [seen, padding] = [new Uint8Array(skin.tri.length), { n: 0 }];
    eachPlace(skin, (texels, p) => {
      padding.n += texels.length - 1;
      for (const t of texels) {
        seen[t] = (seen[t] ?? 0) + 1;
        expect(point(skin, t)).toEqual(p);
      }
    });
    expect(padding.n).toBeGreaterThan(2000);
    for (const [t, n] of seen.entries()) expect(n).toBe(skin.tri[t] === -1 ? 0 : 1);
  });
});

describe('the quick way', () => {
  it('gives every colour the byte its power has', () => {
    const maps = sheet();
    const wrong: number[] = [];
    for (let i = 0; i <= 200_000; i++) {
      // Even steps, then the edge between two bytes from either side.
      const edge = dmath.pow(((i % 255) + 0.5) / 255, 2.2);
      const l = i <= 100_000 ? i / 99_000 : edge * (1 + ((i % 7) - 3) * 1e-9);
      maps.setColour(0, [l, l, l]);
      const byte = Math.round(255 * dmath.pow(Math.min(1, l), 1 / 2.2));
      if (maps.albedo.data[0] !== byte) wrong.push(l);
    }
    expect(wrong).toEqual([]);
  });

  it('keeps a noise true while it walks from cell to cell and back', () => {
    const field = noiseField(0.06, 51);
    // Along one axis at a time, so that each alone must notice that the cell has changed.
    for (const [x, y, z] of [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ] as const)
      for (let i = -40; i <= 40; i++) {
        const p: Vec3 = [0.01 * i * x, 0.01 * i * y, 0.01 * i * z];
        expect(field(p[0], p[1], p[2])).toBe(vnoise(p, 0.06, 51));
      }
    expect(fbm([0.31, -0.12, 0.77], 0.09, 13)).toBeCloseTo(0.5733532, 5);
  });

  it('averages the same colours round a place, whatever box it was told', () => {
    const maps = sheet();
    const box: Box = { lo: [0.05, 0, 0.05], hi: [0.12, 0, 0.12] };
    const [near, far] = [
      meanColour(maps, 0.03, box),
      meanColour(maps, 0.03, { lo: [-9, -9, -9], hi: [9, 9, 9] }),
    ];
    for (const p of [box.lo, box.hi, [0.07, 0, 0.11] as Vec3]) {
      expect(near(p)).not.toBeNull();
      expect(near(p)).toEqual(far(p));
    }
    expect(near([2, 0, 0])).toBeNull();
  });
});
