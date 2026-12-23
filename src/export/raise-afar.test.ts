// A street from so far that an engine has averaged the sheet until a row is a texel tall, and less: each
// material still has about its own colour, from the file's own sheet and vertex colours. As painted,
// the same rows were 3 to 26 times too bright.

import { afterAll, describe, expect, it } from 'bun:test';
import { compile, defineAsset, type Vec3 } from '../core/index.ts';
import {
  builtinMaterialsOnly,
  cellRect,
  DEFAULT_SHEET,
  defineMaterial,
  NATURAL,
  sheetFor,
  stripRect,
  type UvRect,
} from '../material/index.ts';
import {
  card,
  type Level,
  layerOf,
  mipsOf,
  sheetIn,
  shownBy,
  slab,
  texelAt,
  times,
} from './colour-fixtures.ts';
import { toGlb } from './glb.ts';

afterAll(builtinMaterialsOnly());
const PITCH = defineMaterial({
  id: 'raise_pitch',
  kind: 'noise',
  roughness: 0.9,
  albedo: '#20180f',
  albedo2: '#4a3018',
});

/** How many times too bright (or, below 1, too dark) `strip` is at each mip level from the one on
 *  where its row is a texel tall, by the channel that is worst. */
function farOff(levels: readonly Level[], colour: Vec3, own: Vec3, r: UvRect): number[] {
  const v = (r.v0 + r.v1) / 2;
  const us = Array.from({ length: 16 }, (_, i) => r.u0 + ((r.u1 - r.u0) * (i + 0.5)) / 16);
  const tall = Math.round(1 / (r.v1 - r.v0));
  return levels
    .filter((l) => l.size <= tall)
    .map((l) => {
      const sum = us
        .map((u) => texelAt(l, u, v))
        .reduce((s, t) => [s[0] + t[0], s[1] + t[1], s[2] + t[2]]);
      const ratio = times(sum, colour).map((x, c) => x / us.length / (own[c] || 1));
      return ratio.reduce((a, b) => (Math.max(b, 1 / b) > Math.max(a, 1 / a) ? b : a));
    });
}

describe('a street from afar', () => {
  const street = compile(
    defineAsset({
      name: 'street',
      kind: 'environment',
      budget: { triangles: [999, 999, 999] },
      build(ctx) {
        ctx.part('road', slab(2, 'asphalt'));
        ctx.part('trunk', slab(3, 'bark_oak'));
        ctx.part('leaf', card(cellRect('foliage_broadleaf'), 4), { surface: 'cutout' });
        ctx.part('tyre', slab(5, 'rubber'));
        ctx.part('own', slab(6, PITCH));
      },
    }),
  );
  const sheet = sheetFor(street, { ...DEFAULT_SHEET, size: 1024 });
  const glb = toGlb(street, { sheet });
  const levels = sheetIn(glb);
  const before = mipsOf(sheet.size, sheet.albedo);
  const at = (layer: number): Vec3 =>
    shownBy(glb).find((t) => layerOf(t) === layer)?.colour ?? NATURAL;
  const rows = {
    asphalt: [stripRect('asphalt'), 2, 1.8],
    bark: [stripRect('bark_oak'), 3, 2.1],
    leaves: [cellRect('foliage_broadleaf'), 4, 1.4],
    rubber: [stripRect('rubber'), 5, 1.5],
    pitch: [stripRect(PITCH), 6, 1.6],
  } as const;

  for (const [name, [rect, layer, most]] of Object.entries(rows))
    it(`shows ${name} within ${most} times its own colour at every level`, () => {
      const tall = Math.round(1 / (rect.v1 - rect.v0));
      const near = before.find((l) => l.size === tall) as Level;
      const mid = Array.from({ length: 16 }, (_, i) =>
        texelAt(near, rect.u0 + ((rect.u1 - rect.u0) * (i + 0.5)) / 16, (rect.v0 + rect.v1) / 2),
      );
      const own = [0, 1, 2].map(
        (c) => mid.reduce((s, t) => s + (t[c] ?? 0), 0) / mid.length,
      ) as unknown as Vec3;
      const off = farOff(levels, at(layer), own, rect);
      expect(off.length).toBeGreaterThan(3);
      expect(Math.max(...off)).toBeLessThan(most);
      expect(Math.min(...off)).toBeGreaterThan(1 / most);
      // As painted it was several times off, or this proves nothing.
      expect(Math.max(...farOff(before, NATURAL, own, rect))).toBeGreaterThan(3);
    });
});
