// The far face lies on the head it is drawn on: a line under the skin is no mouth, one off it is a wire.

import { describe, expect, it } from 'bun:test';
import { type Mesh, triBvh, type Vec3 } from '@developerz.ai/ts23d';
import { farFace, type LineStation } from './far-face.ts';
import { blob } from './lowpoly.ts';

const R = 0.1;
const LENGTH = 0.2;
const skin = blob([0, 0, 0], [R, R, R], { rings: 24, sides: 48, color: [1, 1, 1] });
const IRIS: Vec3 = [0.6, 0.3, 0.02];

const station = (x: number, half: number): LineStation => ({
  from: [x, 0, 0],
  out: [0, 1, 0],
  half,
});
const LINE = [station(0.05, 0.004), station(0, 0.004), station(-0.05, 0)];

/** How far the vertices of `m` stand off the ball, least and most, metres. */
function offs(m: Mesh): [number, number] {
  let [lo, hi] = [Infinity, -Infinity];
  for (let i = 0; i < m.positions.length; i += 3) {
    const [x, y, z] = [0, 1, 2].map((k) => m.positions[i + k] ?? 0) as [number, number, number];
    const off = Math.sqrt(x * x + y * y + z * z) - R;
    [lo, hi] = [Math.min(lo, off), Math.max(hi, off)];
  }
  return [lo, hi];
}

describe('a far face', () => {
  it('lies over the skin all along, by no more than a hundredth of the head and a facet', () => {
    const [lo, hi] = offs(farFace(skin, LENGTH, [LINE]));
    expect(lo).toBeGreaterThan(0);
    expect(hi).toBeLessThan(0.013 * LENGTH);
  });

  it('is on both sides, each facing out', () => {
    const m = farFace(skin, LENGTH, [LINE]);
    let [left, right] = [0, 0];
    for (let t = 0; t < m.indices.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k): Vec3 => {
        const i = (m.indices[t + k] ?? 0) * 3;
        return [m.positions[i] ?? 0, m.positions[i + 1] ?? 0, m.positions[i + 2] ?? 0];
      }) as [Vec3, Vec3, Vec3];
      const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
      expect(ny * a[1]).toBeGreaterThan(0);
      if (a[1] > 0) left++;
      else right++;
    }
    expect(left).toBe(3);
    expect(right).toBe(3);
  });

  it('gives an eye an iris round a pupil, the pupil proud of it', () => {
    const m = farFace(skin, LENGTH, [], {
      centre: [0, R, 0],
      out: [0, 1, 0],
      size: [0.01, 0.008],
      proud: [0.004, 0.002],
      iris: IRIS,
    });
    const y = (iris: boolean): number[] =>
      Array.from({ length: m.colors.length / 3 }, (_, i) => i)
        .filter((i) => Math.abs((m.colors[i * 3] ?? 0) - IRIS[0]) < 1e-6 === iris)
        .map((i) => Math.abs(m.positions[i * 3 + 1] ?? 0));
    expect(y(true).length).toBe(24);
    expect(Math.max(...y(false))).toBeGreaterThan(Math.min(...y(true)) + 0.0015);
    expect(triBvh(m).triangles).toBe(2 * (4 + 1 + 12));
  });
});
