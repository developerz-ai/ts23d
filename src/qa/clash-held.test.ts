// A post whose head stands in a thick leaf turns within it: the leaf's skin never comes to it.

import { describe, expect, it } from 'bun:test';
import { compile, defineAsset, type Mesh, merge, type Vec3 } from '../core/index.ts';
import { box, cylinder } from '../primitives/index.ts';
import { clashes } from './clash.ts';
import { c, flip } from './finding-fixtures.ts';

const block = (size: Vec3, at: Vec3): Mesh => box({ size, at, color: c });
/** 2 m long, 1 m thick, hung 15 mm over the floor. */
const leaf = block([2, 1, 2], [1, 0, 0.015]);
const post = (height: number, side = 0.05): Mesh => block([side, side, height], [0.5, 0, 0]);
/** `mover` swings 20° each way about Z beside what stands still. */
const swing = (mover: Mesh, still: Mesh, clearOf?: string[], surface?: 'cutout'): string[] =>
  clashes(
    compile(
      defineAsset({
        name: 'gate',
        kind: 'prop',
        budget: { triangles: [999, 999, 999] },
        build(ctx) {
          ctx.part('leaf', mover, {
            motion: { kind: 'sway', axis: [0, 0, 1], degrees: 20, hz: 1 },
            ...(clearOf ? { clearOf } : {}),
          });
          ctx.part('post', still, surface ? { surface } : {});
        },
      }),
    ),
  ).map((f) => f.part ?? '');

describe('what a swinging body holds', () => {
  it('fails a post that stands in the leaf, wholly or with its head', () => {
    expect(swing(leaf, block([0.05, 0.05, 0.05], [0.5, 0, 1]))).toEqual(['post']);
    for (const height of [0.3, 0.55, 1.03]) expect(swing(leaf, post(height))).toEqual(['post']);
  });

  it('passes one that ends under the leaf, in its skin, or is meant to stand there', () => {
    expect(swing(leaf, post(0.01))).toEqual([]);
    expect(swing(leaf, post(0.02))).toEqual([]);
    expect(swing(leaf, post(0.55), ['post'])).toEqual([]);
  });

  it('passes what stands in the hollow of a mover, and fails what stands in its wall', () => {
    const hollow = merge([leaf, flip(block([1.9, 0.9, 1.9], [1, 0, 0.065]))]);
    expect(swing(hollow, block([0.05, 0.05, 0.05], [0.5, 0, 1]))).toEqual([]);
    const thick = merge([leaf, flip(block([1, 0.9, 1.9], [1.4, 0, 0.065]))]);
    expect(swing(thick, block([0.05, 0.05, 0.05], [0.5, 0, 1]))).toEqual(['post']);
    // 2 to 6 mm deep in the wall, beside the hollow: its skin, as 5 mm under the leaf's foot is.
    expect(swing(thick, block([0.004, 0.004, 0.05], [0.896, 0, 1]))).toEqual([]);
  });

  it('fails what stands in a bar through the hollow of a mover', () => {
    const [room, pin] = [flip(block([1, 0.9, 1], [0.6, 0, 0.5])), [0.05, 0.05, 0.05] as Vec3];
    expect(swing(merge([leaf, room]), block(pin, [0.5, 0, 1]))).toEqual([]);
    // A hollow through two bodies that overlap is cut out of both, though neither holds all of it.
    const wall = merge([block([1.1, 1, 2], [0.55, 0, 0.015]), block([1.1, 1, 2], [1.5, 0, 0.015])]);
    const through = merge([wall, flip(block([1.4, 0.9, 1], [1, 0, 0.5]))]);
    expect(swing(through, block(pin, [0.5, 0, 1]))).toEqual([]);
    expect(swing(through, block(pin, [0.5, 0, 1.7]))).toEqual(['post']);
    // Longer than the hollow and of more volume, though it is the hollow it runs through.
    const barred = merge([leaf, room, block([2, 0.8, 0.8], [1, 0, 0.6])]);
    expect(swing(barred, block(pin, [0.5, 0, 1]))).toEqual(['post']);
  });

  it('passes what stands in the skin of a turntable, and fails what stands deeper in it', () => {
    const table = cylinder({ radius: 1, length: 2, segments: 64, color: c });
    const at = (r: number): Mesh =>
      block([0.002, 0.002, 0.05], [r * Math.SQRT1_2, r * Math.SQRT1_2, 0]);
    expect(swing(table, at(0.992))).toEqual([]);
    expect(swing(table, at(0.95))).toEqual(['post']);
  });

  it('fails a pin in a block that is sunk into the leaf: its skin is nowhere to be seen', () => {
    const block6 = block([0.006, 0.006, 0.06], [0.5, 0, 0.995]);
    const pin = block([0.004, 0.004, 0.05], [0.5, 0, 1]);
    expect(swing(merge([leaf, block6]), pin)).toEqual(['post']);
    // A core that fills the hollow of a case is solid again.
    const hollow = flip(block([1.9, 0.9, 1.9], [1, 0, 0.065]));
    const core = block([1, 0.5, 1], [0.8, 0, 0.5]);
    expect(swing(merge([leaf, hollow, core]), pin)).toEqual(['post']);
  });

  it('fails a post in one of two blocks that lie flush and share their corners', () => {
    const two = merge([leaf, block([2, 1, 2], [1, 0, -1.985])]);
    expect(swing(two, block([0.05, 0.05, 0.05], [0.5, 0, 1]))).toEqual(['post']);
    expect(swing(two, block([0.05, 0.05, 0.05], [0.5, 0, 2.1]))).toEqual([]);
    // Two sheets back to back share every edge as well, and hold nothing.
    const sheet = box({ size: [2, 1, 2], at: [1, 0, 0.015], color: c, omit: ['top'] });
    const both = merge([sheet, flip(sheet)]);
    expect(swing(both, block([0.05, 0.05, 0.05], [0.5, 0, 1]))).toEqual([]);
  });

  it('passes hair cards, which are rooted in the skin they grow from', () => {
    expect(swing(leaf, post(0.55), [], 'cutout')).toEqual([]);
  });

  it('takes no open sheets for a body, whose inside is anywhere', () => {
    const crossed = merge([
      box({ size: [2, 1, 2], at: [1, 0, 0.015], color: c, omit: ['top', 'bottom'] }),
      box({ size: [2, 0.9, 1.9], at: [1, 0, 0.065], color: c, omit: ['left', 'right'] }),
    ]);
    expect(swing(crossed, block([0.05, 0.05, 0.05], [0.5, 0, 1]))).toEqual([]);
  });
});
