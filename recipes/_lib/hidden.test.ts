// `hidden` sees what a camera would: a sheet through the floor fails, the same sheet above it passes.
// Failure first: the roadster's toe boards hung 13 cm under its floor pan and every gate passed.

import { describe, expect, it } from 'bun:test';
import { box, compile, defineAsset, type Mesh, place } from '@developerz.ai/ts23d';
import { hidden } from './hidden.ts';

const GREY = [0.5, 0.5, 0.5] as const;
const at = (size: [number, number, number], p: [number, number, number]): Mesh =>
  place(box({ size, color: [...GREY] }), { at: p });

/** A 2 × 1 m floor pan with its underside at 0.1 m and one sheet of carpet, its low edge at `z`. */
const cabin = (z: number, floor: Mesh | null = at([2, 1, 0.02], [0, 0, 0.1])) =>
  compile(
    defineAsset({
      name: 'cabin',
      kind: 'prop',
      budget: { triangles: [100, 100, 100] },
      build(ctx) {
        ctx.part('floor_pan', floor);
        ctx.part('sill', at([2, 0.1, 0.3], [0, 0.55, 0.1]));
        ctx.part('carpet', at([0.012, 0.5, 0.5], [0, 0, z]));
      },
    }),
    { lod: 0 },
  );

describe('hidden', () => {
  it('fails a part that pokes through the floor, and says where', () => {
    const [finding, ...rest] = hidden('carpet', '-Z')(cabin(0));
    expect(rest).toEqual([]);
    expect(finding?.part).toBe('carpet');
    expect(finding?.message).toContain('from -Z');
    expect(finding?.message).toContain('0.000] m');
  });
  it('fails a part seen through a missing floor', () =>
    expect(hidden('carpet', '-Z')(cabin(0.2, null))).toHaveLength(1));
  it('fails a name that matches nothing: a renamed part must not switch the check off', () => {
    const [finding, ...rest] = hidden('carpets', '-Z')(cabin(0));
    expect(rest).toEqual([]);
    expect(finding?.message).toContain("no part matches 'carpets'");
  });
  it('passes the same part above the floor', () =>
    expect(hidden('carpet', '-Z')(cabin(0.12))).toEqual([]));
});
