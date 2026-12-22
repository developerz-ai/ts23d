// Failure first: a mesher that puts one vertex to a cell planes every corner off a block.

import { describe, expect, it } from 'bun:test';
import { dmath, type Field, sdf, type Vec3, weightedNormals } from '@developerz.ai/ts23d';
import { creases } from './creases.ts';
import { sharpened } from './sharpen.ts';

const CELL = 0.3;
const box: Field = ([x, y, z]) => {
  const [a, b, c] = [Math.abs(x) - 1.03, Math.abs(y) - 0.91, Math.abs(z) - 0.77];
  return (
    dmath.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(0, Math.max(a, b, c))
  );
};
const raw = sdf({
  field: box,
  bounds: [
    [-1.6, -1.6, -1.6],
    [1.6, 1.6, 1.6],
  ],
  resolution: CELL,
  color: [1, 1, 1],
  strip: 'plain',
});
const nearest = (m: { positions: Float32Array }, q: Vec3): number => {
  let d = Infinity;
  for (let i = 0; i < m.positions.length; i += 3)
    d = Math.min(
      d,
      dmath.hypot(
        (m.positions[i] ?? 0) - q[0],
        (m.positions[i + 1] ?? 0) - q[1],
        (m.positions[i + 2] ?? 0) - q[2],
      ),
    );
  return d;
};

describe('sharpened', () => {
  const m = sharpened(raw, box, CELL);

  it('brings back most of a corner that the cells cut off', () => {
    const corner: Vec3 = [1.03, 0.91, 0.77];
    expect(nearest(raw, corner)).toBeGreaterThan(0.25);
    expect(nearest(m, corner)).toBeLessThan(0.17);
  });

  it('brings the vertices closer to the skin, none further than a third of a cell, no triangle more', () => {
    expect(m.indices).toEqual(raw.indices);
    const off = (k: typeof m): number => {
      let sum = 0;
      for (let i = 0; i < k.positions.length; i += 3)
        sum += Math.abs(
          box([k.positions[i] ?? 0, k.positions[i + 1] ?? 0, k.positions[i + 2] ?? 0]),
        );
      return sum / (k.positions.length / 3);
    };
    expect(off(m)).toBeLessThan(0.45 * off(raw));
    for (let i = 0; i < m.positions.length; i += 3) {
      const at = (c: number): number => (m.positions[i + c] ?? 0) - (raw.positions[i + c] ?? 0);
      expect(dmath.hypot(at(0), at(1), at(2))).toBeLessThan(0.36 * CELL);
    }
  });

  it('gives hard normals a crease to break on', () => {
    const shaded = (k: typeof m): number => creases(weightedNormals(k, { hardAngle: 20 }), 60);
    expect(shaded(m)).toBeGreaterThan(2 * shaded(raw));
  });
});
