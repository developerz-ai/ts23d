import { describe, expect, it } from 'bun:test';
import { dmath } from '../core/index.ts';
import { clawRoot } from './creature-feet.ts';

describe('clawRoot', () => {
  it('fails before D345: a toe under 3 mm still roots its claw with a positive radius, inside it', () => {
    const semi = [0.002, 0.0015, 0.0012] as const;
    const root = clawRoot([...semi], [0, 0, 0], [0.002, 0, 0], [1, 0, -0.5], 0.004);
    expect(root.radius).toBeGreaterThan(0);
    // The root centre sits within the knuckle's ellipsoid.
    const q = root.base.map((c, i) => c / (semi[i] ?? 1));
    expect(dmath.norm(q)).toBeLessThan(1);
  });

  it('keeps the 3 mm burial and the knuckle-limited radius on a toe that has room', () => {
    const root = clawRoot([0.02, 0.012, 0.015], [0, 0, 0], [0.02, 0, 0], [1, 0, -0.9], 0.05);
    expect(root.radius).toBeCloseTo(0.012 - 0.003, 9);
    expect(root.sunk).toBeGreaterThan(0);
  });

  // A bear's paws mesh at 12 mm: the flat faces of a toe cut 3 mm inside its ellipsoid, and the
  // claw's root ring showed.
  it('sinks the root half a mesh cell on a coarse toe', () => {
    const semi = [0.048, 0.017, 0.027] as const;
    const at = (wide: number, cell: number) =>
      clawRoot([...semi], [0, 0, 0], [0.024, 0, -0.006], [0.75, 0, -0.66], wide, cell);
    // A claw as wide as its toe: the root keeps half a cell of flesh round it, not the usual 3 mm.
    expect(semi[1] - at(0.05, 0).radius).toBeCloseTo(0.003, 9);
    expect(semi[1] - at(0.05, 0.012).radius).toBeCloseTo(0.006, 9);
    // A slim one keeps its width and goes further in: on fine cells it need not.
    expect(at(0.01, 0).sunk).toBe(0);
    expect(at(0.01, 0.012).sunk).toBeGreaterThan(0.005);
    expect(at(0.01, 0.004)).toEqual(at(0.01, 0));
  });
});
