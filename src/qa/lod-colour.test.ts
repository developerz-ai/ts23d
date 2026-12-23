// The colour of the whole must stay when an engine switches LODs; stripes may move and lettering go.

import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  type CompiledAsset,
  compile,
  defineAsset,
  encodePng,
  type Lod,
  type Mesh,
  merge,
  type PartOptions,
  type Vec3,
} from '../core/index.ts';
import { cellRect, hex } from '../material/index.ts';
import { box } from '../primitives/index.ts';
import { flip } from './finding-fixtures.ts';
import { LOD_COLOUR_WARN, type LodColour, lodColour, lodColourWarnings } from './lod-colour.ts';

type Part = readonly [string, Mesh, PartOptions?];
const ORANGE = hex('#aa5c31');
const PINK = hex('#b98a7c');
const GREY = hex('#808080');
const block = (color: Vec3, size: Vec3 = [1, 1, 1], at: Vec3 = [0, 0, 0]): Mesh =>
  box({ size, at, color });

/** LOD0 made of `near`, LOD2 of `far`. */
const pair = (near: readonly Part[], far: readonly Part[]): CompiledAsset[] => {
  const asset = defineAsset({
    name: 'thing',
    kind: 'prop',
    budget: { triangles: [9999, 9999, 9999], textureSets: { count: 1, size: 1024 } },
    build(ctx) {
      for (const [name, mesh, o] of ctx.lod === 0 ? near : far) ctx.part(name, mesh, o);
    },
  });
  return ([0, 2] as const).map((lod: Lod) => compile(asset, { lod }));
};
const compare = (near: readonly Part[], far: readonly Part[]): LodColour => {
  const [found] = lodColour(pair(near, far));
  if (!found) throw new Error('nothing compared');
  return found;
};

describe('lodColour', () => {
  it('tells a body that turns from orange to pink, with both colours, the view and the part', () => {
    const lods = pair([['coat', block(ORANGE)]], [['skin', block(PINK)]]);
    const [found] = lodColour(lods);
    expect(found?.lod).toBe(2);
    expect(found?.apart).toBeGreaterThan(20);
    expect(found?.most.part).toBe('skin');
    expect(found?.most.at.every((v) => Math.abs(v) <= 1.001)).toBe(true);
    const [w, ...more] = lodColourWarnings(lods);
    expect(more).toEqual([]);
    expect(w?.code).toBe('T3D_REVIEW_LOD_COLOUR');
    expect(w?.message).toMatch(
      /^LOD2 changes colour, \d+\.\d from LOD0 in 3\/4 (FRONT|REAR) .*#[0-9a-f]{6} turns #[0-9a-f]{6} over all, most on 'skin' at \(.*\) m, #[0-9a-f]{6} to #[0-9a-f]{6}$/,
    );
    expect(w?.fix).toContain("Give 'skin' at LOD2");
    const doc = readFileSync(join(import.meta.dir, '../../docs/architecture/errors.md'), 'utf8');
    expect(doc).toContain(`| \`${w?.code}\` |`);
  });

  it('names the region that moved most, not the one that stayed', () => {
    const legs = (color: Vec3): Mesh => block(color, [1, 1, 0.5]);
    const back = block(ORANGE, [1, 1, 0.5], [0, 0, 0.5]);
    const { most } = compare(
      [
        ['back', back],
        ['legs', legs(hex('#201a18'))],
      ],
      [
        ['back', back],
        ['legs', legs(hex('#a09890'))],
      ],
    );
    expect(most.part).toBe('legs');
    expect(most.at[2]).toBeLessThan(0.5);
  });

  it('lets stripes move and lettering go: their mean stays', () => {
    const [dark, light] = [hex('#3a3a3a'), hex('#c8c8c8')];
    const lid = block(GREY, [1, 1, 0.05], [0, 0, 1]);
    const striped = (first: number): Mesh =>
      merge([
        lid,
        ...Array.from({ length: 16 }, (_, i) =>
          block((i + first) % 2 ? dark : light, [1, 1, 1 / 16], [0, 0, i / 16]),
        ),
      ]);
    expect(compare([['wall', striped(0)]], [['wall', striped(1)]]).apart).toBeLessThan(1);
    const sign = block(hex('#ffffff'), [0.02, 0.2, 0.05], [0.5, 0, 0.5]);
    const wall = block(GREY);
    const { apart } = compare(
      [
        ['wall', wall],
        ['sign', sign],
      ],
      [['wall', wall]],
    );
    expect(apart).toBeLessThan(LOD_COLOUR_WARN);
  });

  it('counts what a card shows and lets one see through what is cut away', () => {
    const { u0, u1, v0, v1 } = cellRect('foliage_maple');
    // The body in a coat of cards: every face a leaf, both sides drawn.
    const uvs = (m: Mesh): Mesh => ({
      ...m,
      uvs: m.uvs.map((_, i) => [u0, v0, u1, v0, u1, v1, u0, v1][i % 8] ?? 0),
    });
    const body = block(hex('#202020'), [0.98, 0.98, 0.98], [0, 0, 0.01]);
    const coat: Part = ['coat', uvs(block([1, 1, 1])), { surface: 'cutout' }];
    const turned: Part = ['coat', flip(uvs(block([1, 1, 1]))), { surface: 'cutout' }];
    const bare = compare([['body', body], coat], [['body', body]]);
    expect(bare.apart).toBeGreaterThan(LOD_COLOUR_WARN);
    // Not all of it is leaf: the body shows between them, and not where alpha cuts nothing.
    const [name, cards] = coat;
    const solid = compare(
      [
        ['body', body],
        [name, cards],
      ],
      [['body', body]],
    );
    expect(bare.apart).toBeLessThan(solid.apart);
    expect(compare([['body', body], coat], [['body', body], turned]).apart).toBeLessThan(0.5);
  });

  it('counts the tone of the strip, a pane over what stands behind it, and no back', () => {
    const white: Vec3 = [1, 1, 1];
    const on = (strip: 'plain' | 'brick' | 'oak'): Part => [
      'wall',
      box({ size: [1, 1, 1], color: white, strip }),
    ];
    expect(compare([on('oak')], [on('plain')]).apart).toBeGreaterThan(LOD_COLOUR_WARN);
    const pane = (color: Vec3): Part => [
      'pane',
      block(color, [1.1, 1.1, 1.1], [0, 0, 0]),
      { surface: 'glass' },
    ];
    const wall: Part = ['wall', block(white)];
    const clear = compare([wall], [wall, pane([1, 1, 1])]).apart;
    const red = compare([wall], [wall, pane([1, 0, 0])]).apart;
    expect(clear).toBeLessThan(1);
    expect(red).toBeGreaterThan(LOD_COLOUR_WARN);
    expect(red).toBeLessThan(compare([wall], [['wall', block([1, 0, 0])]]).apart);
    // An engine draws no backs: the shell turned inside out round the wall is not there.
    const shell: Part = ['shell', flip(block([0, 0, 0], [1.2, 1.2, 1.2], [0, 0, 0]))];
    expect(compare([wall], [wall, shell]).apart).toBeLessThan(25);
  });

  it('reads a part’s own texture set, to its cut-away texels', () => {
    /** The wall in a picture of one colour, `cut` of its rows see-through. */
    const pictured = (rgb: readonly number[], cut = 0): Part => {
      const texels = Uint8Array.from({ length: 16 * 16 * 4 }, (_, i) =>
        i % 4 === 3 ? (Math.floor(i / 64) % 16 < cut ? 0 : 255) : (rgb[i % 4] ?? 0),
      );
      const albedo = encodePng(16, 16, texels);
      return [
        'wall',
        block([1, 1, 1]),
        { textures: { name: 'own', albedo }, ...(cut ? { surface: 'cutout' } : {}) },
      ];
    };
    const orange = [0xaa, 0x5c, 0x31];
    // (The plain strip that carries the painted wall is a shade under white.)
    expect(compare([pictured(orange)], [['wall', block(ORANGE)]]).apart).toBeLessThan(2.5);
    expect(compare([pictured(orange)], [['wall', block(PINK)]]).apart).toBeGreaterThan(20);
    expect(lodColour(pair([['wall', block(ORANGE)]], [pictured(orange, 16)]))).toEqual([]);
  });

  it('has nothing to compare without LOD0, without a far LOD, and with nothing drawn', () => {
    const [near, far] = pair([['a', block(GREY)]], [['a', block(GREY)]]);
    if (!near || !far) throw new Error('no LODs');
    expect(lodColour([far])).toEqual([]);
    expect(lodColour([near])).toEqual([]);
    expect(lodColour([{ ...near, parts: [] }, far])).toEqual([]);
    expect(lodColour([near, far])[0]?.apart).toBe(0);
  });
});
