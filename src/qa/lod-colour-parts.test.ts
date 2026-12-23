// A part whose far colour is wrong must be told though the whole asset hides it.

import { describe, expect, it } from 'bun:test';
import { compile, defineAsset, type Mesh, type Vec3 } from '../core/index.ts';
import { hex } from '../material/index.ts';
import { box } from '../primitives/index.ts';
import { LOD_COLOUR_WARN, lodColour, lodColourWarnings } from './lod-colour.ts';

type Parts = Readonly<Record<string, Mesh>>;
const GREY = hex('#808080');
const DARK = hex('#50565a');
const PALE = hex('#b8b8b4');
const block = (color: Vec3, size: Vec3 = [1, 1, 1], at: Vec3 = [0, 0, 0]): Mesh =>
  box({ size, at, color });

const pair = (near: Parts, far: Parts) => {
  const asset = defineAsset({
    name: 'thing',
    kind: 'prop',
    budget: { triangles: [9999, 9999, 9999] },
    build(ctx) {
      for (const [name, mesh] of Object.entries(ctx.lod === 0 ? near : far)) ctx.part(name, mesh);
    },
  });
  return ([0, 2] as const).map((lod) => compile(asset, { lod }));
};
const compare = (near: Parts, far: Parts) => {
  const [found] = lodColour(pair(near, far));
  if (!found) throw new Error('nothing compared');
  return found;
};

describe('the part that moves most', () => {
  const body = block(DARK, [2, 1, 1]);
  const fin = (color: Vec3): Mesh => block(color, [0.3, 0.3, 0.3], [0.2, -0.65, 0.2]);

  it('finds a pale far fin on a shark that keeps its colour: the whole said nothing', () => {
    const lods = pair({ body, fin: fin(DARK) }, { body, fin: fin(PALE) });
    const [found] = lodColour(lods);
    expect(found?.apart).toBeLessThan(LOD_COLOUR_WARN);
    expect(found?.part?.name).toBe('fin');
    expect(found?.part?.apart).toBeGreaterThan(10);
    expect(found?.part?.share).toBeLessThan(0.1);
    // One number for who paints it, and no warning: a dropped number plate reads the same.
    expect(lodColourWarnings(lods)).toEqual([]);
  });

  it('finds two halves that go opposite ways', () => {
    const halves = (a: Vec3, b: Vec3): Parts => ({
      a: block(a),
      b: block(b, [1, 1, 1], [0, 1, 0]),
    });
    const { apart, part } = compare(halves(GREY, GREY), halves(DARK, PALE));
    expect(apart).toBeLessThan(LOD_COLOUR_WARN);
    expect(part?.apart).toBeGreaterThan(10);
  });

  it('a pole that stands a little beside its place is compared with itself, not the wall', () => {
    const wall = block(PALE, [0.1, 2, 2]);
    const pole = (y: number): Mesh => block(DARK, [0.1, 0.12, 2], [0.2, y, 0]);
    const { part } = compare({ wall, pole: pole(0) }, { wall, pole: pole(0.05) });
    expect(part?.apart).toBeLessThan(LOD_COLOUR_WARN);
  });

  it('passes over a part too small to be seen', () => {
    const lamp = (color: Vec3): Mesh => block(color, [0.05, 0.05, 0.05], [0.2, -0.52, 0.2]);
    const { part } = compare({ body, lamp: lamp(DARK) }, { body, lamp: lamp(PALE) });
    expect(part?.name).toBe('body');
  });
});
