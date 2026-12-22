// The life of one build: what ctx accepts while it runs, and nothing once it is over.

import { describe, expect, it } from 'bun:test';
import { compile } from './asset.ts';
import { type LooseContext, probe, said, tile, wrong } from './wrong-fixtures.ts';

const COVER = { target: 'hull', effect: 'rust', where: 'edges', lod: 0, amount: 0.1, actual: 0.1 };

describe('a ctx kept past its build', () => {
  it('may not add weathering to the finished asset', () => {
    let kept: LooseContext | undefined;
    const done = compile(
      probe((ctx) => {
        kept = ctx;
        ctx.part('hull', tile());
        ctx.weathered([{ ...COVER, area: 1, tolerance: 0.02 }]);
      }),
    );
    expect(said(() => kept?.weathered([COVER]))).toMatch(/weathered\(\) runs after the build/);
    expect(done.weather?.length).toBe(1);
  });

  it('is closed as well when the build threw', () => {
    let kept: LooseContext | undefined;
    const failing = probe((ctx) => {
      kept = ctx;
      ctx.part('Hull', tile());
    });
    expect(said(() => compile(failing))).toMatch(/not snake_case/);
    expect(said(() => kept?.group('late'))).toMatch(/runs after the build of 'probe'/);
  });
});

describe('placement', () => {
  it("an empty parent is no part's name, on sockets, emitters and instances too", () => {
    const inner = probe((ctx) => ctx.part('lid', tile()));
    const missing = /^T3D_PART_UNKNOWN: .* parents to ''/;
    expect(wrong((ctx) => ctx.part('a', tile(), { parent: '' }))).toMatch(missing);
    expect(wrong((ctx) => ctx.socket('s', { kind: 'seat', parent: '' }))).toMatch(missing);
    expect(wrong((ctx) => ctx.use(inner, { prefix: 'i', parent: '' }))).toMatch(missing);
  });

  it('a mesh returned by a build that added only a pivot is lost, so it is refused', () => {
    expect(
      wrong((ctx) => {
        ctx.group('pivot');
        return tile();
      }),
    ).toMatch(/returns a mesh and adds no part/);
  });
});
