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
import { connectionsFar, farGap, pixelAt } from './connections-far.ts';
import { c } from './finding-fixtures.ts';

const cube = (size: Vec3, at: Vec3): Mesh => box({ size, at, color: c });
type Extra = Record<string, unknown>;
/** A 4 m lamp post whose globe stands `gap` under its dome from LOD1 on, whole at LOD0. */
const lamp = (gap: number, extra: Extra = {}, own = false) =>
  defineAsset({
    name: 'lamp',
    kind: 'prop',
    budget: { triangles: [999, 999, 999] },
    build: (ctx) => {
      const dome = cube([0.4, 0.4, 0.1], [0, 0, 3.9]);
      const drop = ctx.lod === 0 ? 0 : gap;
      const globe = cube([0.3, 0.3, 0.3], [0.05, 0, 3.6 - drop]);
      const post = merge([cube([0.05, 0.05, 3.9], [-0.18, 0, 0]), dome]);
      if (own) ctx.part('post', post);
      if (own) ctx.part('globe', globe, extra);
      else ctx.part('lantern', merge([post, globe]), extra);
    },
  });
const at = (a: Asset, lod: Lod) => connectionsFar([compile(a, { lod: 0 }), compile(a, { lod })]);

describe('connections-far', () => {
  it('flags a globe that hangs under its dome with daylight between', () => {
    const [f, ...more] = at(lamp(0.012), 2);
    expect(more).toEqual([]);
    expect(f?.code).toBe('T3D_CONNECT_FAR');
    expect(f?.message).toContain("LOD2: a piece of 'lantern'");
    expect(f?.message).toContain("1.2 cm clear of 'lantern'");
    expect(f?.fix).toContain('at LOD2 sink it 1.2 cm');
    expect(at(lamp(0.012), 0)).toEqual([]);
  });

  it('flags a piece beyond the reach of the contact sweep, and a part under the 2 cm of floating-parts', () => {
    // The post beside it is nearer than the dome above.
    expect(at(lamp(0.3), 1)[0]?.message).toContain("5.5 cm clear of 'lantern'");
    expect(at(lamp(0.015, {}, true), 1).map((f) => f.part)).toEqual(['globe']);
  });

  it('measures from the piece of a cluster that comes closest, not from its largest', () => {
    // A tank on a bracket that ends 10 cm short of its axle: the tank itself is 60 cm up.
    const tender = defineAsset({
      name: 'tender',
      kind: 'prop',
      budget: { triangles: [99, 99, 99] },
      build: (ctx) => {
        const tank = merge([cube([2, 1, 1], [0, 0, 1]), cube([0.2, 0.2, 0.51], [0, 0, 0.5])]);
        ctx.part('body', merge([cube([0.4, 0.4, 0.4], [0, 0, 0]), tank]));
      },
    });
    expect(at(tender, 2)[0]?.message).toContain('10.0 cm clear of');
  });

  it('allows what nobody sees: half a pixel at the best look, wider at the farther LOD', () => {
    expect(farGap(4, 2)).toBeGreaterThan(4 * farGap(4, 1));
    // 6 mm is nothing on a 4 m lamp at LOD2, and a line of daylight at LOD1.
    expect(at(lamp(0.006), 2)).toEqual([]);
    expect(at(lamp(0.006), 1)).toHaveLength(1);
  });

  it('knows a shut line: the gap LOD0 shows as well, though its hinge is dropped', () => {
    const cabinet = (line: number, near = line) =>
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
        },
      });
    expect(at(cabinet(0.008), 1)).toEqual([]);
    // The door stood 3 mm off at LOD0: 12 mm is a new gap. What hangs on it goes with it.
    expect(at(cabinet(0.012, 0.003), 1).map((f) => f.message)).toEqual([
      expect.stringContaining("2 pieces of 'door', 'handle'"),
    ]);
  });

  it('asks for a touch, not for a joint: a corner is enough', () => {
    const corner = defineAsset({
      name: 'corner',
      kind: 'prop',
      budget: { triangles: [99, 99, 99] },
      build: (ctx) => {
        const top = cube([0.5, 0.5, 0.5], [0.499, 0.499, 0.999]);
        ctx.part('body', merge([cube([0.5, 0.5, 1], [0, 0, 0]), top]));
      },
    });
    expect(at(corner, 1)).toEqual([]);
  });

  it('leaves alone a declared rest within 2 cm, a free part, and a speck under a pixel', () => {
    expect(at(lamp(0.012, { connect: { as: 'rest' } }, true), 2)).toEqual([]);
    expect(at(lamp(0.3, { connect: { as: 'free', why: 'a floating lamp' } }, true), 1)).toEqual([]);
    const speck = defineAsset({
      name: 'speck',
      kind: 'prop',
      budget: { triangles: [99, 99, 99] },
      build: (ctx) => {
        const s = 0.8 * pixelAt(4, 2);
        ctx.part('body', merge([cube([0.5, 0.5, 4], [0, 0, 0]), cube([s, s, s], [0.6, 0, 2])]));
      },
    });
    expect(at(speck, 2)).toEqual([]);
    expect(at(speck, 1)).toHaveLength(1);
  });

  it('leaves alpha-cut cards alone: the edge that shows is in their texture', () => {
    const tree = (surface: 'cutout' | 'opaque') =>
      defineAsset({
        name: 'tree',
        kind: 'prop',
        budget: { triangles: [99, 99, 99] },
        build: (ctx) => {
          const y = ctx.lod === 0 ? 0.15 : 0.5;
          ctx.part('trunk', cube([0.3, 0.3, 4], [0, 0, 0]));
          ctx.part('fork', cube([0.1, 0.1, 0.4], [0, 0, 3.9]));
          const crown = merge([cube([1, 0.01, 1], [0, y, 4]), cube([1, 0.01, 1], [0, -y, 4])]);
          ctx.part('leaves', crown, { surface });
        },
      });
    expect(at(tree('cutout'), 2)).toEqual([]);
    expect(at(tree('opaque'), 2)).toHaveLength(2);
  });

  it('lets a long thing have its wider allowance through a chain of pieces', () => {
    // 60 m of pipe in lengths 5 cm apart: under half a pixel at LOD2, each held by the last.
    const pipe = defineAsset({
      name: 'pipe',
      kind: 'prop',
      budget: { triangles: [999, 999, 999] },
      build: (ctx) => {
        const lengths = [0, 1, 2].map((i) => cube([19.95, 0.5, 0.5], [i * 20, 0, 3]));
        ctx.part('run', merge([cube([0.5, 0.5, 3], [0, 0, 0]), ...lengths]));
      },
    });
    expect(at(pipe, 2)).toEqual([]);
    expect(at(pipe, 1)).toHaveLength(2);
  });
});
