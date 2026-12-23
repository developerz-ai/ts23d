// A sheet with two sides is two sheets in one place, one turned: an engine culls the turned one, so
// from either side the eye sees one colour. Every renderer must agree; each once mixed the two, a
// pixel of one and a pixel of the other, as the rounding of its depths fell.

import { describe, expect, it } from 'bun:test';
import {
  type CompiledAsset,
  compile,
  defineAsset,
  type Mesh,
  merge,
  type Vec3,
} from '../core/index.ts';
import { DEFAULT_SHEET, decodePng, type PaintedSheet, sheetFor } from '../material/index.ts';
import { cell, planar, tiled } from '../primitives/index.ts';
import { renderBeauty } from './beauty.ts';
import { partMasks } from './part-masks.ts';
import { pathHero } from './path/path-hero.ts';
import { orthoCamera } from './raster.ts';
import { contactSheet } from './sheet.ts';
import { png } from './texture-set-fixtures.ts';
import { thumbnail } from './thumbnail.ts';

const RED: Vec3 = [0.8, 0.02, 0.02];
const BLUE: Vec3 = [0.02, 0.02, 0.8];
const GREEN: Vec3 = [0.05, 0.6, 0.05];

// Aslant and off the origin: no coordinate is a round number, so each depth is rounded its own way.
const at: Vec3 = [0.137, -0.713, 0.219];
const u: Vec3 = [0.271, 1.437, 0.013];
const v: Vec3 = [-0.531, 0.117, 1.293];
const sum = (...p: readonly Vec3[]): Vec3 =>
  p.reduce<Vec3>((s, q) => [s[0] + q[0], s[1] + q[1], s[2] + q[2]], [0, 0, 0]);
const A = at;
const B = sum(at, u);
const C = sum(at, u, v);
const D = sum(at, v);

/** Red where it looks forward (+X), blue where it looks back. */
const twoColoured = (m: Mesh): Mesh => ({
  ...m,
  colors: m.colors.map((_, i) => {
    const [r, g, b] = (m.normals[i - (i % 3)] ?? 0) > 0 ? RED : BLUE;
    return [r, g, b][i % 3] ?? 0;
  }),
});
const red = planar({ points: [A, B, C, D], color: RED });
/** The same place turned, and cut along the other diagonal. */
const blue = planar({ points: [B, A, D, C], color: BLUE });
/** Moved to its own pivot: what adds up to one place is rounded twice. */
const PIVOT: Vec3 = [0.31, 0.17, 0.05];
const pivoted: Mesh = { ...red, positions: red.positions.map((p, i) => p - (PIVOT[i % 3] ?? 0)) };

const asset = (parts: readonly Mesh[], textures = false): CompiledAsset =>
  compile(
    defineAsset({
      name: 'plate',
      kind: 'prop',
      budget: {
        triangles: [99, 99, 99],
        ...(textures ? { textureSets: { count: 1, size: 1024 } } : {}),
      },
      build(ctx) {
        parts.forEach((m, i) => {
          ctx.part(`plate_${i}`, m, {
            ...(i > 0 ? { at: PIVOT } : {}),
            ...(textures
              ? { textures: { name: 'white', albedo: png(4, () => [255, 255, 255]) } }
              : {}),
          });
        });
      },
    }),
  );

const both = { color: RED, doubleSided: true } as const;
const PLATES: Readonly<Record<string, CompiledAsset>> = {
  planar: asset([twoColoured(planar({ points: [A, B, C, D], ...both }))]),
  tiled: asset([twoColoured(tiled({ origin: at, u, v, segments: 3, ...both }))]),
  cell: asset([twoColoured(cell({ origin: at, u, v, cell: 'door_panel', ...both }))]),
  'two sheets by hand': asset([merge([blue, red])]),
  'two parts': asset([blue, pivoted]),
};
const sheet: PaintedSheet = sheetFor(Object.values(PLATES), { ...DEFAULT_SHEET, size: 512 });

/** Pixels that are clearly red and clearly blue; what is mixed by filtering is neither. */
function hues(px: Uint8Array, keep: (x: number) => boolean = () => true): [number, number] {
  const n: [number, number] = [0, 0];
  for (let i = 0; i < px.length; i += 4) {
    if (!keep(i / 4)) continue;
    const d = (px[i] ?? 0) - (px[i + 2] ?? 0);
    if (Math.abs(d) > 60) n[d > 0 ? 0 : 1]++;
  }
  return n;
}
/** Only the colour of the side the eye looks at. */
const only = ([r, b]: [number, number], side: 'red' | 'blue'): void => {
  expect(side === 'red' ? b : r).toBe(0);
  expect(side === 'red' ? r : b).toBeGreaterThan(100);
};
const AHEAD = { azDeg: -35, elDeg: 18, width: 96, height: 54 } as const;
const BEHIND = { ...AHEAD, azDeg: 145 } as const;

describe.each(Object.entries(PLATES))('a sheet with two sides: %s', (_, plate) => {
  it('is one colour from either side in the contact sheet and the thumbnail', () => {
    const { width, data } = decodePng(contactSheet(plate, { cell: 96 }));
    // Panels 3/4 FRONT and FRONT on the first row, 3/4 REAR in the middle of the second.
    const panel = (col: number, row: number) => (k: number) =>
      Math.floor((k % width) / 96) === col && Math.floor((Math.floor(k / width) - 40) / 96) === row;
    only(hues(data, panel(0, 0)), 'red');
    only(hues(data, panel(1, 0)), 'red');
    only(hues(data, panel(1, 1)), 'blue');
    only(hues(decodePng(thumbnail(plate, { size: 32 })).data), 'red');
    const view = { label: 'REAR', dir: [1, -0.75, -0.45], up: [0, 0, 1] } as const;
    only(hues(decodePng(thumbnail(plate, { size: 32, view })).data), 'blue');
  });

  it('is one colour from either side in the raster hero and the path traced one', () => {
    only(hues(renderBeauty(plate, { ...AHEAD, sheet }).rgba), 'red');
    only(hues(renderBeauty(plate, { ...BEHIND, sheet }).rgba), 'blue');
    const path = { sheet, spp: 2, denoise: false, floor: false } as const;
    only(hues(decodePng(pathHero(plate, { ...AHEAD, ...path })).data), 'red');
    only(hues(decodePng(pathHero(plate, { ...BEHIND, ...path })).data), 'blue');
  });
});

it('is one colour in the contact sheet with a texture set of its own', () => {
  const textured = asset([merge([blue, red])], true);
  const [r, b] = hues(
    decodePng(contactSheet(textured, { cell: 96 })).data,
    (k) => k % 288 < 96 && k < 288 * 136,
  );
  expect([r > 100, b]).toEqual([true, 0]);
});

// Every corner is as far from the eye as the middle of the asset: all depths are 0, or rounded to it.
it('the part masks take a camera whose method needs its object', () => {
  class Scaled {
    constructor(private readonly scale: number) {}
    project(p: Vec3): Vec3 {
      return [48 + p[1] * this.scale, 48 - p[2] * this.scale, -p[0]];
    }
  }
  const { ids } = partMasks(asset([red]), new Scaled(10), 96, 96);
  expect(ids.filter((id) => id === 0).length).toBeGreaterThan(100);
});

describe('a board with two sides, seen head on', () => {
  const corners: readonly Vec3[] = [
    [0, -1, 0],
    [0, 1, 0],
    [0, 1, 2],
    [0, -1, 2],
  ];
  const front = planar({ points: corners, color: RED });
  const back = planar({ points: corners.toReversed(), color: BLUE });
  /** Pixels of the panel FRONT +X. */
  const ahead = (a: CompiledAsset): [number, number] => {
    const { width, data } = decodePng(contactSheet(a, { cell: 96 }));
    return hues(data, (k) => Math.floor((k % width) / 96) === 1 && k < width * 136);
  };

  it.each([
    ['front first', [front, back]],
    ['back first', [back, front]],
  ])('is one colour, %s', (_, sides) => {
    only(ahead(asset([merge(sides)])), 'red');
    only(ahead(asset([merge(sides)], true)), 'red');
    only(hues(decodePng(thumbnail(asset([merge(sides)]), { size: 32 })).data), 'red');
  });

  it('as a pane of glass looks like its front alone', () => {
    const pane = (mesh: Mesh): Uint8Array => {
      const a = compile(
        defineAsset({
          name: 'pane',
          kind: 'prop',
          budget: { triangles: [99, 99, 99] },
          build: (ctx) => ctx.part('pane', mesh, { surface: 'glass' }),
        }),
      );
      const seen = { label: 'FRONT', dir: [-1, 0, 0], up: [0, 0, 1] } as const;
      const paint = sheetFor(a, { ...DEFAULT_SHEET, size: 512 });
      return decodePng(thumbnail(a, { size: 32, view: seen, sheet: paint })).data;
    };
    const alone = pane(front);
    expect(pane(merge([back, front]))).toEqual(alone);
    expect(pane(merge([front, back]))).toEqual(alone);
    expect(pane(planar({ points: corners, color: BLUE }))).not.toEqual(alone);
  });

  it('as a pane of glass over an opaque reverse is still seen from the front', () => {
    const seen = { label: 'FRONT', dir: [-1, 0, 0], up: [0, 0, 1] } as const;
    const shot = (pane: boolean): Uint8Array => {
      const a = compile(
        defineAsset({
          name: 'mirror',
          kind: 'prop',
          budget: { triangles: [99, 99, 99] },
          build(ctx) {
            ctx.part('paint', back);
            if (pane) ctx.part('pane', front, { surface: 'glass' });
          },
        }),
      );
      const paint = sheetFor(a, { ...DEFAULT_SHEET, size: 512 });
      return decodePng(thumbnail(a, { size: 32, view: seen, sheet: paint })).data;
    };
    expect(shot(true)).not.toEqual(shot(false));
  });

  it('as a pane of glass shows what is behind it, not its own opaque reverse', () => {
    const seen = { label: 'FRONT', dir: [-1, 0, 0], up: [0, 0, 1] } as const;
    const wall = planar({ points: corners.map(([, y, z]): Vec3 => [-1, y, z]), color: GREEN });
    const shot = (order: readonly ('wall' | 'paint' | 'pane')[]): Uint8Array => {
      const a = compile(
        defineAsset({
          name: 'window',
          kind: 'prop',
          budget: { triangles: [99, 99, 99] },
          build(ctx) {
            for (const name of order)
              if (name === 'pane') ctx.part(name, front, { surface: 'glass' });
              else ctx.part(name, name === 'wall' ? wall : back);
          },
        }),
      );
      const paint = sheetFor(a, { ...DEFAULT_SHEET, size: 512 });
      return decodePng(thumbnail(a, { size: 32, view: seen, sheet: paint })).data;
    };
    const clear = shot(['wall', 'pane']);
    expect(shot(['wall', 'paint', 'pane'])).toEqual(clear);
    expect(shot(['pane', 'paint', 'wall'])).toEqual(clear);
    expect(shot(['wall', 'paint'])).not.toEqual(clear);
  });

  it('is the part whose front the eye sees in the part masks', () => {
    const cam = orthoCamera({ label: '', dir: [-1, 0, 0], up: [0, 0, 1] }, [0, 0, 1], 4, 96);
    const two = compile(
      defineAsset({
        name: 'board',
        kind: 'prop',
        budget: { triangles: [99, 99, 99] },
        build(ctx) {
          ctx.part('back', back);
          ctx.part('front', front);
        },
      }),
    );
    const { ids } = partMasks(two, cam, 96, 96);
    expect(new Set(ids.filter((id) => id >= 0))).toEqual(new Set([1]));
  });
});

it('is the same part in the part masks whichever is drawn first, also of a large and a small one', () => {
  /** A square across the view, `half` metres each way, `x` towards the eye. */
  const square = (half: number, x: number): Vec3[] => [
    [x, -half, -half],
    [x, half, -half],
    [x, half, half],
    [x, -half, half],
  ];
  // Nearer than the rounding of the large one, farther than that of the small one.
  const large = planar({ points: square(400, 1e-4).toReversed(), color: BLUE });
  const small = planar({ points: square(1, 0), color: RED });
  const cam = orthoCamera({ label: '', dir: [-1, 0, 0], up: [0, 0, 1] }, [0, 0, 0], 0.8, 32);
  const shown = [
    [large, small],
    [small, large],
  ].map((order) => {
    const two = defineAsset({
      name: 'two',
      kind: 'prop',
      budget: { triangles: [99, 99, 99] },
      build(ctx) {
        for (const m of order) ctx.part(m === large ? 'large' : 'small', m);
      },
    });
    const { ids, parts } = partMasks(compile(two), cam, 32, 32);
    return [...new Set(ids)].map((id) => parts[id]);
  });
  expect(shown).toEqual([['small'], ['small']]);
});

it('is one part in the part masks: the one whose front the eye sees', () => {
  const seen = (dir: Vec3): Set<number> => {
    const cam = orthoCamera({ label: '', dir, up: [0, 0, 1] }, C, 4, 96);
    const { ids } = partMasks(asset([blue, pivoted]), cam, 96, 96);
    return new Set(ids.filter((id) => id >= 0));
  };
  expect(seen([-1, 0.3, -0.2])).toEqual(new Set([1]));
  expect(seen([1, 0.3, -0.2])).toEqual(new Set([0]));
});
