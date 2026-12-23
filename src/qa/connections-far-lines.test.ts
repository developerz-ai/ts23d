// `connections-far` and shut lines: a gap up to 2 cm that LOD0 has between the same two parts is the
// design, whatever held the parts together there.

import { describe, expect, it } from 'bun:test';
import {
  type Asset,
  compile,
  defineAsset,
  type Lod,
  type Mesh,
  merge,
  type Vec3,
} from '../core/index.ts';
import { box } from '../primitives/index.ts';
import { connectionsFar } from './connections-far.ts';
import { c } from './finding-fixtures.ts';

const cube = (size: Vec3, at: Vec3): Mesh => box({ size, at, color: c });
/** A cabinet whose door stands `line` off its case (`near` at LOD0, hinged there), and at LOD1 a post. */
const cabinet = (line: number, near = line, post?: Mesh) =>
  defineAsset({
    name: 'cabinet',
    kind: 'prop',
    budget: { triangles: [99, 99, 99] },
    build: (ctx) => {
      const gap = ctx.lod === 0 ? near : line;
      ctx.part('case', cube([0.5, 1, 1], [0, 0, 0]));
      ctx.part('door', cube([0.03, 0.9, 0.8], [0.265 + gap, 0, 0.1]));
      ctx.part('handle', cube([0.03, 0.1, 0.1], [0.294 + gap, 0, 0.4]));
      if (ctx.lod === 0) ctx.part('hinge', cube([0.02 + gap, 0.05, 0.1], [0.25, 0.3, 0.4]));
      else if (post) ctx.part('post', post);
    },
  });
const at = (a: Asset, lod: Lod) => connectionsFar([compile(a, { lod: 0 }), compile(a, { lod })]);

describe('connections-far, shut lines', () => {
  it('knows a shut line: the gap LOD0 shows as well, though its hinge is dropped', () => {
    expect(at(cabinet(0.008), 1)).toEqual([]);
    // The door stood 3 mm off at LOD0: 12 mm is a new gap. What hangs on it goes with it.
    expect(at(cabinet(0.012, 0.003), 1).map((f) => f.message)).toEqual([
      expect.stringContaining("2 pieces of 'door', 'handle'"),
    ]);
    // It stood 5 cm off, on a hinge that is gone: that was no shut line, and 12 mm is none now.
    expect(at(cabinet(0.012, 0.05), 1)).toHaveLength(1);
  });

  it('knows a line so narrow that LOD0 counts it as touching, on a door drawn thinner there', () => {
    /** A door `line` off its case; at LOD1 a sheet, which has to come closer to count as touching. */
    const hatch = (line: number, near = line) =>
      defineAsset({
        name: 'hatch',
        kind: 'prop',
        budget: { triangles: [99, 99, 99] },
        build: (ctx) => {
          const gap = ctx.lod === 0 ? near : line;
          const deep = ctx.lod === 0 ? 0.03 : 0.006;
          ctx.part('case', cube([0.5, 1, 1], [0, 0, 0]));
          ctx.part('door', cube([deep, 0.9, 0.8], [0.25 + deep / 2 + gap, 0, 0.1]));
        },
      });
    for (const mm of [2, 2.5, 3, 3.5, 4, 4.5, 5, 6, 8])
      expect(at(hatch(mm / 1000), 1).map((f) => [mm, f.message])).toEqual([]);
    expect(at(hatch(0.012, 0.004), 1)).toHaveLength(1);
  });

  it('leaves a shut line alone when there is no LOD0 to ask, and still finds what hangs', () => {
    const only = (a: Asset) => connectionsFar(([1, 2] as const).map((lod) => compile(a, { lod })));
    expect(only(cabinet(0.008))).toEqual([]);
    // What stands 5 cm off is nobody's shut line.
    expect(only(cabinet(0.05)).map((f) => f.message.slice(17, 22))).toEqual(['LOD1:', 'LOD2:']);
  });

  it('knows the shut line though something nearer stands beside it at the far LOD', () => {
    const post = cube([0.03, 0.05, 1], [0.265 + 0.008 + 0.03 + 0.006, -0.3, 0]);
    expect(at(cabinet(0.008, 0.008, post), 1)).toEqual([]);
  });

  it('measures the gap at LOD0 from the smallest piece too: a tab that touched holds no more', () => {
    const door = (tab: number) =>
      defineAsset({
        name: 'door',
        kind: 'prop',
        budget: { triangles: [999, 999, 999] },
        build: (ctx) => {
          ctx.part('case', cube([0.5, 2, 2], [0, 0, 0]));
          const panels = Array.from({ length: 12 }, (_, i) =>
            cube([0.03, 0.31, 0.31], [0.275, (i % 4) * 0.3 - 0.45, 0.4 + Math.floor(i / 4) * 0.3]),
          );
          const off = ctx.lod === 0 ? 0 : tab;
          const held = cube([0.04 - off, 0.03, 0.03], [0.27 + off / 2, 0, 0.6]);
          ctx.part('door', merge([...panels, held]));
        },
      });
    expect(at(door(0), 1)).toEqual([]);
    expect(at(door(0.01), 1).map((f) => f.part)).toEqual(['door']);
  });
});
