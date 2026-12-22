import { describe, expect, it } from 'bun:test';
import { type CompiledAsset, compile, defineAsset, merge } from '../core/index.ts';
import { box } from '../primitives/index.ts';
import { backs } from './backs.ts';
import { build, c, cube, flip } from './finding-fixtures.ts';
import { runQa } from './gates.ts';
import { insideOut } from './inside-out.ts';

/** A closed crate, and one whose lid the far LOD forgets. */
const crate = (lod: 0 | 1 | 2): CompiledAsset =>
  compile(
    defineAsset({
      name: 'crate',
      kind: 'prop',
      budget: { triangles: [12, 12, 12] },
      build: (ctx) =>
        ctx.part('crate', box({ size: [1, 1, 1], color: c, omit: ctx.lod === 2 ? ['top'] : [] })),
    }),
    { lod },
  );

describe('backs', () => {
  it('fails the build for an open shell, which no other gate finds, at the LOD that has it', () => {
    expect(runQa(crate(2)).map((f) => [f.code, f.part])).toEqual([['T3D_QA_BACKS', 'crate']]);
    expect([runQa(crate(0)), runQa(crate(1))]).toEqual([[], []]);
    expect(insideOut(crate(2))).toEqual([]);
  });

  it('says where, how much and what to do', () => {
    const [f] = backs(crate(2));
    expect(f?.message).toMatch(/100\.0 % of the asset in TOP, at \(-?\d\.\d\d, /);
    expect(f?.fix).toContain('backs.png');
    expect(f?.fix).toContain('open: true');
  });

  it('is content once the fix is followed: turned, given its inside, or declared', () => {
    const lid = box({ size: [1, 1, 1], color: c, omit: ['top'] });
    const wrong = build([['lid', flip(cube)]]);
    expect(backs(wrong)).toHaveLength(1);
    expect(backs(build([['lid', flip(flip(cube))]]))).toEqual([]);
    expect(backs(build([['lid', lid]]))).toHaveLength(1);
    expect(backs(build([['lid', merge([lid, flip(lid)])]]))).toEqual([]);
    const gaps = [{ parts: ['lid'] as const, why: 'crates are stacked', open: true }];
    expect(backs(build([['lid', lid]], { gaps }))).toEqual([]);
  });
});
