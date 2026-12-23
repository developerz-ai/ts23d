// Rock at its real grain. Failure first: the folding projection, given a row that stands for less rock
// than a triangle is tall, lays both ends of the triangle on nearly the same texel and smears it.

import { describe, expect, it } from 'bun:test';
import {
  createRng,
  dmath,
  dot,
  type Mesh,
  sdf,
  stripRect,
  sub,
  type Vec3,
} from '@developerz.ai/ts23d';
import { ribbonUV } from './ribbon-uv.ts';
import { sliced } from './slice.ts';
import { projectStripUV, STRIP_INSET, trueBand } from './strip-inset.ts';
import { texelsPerMetre } from './texels.ts';

const STRIP = 'concrete';
const BAND = trueBand(stripRect(STRIP).metres / 64);
/** Texels a metre gets where the strip lies at its scale, on the exported 2048 sheet. */
const TRUE = (32 * (1 - 2 * STRIP_INSET)) / BAND;

const lump = (cell: number): Mesh =>
  sdf({
    field: (p) => Math.sqrt(p[0] * p[0] + p[1] * p[1] + p[2] * p[2]) - 4 * BAND,
    bounds: [
      [-5 * BAND, -5 * BAND, -5 * BAND],
      [5 * BAND, 5 * BAND, 5 * BAND],
    ],
    resolution: cell,
    color: [1, 1, 1],
    strip: STRIP,
  });

describe('ribbonUV', () => {
  const raw = lump(0.7 * BAND);
  const laid = ribbonUV(raw, STRIP, BAND, createRng(1));

  it('the folding projection smears a tenth of the rock to under a third of its grain', () => {
    expect(texelsPerMetre(projectStripUV(raw, STRIP, BAND), 0.1)).toBeLessThan(TRUE / 3);
  });
  it('keeps the grain on every face, give or take its tilt to the axes', () => {
    // A face turned to all three axes alike is seen at cos 54.7° = 0.58 of the true scale.
    expect(texelsPerMetre(laid, 0.02)).toBeGreaterThan(0.5 * TRUE);
  });
  it('stays inside the padded row and moves no point', () => {
    const r = stripRect(STRIP);
    const pad = STRIP_INSET * (r.v1 - r.v0) - 1e-6;
    for (let i = 1; i < laid.uvs.length; i += 2) {
      expect(laid.uvs[i] ?? 0).toBeGreaterThanOrEqual(r.v0 + pad);
      expect(laid.uvs[i] ?? 1).toBeLessThanOrEqual(r.v1 - pad);
    }
    const corner = (m: Mesh, k: number, c: number): number =>
      m.positions[(m.indices[k] ?? 0) * 3 + c] ?? 0;
    expect(laid.indices.length).toBe(raw.indices.length);
    for (let k = 0; k < raw.indices.length; k += 7)
      for (const c of [0, 1, 2]) expect(corner(laid, k, c)).toBe(corner(raw, k, c));
  });
  it('does not fold over a sharp crest: the two sides of a blade take places of their own', () => {
    const s = 0.8 * BAND;
    const blade: Mesh = {
      positions: new Float32Array([0, 0, 0, s, 0, 0, 0, s, s / 2, 0, 0, 0, s, 0, 0, 0, s, -s / 2]),
      normals: new Float32Array(18).fill(1),
      uvs: new Float32Array(12),
      colors: new Float32Array(18).fill(1),
      indices: new Uint32Array([0, 1, 2, 4, 3, 5]),
    };
    const m = ribbonUV(blade, STRIP, BAND, createRng(1));
    const at = (k: number): string => {
      const v = m.indices[k] ?? 0;
      return [m.uvs[v * 2], m.uvs[v * 2 + 1]].map((q) => q?.toFixed(6)).join();
    };
    const [one, other] = [[0, 1, 2].map(at), [3, 4, 5].map(at)];
    expect(one.filter((q) => other.includes(q))).toEqual([]);
  });
  it('is the same for the same seed', () => {
    expect(ribbonUV(raw, STRIP, BAND, createRng(1)).uvs).toEqual(laid.uvs);
  });
});

describe('sliced', () => {
  const area = (m: Mesh): number => {
    let sum = 0;
    for (let t = 0; t < m.indices.length; t += 3) {
      const p = [0, 1, 2].map((k) =>
        [0, 1, 2].map((c) => m.positions[(m.indices[t + k] ?? 0) * 3 + c] ?? 0),
      );
      const e = (i: number, c: number): number => (p[i]?.[c] ?? 0) - (p[0]?.[c] ?? 0);
      const n = [0, 1, 2].map((c) => {
        const [i, j] = [(c + 1) % 3, (c + 2) % 3];
        return e(1, i) * e(2, j) - e(1, j) * e(2, i);
      });
      sum += dmath.hypot(n[0] ?? 0, n[1] ?? 0, n[2] ?? 0) / 2;
    }
    return sum;
  };
  const big = lump(3 * BAND);

  it('faces far taller than a row lose the grain; cut into courses they keep it', () => {
    const lay = (m: Mesh): number => texelsPerMetre(ribbonUV(m, STRIP, BAND, createRng(1)), 0.1);
    expect(lay(big)).toBeLessThan(0.45 * TRUE);
    expect(lay(sliced(big, BAND))).toBeGreaterThan(0.5 * TRUE);
  });
  it('covers the same surface', () => {
    expect(area(sliced(big, BAND))).toBeCloseTo(area(big), 4);
  });
  /** Corners that lie on another triangle's edge, between its ends. */
  const loose = (m: Mesh): number => {
    const at = (i: number): Vec3 => [
      m.positions[i * 3] ?? 0,
      m.positions[i * 3 + 1] ?? 0,
      m.positions[i * 3 + 2] ?? 0,
    ];
    const points = [
      ...new Map(
        Array.from(m.indices, (i) => [
          at(i)
            .map((v) => v.toFixed(5))
            .join(),
          at(i),
        ]),
      ).values(),
    ];
    let n = 0;
    for (let e = 0; e < m.indices.length; e++) {
      const t = e - (e % 3);
      const [a, b] = [at(m.indices[e] ?? 0), at(m.indices[t + ((e + 1) % 3)] ?? 0)];
      const long = dmath.norm(sub(b, a));
      for (const p of points) {
        const s = dot(sub(p, a), sub(b, a)) / (long * long);
        if (s < 1e-3 || s > 1 - 1e-3) continue;
        const off = sub(p, a);
        if (
          dmath.norm([0, 1, 2].map((c) => (off[c] ?? 0) - s * ((b[c] ?? 0) - (a[c] ?? 0)))) <
          1e-5 * long
        )
          n++;
      }
    }
    return n;
  };
  it('cuts an edge on both its sides, also beside a face that needs no cut', () => {
    const pair = (cut: Mesh['indices']): Mesh => ({
      positions: new Float32Array([0, 0, 0, 2, 0, 0, 0, 3, 0, 0, -0.5, 0]),
      normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]),
      uvs: new Float32Array(8),
      colors: new Float32Array(12).fill(1),
      indices: cut,
    });
    const m = sliced(pair(new Uint32Array([0, 1, 2, 1, 0, 3])), 1);
    expect(m.indices.length / 3).toBeGreaterThan(3);
    expect(loose(m)).toBe(0);
    expect(area(m)).toBeCloseTo(3.5, 6);
    expect(loose(sliced(lump(3 * BAND), BAND))).toBe(0);
  });
  it('gives the faces it is told to leave only the corners on shared edges', () => {
    const roof: Mesh = {
      // A level square 2 m wide, and one side hanging from its edge.
      positions: new Float32Array([0, 0, 0, 2, 0, 0, 2, 2, 0, 0, 2, 0, 0, 0, 0, 2, 0, 0, 2, 0, -2]),
      normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, -1, 0, 0, -1, 0, 0, -1, 0]),
      uvs: new Float32Array(14),
      colors: new Float32Array(21).fill(1),
      indices: new Uint32Array([0, 1, 2, 0, 2, 3, 5, 4, 6]),
    };
    const m = sliced(roof, 0.5, (n) => n[2] > 0.8);
    expect(loose(m)).toBe(0);
    const side = Array.from({ length: m.indices.length / 3 }, (_, t) => t * 3).filter(
      (t) => m.normals[(m.indices[t] ?? 0) * 3 + 1] === -1,
    );
    // Three cuts at most come over the shared edge; it is not cut into courses itself, and all there.
    expect(side.length).toBeLessThanOrEqual(4);
    const indices = Uint32Array.from(side.flatMap((t) => [...m.indices.slice(t, t + 3)]));
    expect(area({ ...m, indices })).toBeCloseTo(2, 6);
    expect(area(m)).toBeCloseTo(4 + 2, 6);
  });
  it('leaves alone what is low enough already', () => {
    expect(sliced(big, 100).indices.length).toBe(big.indices.length);
    // However small: half a thousandth of a millimetre across, it was dropped.
    const speck = { ...big, positions: big.positions.map((v) => v * 1e-6) };
    expect(sliced(speck, 1).indices.length).toBe(big.indices.length);
  });
});
