// The loose blocks lie, and are broken. Failure first: a round block of twenty faces has a corner under its
// middle, and set on the rock as it was it stood on that tip; cut off flat below, it was still a ball, like a die.

import { describe, expect, it } from 'bun:test';
import { createRng, dmath } from '@developerz.ai/ts23d';
import { block } from './boulders.ts';
import { along, cross, len, type V } from './vec.ts';

/** How far `points` reach from the middle of the block in plan, m, in the direction `turn` (radians). */
const reach = (points: readonly V[], turn: number): number =>
  Math.max(...points.map((p) => p[0] * dmath.cos(turn) + p[1] * dmath.sin(turn)));

const area = (face: readonly V[]): number => {
  const [o, ...rest] = face;
  let sum = 0;
  for (let i = 0; o && i + 1 < rest.length; i++) {
    const [p, q] = [rest[i] ?? o, rest[i + 1] ?? o];
    sum += len(...cross(along(p, o, -1), along(q, o, -1))) / 2;
  }
  return sum;
};

describe('a loose block', () => {
  const blocks = Array.from({ length: 60 }, (_, i) => block(createRng(i), 0.3, 5));

  it('is widest at its foot, all round: nothing of it hangs out over the ground', () => {
    for (const faces of blocks) {
      const all = faces.flat();
      const foot = all.filter((p) => p[2] < 1e-9);
      const above = all.filter((p) => p[2] > 0.02);
      for (let k = 0; k < 12; k++) {
        const turn = (k / 6) * Math.PI;
        expect(reach(above, turn)).toBeLessThan(reach(foot, turn) + 1e-6);
      }
      expect(Math.min(...all.map((p) => p[2]))).toBe(0);
      expect(Math.max(...all.map((p) => p[2]))).toBeGreaterThan(0.08);
    }
  });

  it('has corners knocked off: it fills well under the box its three sides would make', () => {
    // By its outline in plan, sixteen ways round: a box is as wide at its corners as its sides allow.
    const full = blocks.map((faces) => {
      const foot = faces.flat().filter((p) => p[2] < 1e-9);
      const [x, y] = [0, 1].map((c) => Math.max(...foot.map((p) => Math.abs(p[c] ?? 0)))) as [
        number,
        number,
      ];
      const corner = [1, -1].flatMap((i) =>
        [1, -1].map((j) => Math.max(...foot.map((p) => (i * p[0]) / x + (j * p[1]) / y)) / 2),
      );
      return corner.filter((k) => k > 0.98).length;
    });
    // Of its four upright edges most are gone.
    expect(full.reduce((s, k) => s + k, 0) / full.length).toBeLessThan(1);
  });

  it('is closed: every edge belongs to two faces', () => {
    const key = (p: V): string => p.map((v) => Math.round(v * 1e6)).join();
    for (const faces of blocks) {
      const edges = new Map<string, number>();
      for (const face of faces)
        face.forEach((p, i) => {
          const [a, b] = [key(p), key(face[(i + 1) % face.length] ?? p)];
          const [name, way] = a < b ? [`${a}/${b}`, 1] : [`${b}/${a}`, -1];
          if (a !== b) edges.set(name, (edges.get(name) ?? 0) + way);
        });
      expect([...edges.values()].filter((n) => n !== 0)).toEqual([]);
    }
  });

  it('is a splinter of rock and no die: a few broad breaks beside small ones, longer than it is high', () => {
    const slim = blocks.map((faces) => {
      const sizes = faces.map(area).sort((a, b) => b - a);
      const whole = sizes.reduce((s, a) => s + a, 0);
      // Twenty even faces have a twentieth of the surface each.
      expect((sizes[1] ?? 0) / whole).toBeGreaterThan(0.1);
      expect((sizes.at(-1) ?? 1) / (sizes[1] ?? 1)).toBeLessThan(0.5);
      const spans = [0, 1, 2].map((c) => {
        const at = faces.flat().map((p) => p[c] ?? 0);
        return Math.max(...at) - Math.min(...at);
      });
      return Math.min(...spans) / Math.max(...spans);
    });
    // No two alike: some lie flat, some stand nearly as high as they are long.
    expect(slim.reduce((s, k) => s + k, 0) / slim.length).toBeLessThan(0.55);
    expect(Math.max(...slim) - Math.min(...slim)).toBeGreaterThan(0.25);
  });
});
