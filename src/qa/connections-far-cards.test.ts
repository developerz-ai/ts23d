// `connections-far` and cutout cards: where the edge of one shows is in its texture. It holds nothing,
// unless it stands in for what LOD0 builds.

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
import { floatingParts } from './floating.ts';

const cube = (size: Vec3, at: Vec3): Mesh => box({ size, at, color: c });
const at = (a: Asset, lod: Lod) => connectionsFar([compile(a, { lod: 0 }), compile(a, { lod })]);

describe('connections-far, cards', () => {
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

  it('lets a card hold what it stands in for: a lattice LOD0 builds in steel', () => {
    /** A top on a lattice; `wrapped`: on a column LOD2 drops, with a card round it at every LOD. */
    const tower = (wrapped: boolean, up = 0, top = true, group = false) =>
      defineAsset({
        name: 'tower',
        kind: 'prop',
        budget: { triangles: [99, 99, 99] },
        build: (ctx) => {
          ctx.part('base', cube([2, 2, 0.5], [0, 0, 0]));
          const card = wrapped || ctx.lod === 2;
          const off = ctx.lod === 2 ? up : 0;
          if (group && ctx.lod !== 2) ctx.group('lattice');
          else
            ctx.part('lattice', cube([1, card ? 0.01 : 1, 5], [0, 0, 0.45 + off]), {
              surface: card ? 'cutout' : 'opaque',
            });
          if (wrapped && ctx.lod !== 2) ctx.part('column', cube([0.4, 0.4, 5], [0, 0, 0.45]));
          if (up === 0 || top) ctx.part('top', cube([1, 1, 0.5], [0, 0, 5.4 + off]));
          if (up === 0 || top) ctx.part('flag', cube([0.1, 0.1, 1], [0, 0, 5.85 + off]));
        },
      });
    expect(at(tower(false), 2)).toEqual([]);
    expect(at(tower(true), 1)).toEqual([]);
    expect(at(tower(true), 2)).toHaveLength(1);
    // An empty group of that name at LOD0 built nothing.
    expect(at(tower(true, 0, true, true), 2)).toHaveLength(1);
    // It holds only when it is held: 10 m up it takes the top along, and alone it is a card again.
    expect(at(tower(false, 10), 2)[0]?.message).toContain("3 pieces of 'lattice', 'top', 'flag'");
    expect(at(tower(false, 10, false), 2)).toEqual([]);
  });

  it('counts the crown in the size of a tree, though it is cards', () => {
    const tree = (crown: number) =>
      defineAsset({
        name: 'tree',
        kind: 'prop',
        budget: { triangles: [99, 99, 99] },
        build: (ctx) => {
          const gap = ctx.lod === 0 ? 0 : 0.006;
          ctx.part('trunk', cube([0.3, 0.3, 1], [0, 0, 0]));
          ctx.part('fork', cube([0.1, 0.1, 0.4], [0, 0, 1 + gap]));
          ctx.part('leaves', cube([crown, 0.01, 1], [0, 0, 1.2]), { surface: 'cutout' });
        },
      });
    // 6 mm is under half a pixel on a tree 20 m wide at LOD1, and plain to see on one 1 m wide.
    expect(at(tree(20), 1)).toEqual([]);
    expect(at(tree(1), 1)).toHaveLength(1);
  });

  it('lets no card hold anything: a claw that only its fur touches hangs in the air', () => {
    const paw = (own: boolean, off: number, fur = true) =>
      defineAsset({
        name: 'paw',
        kind: 'prop',
        budget: { triangles: [99, 99, 99] },
        build: (ctx) => {
          const x = ctx.lod === 0 ? 0 : off;
          const pad = cube([0.3, 0.3, 0.3], [0, 0, 0]);
          const claw = cube([0.1, 0.04, 0.04], [0.199 + x, 0, 0.1]);
          if (own) ctx.part('claw', claw);
          ctx.part('paw', own ? pad : merge([pad, claw]));
          if (fur) ctx.part('fur', cube([0.4, 0.001, 0.2], [0.1, 0, 0.05]), { surface: 'cutout' });
        },
      });
    for (const own of [false, true])
      for (const lod of [1, 2] as const) {
        const [f, ...more] = at(paw(own, 0.024), lod);
        expect(more).toEqual([]);
        expect(f?.message).toMatch(/2\.[34] cm clear of 'paw'/);
        expect(at(paw(own, 0), lod)).toEqual([]);
      }
    // With no card to fool it, floating-parts says it, and it is said once.
    expect(at(paw(true, 0.024, false), 1)).toEqual([]);
    expect(floatingParts(compile(paw(true, 0.024, false), { lod: 1 }))).toHaveLength(1);
  });
});
