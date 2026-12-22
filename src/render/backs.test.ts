// The picture must show in magenta what the count found, in the panel of the LOD and view that has
// it, and nowhere else.

import { expect, it } from 'bun:test';
import { type CompiledAsset, compile, defineAsset, type IntendedGap } from '../core/index.ts';
import { decodePng } from '../material/index.ts';
import { box } from '../primitives/index.ts';
import { backsSheet, caption } from './backs.ts';
import { textWidth } from './font.ts';

/** A crate whose lid is missing at LOD2 alone. */
const crate = (gaps: readonly IntendedGap[] = []): CompiledAsset[] => {
  const asset = defineAsset({
    name: 'crate',
    kind: 'prop',
    budget: { triangles: [12, 12, 12] },
    gaps,
    build: (ctx) =>
      ctx.part(
        'body',
        box({
          size: [1, 1, 1],
          color: [0.5, 0.35, 0.2],
          ...(ctx.lod === 2 ? { omit: ['top'] as const } : {}),
        }),
      ),
  });
  return ([0, 1, 2] as const).map((lod) => compile(asset, { lod }));
};

/** Of the panel's 480 × 480 pixels under its label, those `is` picks. */
function pixels(
  png: Uint8Array,
  lod: number,
  view: number,
  is: (rgb: number[]) => boolean,
): number {
  const { width, data } = decodePng(png);
  let n = 0;
  for (let y = lod * 520 + 30; y < lod * 520 + 480; y++)
    for (let x = view * 480; x < view * 480 + 480; x++) {
      const k = (y * width + x) * 4;
      if (is([...data.subarray(k, k + 3)])) n++;
    }
  return n;
}
const magenta = ([r = 0, g = 0, b = 0]: number[]): boolean => r > 180 && g < 40 && b > 130;
const blue = ([r = 0, g = 0, b = 0]: number[]): boolean => r < 60 && g < 140 && b > 180;
const TOP = 3;

it('paints the missing lid magenta at the LOD that lacks it, and reports its share', () => {
  const { png, backs } = backsSheet(crate());
  expect(pixels(png, 2, TOP, magenta)).toBeGreaterThan(150_000);
  expect([0, 1].map((lod) => pixels(png, lod, TOP, magenta))).toEqual([0, 0]);
  expect(backs.map((b) => [b.lod, b.views[TOP]?.share])).toEqual([
    [0, 0],
    [1, 0],
    [2, 1],
  ]);
  expect(backs[2]?.views[TOP]?.parts.map((p) => p.part)).toEqual(['body']);
});

it('paints a declared opening blue', () => {
  const { png, backs } = backsSheet(crate([{ parts: ['body'], why: 'stacked', open: true }]));
  expect([pixels(png, 2, TOP, magenta), backs[2]?.views[TOP]?.share]).toEqual([0, 0]);
  expect(pixels(png, 2, TOP, blue)).toBeGreaterThan(150_000);
});

it('names the worst fault under a panel, not a larger back that may show', () => {
  const at = [0, 0, 0] as const;
  const joint = { part: 'joint', share: 0.3, area: 1, at, why: 'the next wall' };
  const lid = { part: 'lid', share: 0.05, area: 1, at };
  expect(caption({ view: 'TOP', share: 0.05, parts: [joint, lid] })).toBe('5.0% lid');
  expect(caption({ view: 'TOP', share: 0, parts: [joint] })).toBe('0.0% joint (OPEN)');
  expect(caption({ view: 'TOP', share: 0, parts: [] })).toBe('0.0%');
});

it('refuses a sheet of nothing', () => {
  expect(() => backsSheet([])).toThrow(/T3D_RENDER_OPTIONS.*no LOD/);
});

it('writes the same bytes twice', () => {
  expect(backsSheet(crate()).png).toEqual(backsSheet(crate()).png);
  expect(textWidth('LOD0 3/4 FRONT', 3)).toBeLessThan(480);
});
