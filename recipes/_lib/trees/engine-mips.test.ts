// How much leaf an engine's plain mips keep. Failure first: the share was read off the whole strip, so a
// card laid on hair-thin strokes passed on the strength of the broad leaf painted beside it.

import { describe, expect, it } from 'bun:test';
import {
  type CompiledAsset,
  compile,
  defineAsset,
  defineMaterial,
  MeshBuilder,
  mappedOnto,
  stripRect,
} from '@developerz.ai/ts23d';
import { cellPainter, cellUv } from '../surface/cells.ts';
import { stripLeft } from './engine-mips.ts';

/** Two cells: a broad leaf, and strokes a texel wide with three texels of nothing between them. */
const CELLS = 2;
const STRIP = defineMaterial({
  id: 'mip_test_leaves',
  row: 6,
  kind: 'flat',
  scaleMetres: 1,
  spanMetres: 64,
  roughness: 0.6,
  paint: cellPainter(CELLS, (a, v, _n, cell) => {
    const broad = 0.4 - Math.abs(v - 0.5);
    const x = a * 256;
    const stroke = 0.125 - Math.abs(x - Math.floor(x) - 0.5);
    return {
      color: [0.5, 0.5, 0.5],
      inside: cell === 0 ? broad : stroke,
      relief: 0,
      rough: 0.6,
    };
  }),
  description: 'A broad leaf beside hair-thin strokes, for a test.',
});

/** Two columns of texels in every eight, on the exported sheet. */
const STRIPES = defineMaterial({
  id: 'mip_test_stripes',
  row: 7,
  kind: 'flat',
  scaleMetres: 1,
  spanMetres: 64,
  roughness: 0.6,
  paint: cellPainter(1, (a) => ({
    color: [0.5, 0.5, 0.5],
    inside: [2, 5].includes(Math.floor(a * 2048) % 8) ? 1 : -1,
    relief: 0,
    rough: 0.6,
  })),
  description: 'Thin stripes at an even spacing, for a test.',
});

/** A tree of one card, on `across` (0..1) of a cell, or of all of `strip`. */
const card = (
  cell: number,
  [from, to]: readonly [number, number],
  strip: typeof STRIP = STRIP,
): CompiledAsset =>
  compile(
    defineAsset({
      name: `mip_card_${cell}_${from * 10}`,
      kind: 'vegetation',
      budget: { triangles: [10, 10, 10] },
      build(ctx) {
        const row = stripRect(strip);
        const uv =
          strip === STRIP
            ? cellUv(STRIP, CELLS)
            : (_: number, x: number, y: number) =>
                [x, row.v0 + (row.v1 - row.v0) * (0.2 + 0.6 * y)] as const;
        const b = new MeshBuilder();
        const ids = (
          [
            [0, from],
            [1, from],
            [1, to],
            [0, to],
          ] as const
        ).map(([x, y]) =>
          b.vertex({ p: [x, 0, y], n: [0, -1, 0], uv: uv(cell, x, y), color: [1, 1, 1] }),
        );
        b.quad(ids[0] ?? 0, ids[1] ?? 0, ids[2] ?? 0, ids[3] ?? 0);
        ctx.part('leaves', mappedOnto(b.build(), strip));
      },
    }),
  );

describe('stripLeft', () => {
  it('keeps a broad leaf and loses hair-thin strokes, whatever is painted beside them', () => {
    for (const left of stripLeft(card(0, [0, 1]))) expect(left).toBeGreaterThan(0.75);
    expect(stripLeft(card(1, [0, 1]))[1]).toBeLessThan(0.2);
  });
  it('sees stripes that stand as evenly as its own looks', () => {
    // Failure first: 24 looks along a card met none of a quarter of its texels, and it "showed no leaf".
    const [half, quarter] = stripLeft(card(0, [0, 1], STRIPES));
    // Two columns in eight are two in four of the next mip, each half painted, and none of the one after.
    expect(half).toBeCloseTo(2, 1);
    expect(quarter).toBe(0);
  });
  it('refuses a card that shows no leaf at all', () => {
    expect(() => stripLeft(card(0, [0, 0.05]))).toThrow(/shows no leaf/);
  });
});
