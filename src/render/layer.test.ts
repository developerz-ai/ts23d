import { describe, expect, it } from 'bun:test';
import { type Layer, layerOf, takes, tieOf } from './layer.ts';

const TIE = tieOf([-3, 10], [1, 2, -4]);
/** One pixel that shows, at depth 5, a triangle sloping by (0.1, 0.2). */
const holding = (back: boolean): Layer => {
  const l = layerOf(new Float32Array([5]));
  l.planes.push(0.1, 0.2, back ? 1 : 0);
  l.face[0] = 1;
  return l;
};
const HAIR = TIE / 2;

it('a tie is as wide as the rounding of the depths or of the positions, whichever is more', () => {
  expect(tieOf([-3, 10], [1, 2, -4])).toBe(tieOf([0], [0, -10, 0]));
  expect(tieOf([0, 0, 0], [0, 1, 2])).toBeGreaterThan(0); // a board seen head on
});

describe('who takes a pixel', () => {
  it('of two sides in one place the front, by a hair behind or before, whoever came first', () => {
    for (const z of [5 - HAIR, 5, 5 + HAIR]) {
      expect(takes(holding(true), 0, z, 0.1, 0.2, false, TIE)).toBe(true);
      expect(takes(holding(false), 0, z, 0.1, 0.2, true, TIE)).toBe(false);
    }
  });

  it('the nearer, where a front and a back meet at an edge: they are not one sheet', () => {
    for (const back of [true, false]) {
      expect(takes(holding(!back), 0, 5 - HAIR, 0.1, -0.2, back, TIE)).toBe(true);
      expect(takes(holding(!back), 0, 5 + HAIR, 0.1, -0.2, back, TIE)).toBe(false);
    }
  });

  it('the nearer of two that look the same way, and the first of equals', () => {
    for (const back of [true, false]) {
      expect(takes(holding(back), 0, 5 - HAIR, 0.1, 0.2, back, TIE)).toBe(true);
      expect(takes(holding(back), 0, 5, 0.1, 0.2, back, TIE)).toBe(false);
    }
  });

  it('the nearer beyond the tie, and anyone an empty pixel', () => {
    expect(takes(holding(false), 0, 5 - 2 * TIE, 0.1, 0.2, true, TIE)).toBe(true);
    expect(takes(holding(true), 0, 5 + 2 * TIE, 0.1, 0.2, false, TIE)).toBe(false);
    expect(takes(layerOf(new Float32Array([Infinity])), 0, 5, 0, 0, true, TIE)).toBe(true);
  });
});
