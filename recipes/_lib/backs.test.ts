// The count itself is tested beside `backMap` (src/core/backs.test.ts); here, what this adds: square
// metres, from the worst of eyes all round.

import { expect, it } from 'bun:test';
import { box, compile, defineAsset, type Surface } from '@developerz.ai/ts23d';
import { backOf, backsSeen } from './backs.ts';

const crate = (omit: readonly ('front' | 'back' | 'left' | 'right')[], surface?: Surface) =>
  compile(
    defineAsset({
      name: 'crate',
      kind: 'prop',
      budget: { triangles: [12, 12, 12] },
      build: (ctx) =>
        ctx.part(
          'crate',
          box({ size: [1, 1, 1], color: [1, 1, 1], omit }),
          surface ? { surface } : {},
        ),
    }),
    { lod: 0 },
  );

it('sees nothing on a closed body', () => {
  expect(backsSeen(crate([]), 0.01).size).toBe(0);
});

it('finds a missing side wherever it faces, as large as it looks', () => {
  for (const side of ['front', 'back', 'left', 'right'] as const) {
    const area = backsSeen(crate([side]), 0.01).get('crate') ?? 0;
    expect(area).toBeGreaterThan(0.5);
    expect(area).toBeLessThan(1);
  }
});

it('finds it on a part that says it is opaque too', () => {
  const [plain, said] = [crate(['front']), crate(['front'], 'opaque')];
  expect(backsSeen(plain, 0.01).size).toBe(1);
  expect(backsSeen(said, 0.01)).toEqual(backsSeen(plain, 0.01));
});

it('finds nothing where every part is a cutout or a pane', () => {
  for (const surface of ['cutout', 'glass'] as const)
    expect(backsSeen(crate(['front'], surface), 0.01).size).toBe(0);
});

it('refuses a part that is not there: it shows no back, and passed every limit', () => {
  expect(() => backOf(crate(['front']), 'crat', 0.01)).toThrow("crate has no mesh 'crat' at LOD0");
  expect(backOf(crate(['front']), 'crate', 0.01)).toBeGreaterThan(0.5);
  expect(backOf(crate([]), 'crate', 0.01)).toBe(0);
});
