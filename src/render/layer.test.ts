import { describe, expect, it } from 'bun:test';
import type { Vec3 } from '../core/index.ts';
import { type Layer, layerOf, takes, tieOf } from './layer.ts';

/** Looks along x, 7 m off: a corner at x = 3 is 10 deep. */
const cam = { project: ([x, y, z]: Vec3): Vec3 => [y, z, x + 7] };
const TIE = tieOf(cam, [{ positions: [1, 2, -4] }, { positions: [3, -1, 0] }]);
/** One pixel that shows, at depth 5, a triangle sloping by (0.1, 0.2). */
const holding = (back: boolean): Layer => {
  const l = layerOf(new Float32Array([5]), TIE);
  l.planes.push(0.1, 0.2, back ? 1 : 0);
  l.face[0] = 1;
  return l;
};
const HAIR = TIE / 2;

it('a tie is as wide as the rounding of the depths or of the positions, whichever is more', () => {
  expect(TIE).toBe(tieOf(cam, [{ positions: [-7, -10, 0] }]));
  expect(tieOf(cam, [{ positions: [-7, 1, 2] }])).toBeGreaterThan(0); // a board seen head on
  expect(tieOf(cam, [])).toBe(0);
});

describe('who takes a pixel', () => {
  it('of two sides in one place the front, by a hair behind or before, whoever came first', () => {
    for (const z of [5 - HAIR, 5, 5 + HAIR]) {
      expect(takes(holding(true), 0, z, 0.1, 0.2, false)).toBe(true);
      expect(takes(holding(false), 0, z, 0.1, 0.2, true)).toBe(false);
    }
  });

  it('the nearer, where a front and a back meet at an edge: they are not one sheet', () => {
    for (const back of [true, false]) {
      expect(takes(holding(!back), 0, 5 - HAIR, 0.1, -0.2, back)).toBe(true);
      expect(takes(holding(!back), 0, 5 + HAIR, 0.1, -0.2, back)).toBe(false);
    }
  });

  it('the nearer of two that look the same way, and the first of equals', () => {
    for (const back of [true, false]) {
      expect(takes(holding(back), 0, 5 - HAIR, 0.1, 0.2, back)).toBe(true);
      expect(takes(holding(back), 0, 5, 0.1, 0.2, back)).toBe(false);
    }
  });

  it('the nearer beyond the tie, and anyone an empty pixel', () => {
    expect(takes(holding(false), 0, 5 - 2 * TIE, 0.1, 0.2, true)).toBe(true);
    expect(takes(holding(true), 0, 5 + 2 * TIE, 0.1, 0.2, false)).toBe(false);
    expect(takes(layerOf(new Float32Array([Infinity]), TIE), 0, 5, 0, 0, true)).toBe(true);
  });
});
