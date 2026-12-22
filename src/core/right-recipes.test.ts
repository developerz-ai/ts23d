// Recipes that look like a mistake and are not: every guard must let them through. A refusal here
// costs an author a working asset, so a guess about what they meant is never enough.

import { describe, expect, it } from 'bun:test';
import { compile, defineAsset } from './asset.ts';
import { type Clip, checkClips } from './clip.ts';
import type { Asset } from './definition.ts';
import { defineFamily } from './family.ts';
import { place } from './transform.ts';
import { said, tile, wrong } from './wrong-fixtures.ts';

const budget = { triangles: [9, 9, 9] } as const;

describe('ctx.use', () => {
  it('nests a long chain of different assets', () => {
    let top: Asset | undefined;
    for (let i = 0; i < 100; i++) {
      const inner = top;
      top = defineAsset({
        name: `box_${i}`,
        kind: 'prop',
        budget,
        build(ctx) {
          ctx.group('lid');
          if (inner) ctx.use(inner, { prefix: 'c' });
        },
      });
    }
    const outer = top;
    expect(outer && compile(outer).parts.length).toBe(199);
  });

  it('lets an asset use itself with a smaller seed until it stops', () => {
    const doll: Asset = defineAsset({
      name: 'doll',
      kind: 'prop',
      budget,
      seed: 40,
      build(ctx) {
        ctx.group('body_shell');
        if (ctx.seed > 0) ctx.use(doll, { prefix: 'in', seed: ctx.seed - 1 });
      },
    });
    expect(compile(doll).parts.length).toBe(81);
  });
});

describe('numbers that satisfy their unit', () => {
  const sway = { kind: 'sway', axis: [0, 0, 1], hz: 1 };
  it('a sway or a limit of 1.57, 3.14 or 6.28 degrees', () => {
    for (const degrees of [1.57, 3.14, 6.28]) {
      expect(
        wrong((ctx) => ctx.part('reed', tile(), { at: [0, 0, 0], motion: { ...sway, degrees } })),
      ).toBe('none');
      expect(
        wrong((ctx) =>
          ctx.bone('b', {
            head: [0, 0, 0],
            tail: [0, 0, 1],
            limit: { axis: [0, 1, 0], min: 0, max: degrees },
          }),
        ),
      ).toBe('none');
    }
  });

  it('a golden-angle spiral: leaf 25 of `i * 2.4` radians is exactly 60', () => {
    expect(
      wrong((ctx) => {
        for (let i = 0; i < 200; i++) ctx.group(`leaf_${i}`, { yaw: i * 2.4 });
      }),
    ).toBe('none');
    for (let i = 0; i < 200; i++) expect(said(() => place(tile(), { yaw: i * 2.4 }))).toBe('none');
  });

  it('a bunker with walls 1 and 3 m thick', () => {
    for (const shell of [1, 3])
      expect(wrong((ctx) => ctx.part('bunker', tile(), { shell }), { physics: { shell } })).toBe(
        'none',
      );
  });
});

describe('a budget', () => {
  it('is a ceiling per LOD, in any order: QA counts the triangles', () => {
    expect(wrong((ctx) => ctx.part('a', tile()), { budget: { triangles: [100, 100, 300] } })).toBe(
      'none',
    );
  });
});

describe('a family', () => {
  interface Fence {
    readonly width: number;
    /** One width per bay; all bays share `width` when it is left out. */
    readonly widths?: readonly number[];
    readonly gate?: string | undefined;
  }
  const seen: Fence[] = [];
  const fence = defineFamily<Fence>({
    kind: 'prop',
    budget,
    defaults: { width: 1, gate: 'oak' },
    build: (_, p) => {
      seen.push(p);
    },
  });

  it('takes a typed parameter that has no default, however close its name is to one that has', () => {
    compile(fence.variant({ name: 'bays', params: { widths: [1, 2] } }));
    expect(seen.at(-1)?.widths).toEqual([1, 2]);
  });

  it('lets a variant switch an optional parameter off with undefined', () => {
    compile(fence.variant({ name: 'no_gate', params: { gate: undefined } }));
    expect(seen.at(-1)?.gate).toBeUndefined();
  });
});

describe('checkClips', () => {
  const clip: Clip = {
    name: 'open',
    seconds: 1,
    loop: false,
    tracks: [
      { part: 'lid', path: 'translation', times: Float32Array.of(0), values: new Float32Array(3) },
    ],
  };
  it('takes predicates as it always did, or maps, whose names give the suggestion', () => {
    const none = (): boolean => false;
    const is = (n: string): boolean => n === 'lid';
    expect(checkClips('crate', [clip], { bone: none, part: is })).toEqual([clip]);
    expect(said(() => checkClips('crate', [clip], { bone: none, part: none }))).toMatch(
      /keys part 'lid', which the asset does not have \|/,
    );
    const parts = new Map([['lids', 1]]);
    expect(said(() => checkClips('crate', [clip], { bone: new Map(), part: parts }))).toMatch(
      /does not have \(did you mean 'lids'\?\)/,
    );
  });
});
