import { expect, it } from 'bun:test';
import { compile, defineAsset, Ts23dError } from '../core/index.ts';
import { box } from '../primitives/index.ts';
import { blueprint } from './blueprint.ts';
import { icon } from './icon.ts';
import { checkBeautyOptions, parseSize } from './options.ts';
import { contactSheet } from './sheet.ts';
import { thumbnail } from './thumbnail.ts';

const codeOf = (f: () => unknown): string | undefined => {
  try {
    f();
  } catch (e) {
    if (e instanceof Ts23dError) return `${e.code}|${e.fix ? 'fix' : ''}`;
  }
  return undefined;
};

it('rejects malformed and out-of-range sizes with a code and a fix', () => {
  for (const bad of ['1600', '0x900', '1600x9', 'axb', '99999x10', ''])
    expect(codeOf(() => parseSize(bad))).toBe('T3D_RENDER_OPTIONS|fix');
});

it('rejects bad angles, fov and supersampling', () => {
  expect(codeOf(() => checkBeautyOptions({ elDeg: 95 }))).toBe('T3D_RENDER_OPTIONS|fix');
  expect(codeOf(() => checkBeautyOptions({ fovDeg: 1 }))).toBe('T3D_RENDER_OPTIONS|fix');
  expect(codeOf(() => checkBeautyOptions({ azDeg: Number.NaN }))).toBe('T3D_RENDER_OPTIONS|fix');
  expect(codeOf(() => checkBeautyOptions({ supersample: 5 }))).toBe('T3D_RENDER_OPTIONS|fix');
  for (const window of [
    { x: 0.5, y: 0.5, zoom: 0.5 },
    { x: Number.NaN, y: 0.5, zoom: 2 },
  ])
    expect(codeOf(() => checkBeautyOptions({ window }))).toBe('T3D_RENDER_OPTIONS|fix');
});

it('parses WxH and fills defaults', () => {
  expect(parseSize('800x450')).toEqual({ width: 800, height: 450 });
  expect(checkBeautyOptions({})).toEqual({
    width: 1600,
    height: 900,
    azDeg: -35,
    elDeg: 18,
    fovDeg: 30,
    supersample: 2,
  });
});

it('refuses an image size that is no whole number of pixels, for every image', () => {
  const cube = compile(
    defineAsset({
      name: 'cube',
      kind: 'prop',
      budget: { triangles: [12, 12, 12] },
      build: (ctx) => ctx.part('body', box({ size: [1, 1, 1], color: [0.6, 0.2, 0.2] })),
    }),
  );
  for (const n of [0, -64, 300.5, Number.NaN, 1e6])
    for (const draw of [
      () => contactSheet(cube, { cell: n }),
      () => thumbnail(cube, { size: n }),
      () => blueprint(cube, { panel: n }),
      () => icon(cube, { size: n }),
    ])
      expect(codeOf(draw)).toBe('T3D_RENDER_OPTIONS|fix');
});
