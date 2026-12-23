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
import { floatingParts } from './floating.ts';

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

  it('lets no ground hold what is grown: a claw off its paw, its tip on the floor', () => {
    const bear = (own: boolean, off: number, as: 'grown' | 'welded' = 'grown') =>
      defineAsset({
        name: 'bear',
        kind: 'prop',
        budget: { triangles: [99, 99, 99] },
        build: (ctx) => {
          const x = ctx.lod === 0 ? 0 : off;
          const claw = (y: number, d: number) => cube([0.1, 0.03, 0.03], [0.199 + d, y, 0]);
          ctx.part('leg', cube([0.3, 0.3, 1], [0, 0, 0]));
          const claws = own ? claw(0, x) : merge([claw(-0.1, 0), claw(0.1, x)]);
          ctx.part('claws', claws, { connect: { as } });
        },
      });
    for (const own of [false, true]) {
      expect(at(bear(own, 0.024), 1).map((f) => f.message)).toEqual([
        expect.stringMatching(/2\.[34] cm clear of 'leg'/),
      ]);
      expect(at(bear(own, 0), 1)).toEqual([]);
      // Anything else may stand on the ground on its own.
      expect(at(bear(own, 0.024, 'welded'), 1)).toEqual([]);
    }
  });

  it('takes the body for held where only a claw that came off it reaches the ground', () => {
    const crane = defineAsset({
      name: 'crane',
      kind: 'prop',
      budget: { triangles: [99, 99, 99] },
      build: (ctx) => {
        ctx.part('body', cube([1, 1, 1], [0, 0, 2]));
        ctx.part('head', cube([0.4, 0.4, 0.5], [0, 0, 2.95]));
        const off = ctx.lod === 0 ? 0.01 : -0.1;
        const claw = cube([0.1, 0.1, 2 + off], [0, 0, 0]);
        ctx.part('claw', claw, { connect: { as: 'grown' } });
      },
    });
    expect(at(crane, 1).map((f) => f.message)).toEqual([
      expect.stringMatching(/a piece of 'claw'.* 10\.0 cm clear of 'body'/),
    ]);
  });

  it('lets a body stand on legs grown out of it', () => {
    const stool = (short: number, near = short) =>
      defineAsset({
        name: 'stool',
        kind: 'prop',
        budget: { triangles: [99, 99, 99] },
        build: (ctx) => {
          const tall = 0.5 - (ctx.lod === 0 ? near : short);
          ctx.part('ball', cube([0.2, 0.2, 0.2], [2, 0, 0]));
          ctx.part('seat', cube([0.5, 0.5, 0.1], [0, 0, 0.5]));
          ctx.part('leg', cube([0.1, 0.1, tall], [0, 0, 0]), { connect: { as: 'grown' } });
          if (ctx.lod === 0 && short > 0) ctx.part('pin', cube([0.02, 0.02, 0.1], [0, 0, 0.45]));
        },
      });
    expect(at(stool(-0.01), 1)).toEqual([]);
    // The same 19 mm under the seat as at LOD0, where a pin bridged them; or new ones.
    expect(at(stool(0.019), 1)).toEqual([]);
    expect(at(stool(0.019, 0.002), 1)).not.toEqual([]);
  });

  it('advises only what the other gates accept', () => {
    // Up to 2 cm a rest may be declared, and then nothing is left to say.
    expect(at(lamp(0.015, {}, true), 1)[0]?.fix).toContain("connect: { as: 'rest' }");
    const rest = lamp(0.015, { connect: { as: 'rest' } }, true);
    expect(at(rest, 1)).toEqual([]);
    expect(floatingParts(compile(rest, { lod: 1 }))).toEqual([]);
    // Beyond, no word excuses it: a part that is `free` must still lie on something.
    const [wide] = at(lamp(0.3), 1);
    expect(wide?.fix).toContain('sink it 5.5 cm');
    expect(wide?.fix).not.toContain('connect:');
    const free = lamp(0.3, { connect: { as: 'free', why: 'dropped' } }, true);
    expect(floatingParts(compile(free, { lod: 1 }))).toHaveLength(1);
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

  it('stands what is grown on the ground when the asset has no body for it to have left', () => {
    const horns = (kind: 'prop' | 'creature', drop: number) =>
      defineAsset({
        name: 'horns',
        kind,
        budget: { triangles: [99, 99, 99] },
        build: (ctx) => {
          const connect = { as: 'grown' } as const;
          ctx.part('horn', cube([0.1, 0.1, 1], [0, 0, 0]), { connect });
          ctx.part('tip', cube([0.3, 0.3, 0.2], [0, 0, 0.9 + (ctx.lod === 0 ? 0 : drop)]), {
            connect,
          });
        },
      });
    for (const kind of ['prop', 'creature'] as const)
      for (const lod of [1, 2] as const) {
        expect(at(horns(kind, 0), lod)).toEqual([]);
        expect(at(horns(kind, 0.115), lod).map((f) => f.part)).toEqual(['tip']);
      }
  });
});
