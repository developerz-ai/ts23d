// Two wheels off their axis, one hanging on the other: the ways given must hold when both are gone.

import { describe, expect, it } from 'bun:test';
import { type CompiledAsset, compile, defineAsset, type Vec3 } from '../core/index.ts';
import { cylinder } from '../primitives/index.ts';
import { c } from './finding-fixtures.ts';
import { spinCentre } from './spin-centre.ts';

const disc = (at: Vec3) =>
  cylinder({ radius: 0.3, length: 0.1, segments: 24, axis: 'z', at: [...at], color: c });

describe('spin-centre, wheels on wheels', () => {
  it('moves a wheel that hangs on another once: followed, every fix is the last', () => {
    /** An axle, a wheel off by `a` on it, and one off by `b` on that, on a turned bracket. */
    const nested = (a: Vec3, b: Vec3, at: Vec3 = [0, 0, 0], on: Vec3 = [0, 0, 0]): CompiledAsset =>
      compile(
        defineAsset({
          name: 'nested',
          kind: 'prop',
          budget: { triangles: [999, 999, 999] },
          build: (ctx) => {
            ctx.group('axle', { at: [0, 0, 1], motion: { kind: 'spin', axis: [0, 0, 1], rps: 1 } });
            ctx.part('hub', disc([0, 0, -0.5]), { parent: 'axle' });
            ctx.part('outer', disc(a), { parent: 'axle', at });
            ctx.group('bracket', { parent: 'outer', yaw: Math.PI / 2 });
            // In the bracket's axes: its X is the axle's Y.
            const small = cylinder({ radius: 0.1, length: 0.1, segments: 24, axis: 'z', color: c });
            const p = small.positions;
            const [x, y] = [b[1], -b[0]];
            const inner = p.map((v, i) => v + ([x, y, 0.3][i % 3] ?? 0));
            ctx.part('inner', { ...small, positions: inner }, { parent: 'bracket', at: on });
          },
        }),
      );
    const fixes = (f: CompiledAsset) => spinCentre(f).map((x) => [x.part, x.fix.split(' m ')[0]]);
    // Off by the same: the outer one brings the inner one right.
    expect(fixes(nested([0.01, 0, 0], [0.01, 0, 0]))).toEqual([
      ['outer', "move 'outer' by [-0.01, 0, 0]"],
    ]);
    expect(fixes(nested([0.01, 0, 0], [0.01, 0, 0], [-0.01, 0, 0]))).toEqual([]);
    // Off by more: what is left of it, in the axes of its bracket.
    expect(fixes(nested([0.01, 0, 0], [0.01, 0.01, 0]))).toEqual([
      ['outer', "move 'outer' by [-0.01, 0, 0]"],
      ['inner', "move 'inner' by [-0.01, 0, 0]"],
    ]);
    expect(fixes(nested([0.01, 0, 0], [0.01, 0.01, 0], [-0.01, 0, 0], [-0.01, 0, 0]))).toEqual([]);
  });
});
