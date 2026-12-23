// Boards run the length of what they are part of. Failure first: a lathe wraps the wood strip round the
// cask, so its grain lay across the staves, and the library's oak is a floor of metre-long boards whose
// ends showed as dark dashes in the middle of every stave.

import { describe, expect, it } from 'bun:test';
import {
  box,
  compile,
  DEFAULT_SHEET,
  defineAsset,
  dmath,
  lathe,
  type Mesh,
  type StripId,
  sheetFor,
  stripRect,
} from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { uprightShare } from './grain.ts';
import { LANES, LONG_BOARDS, staved } from './long-boards.ts';

/** A mesh as a recipe emits it: project strips resolve inside a compile. */
function built(make: () => Mesh): Mesh {
  const m = compile(
    defineAsset({
      name: 'wood',
      kind: 'prop',
      budget: { triangles: [9000, 9000, 9000] },
      build: (ctx) => ctx.part('wood', make()),
    }),
    { lod: 0 },
  ).parts[0]?.mesh;
  if (!m) throw new Error('nothing built');
  return m;
}

const tub = (segments = 28): Mesh =>
  lathe({
    profile: [
      [0.24, 0],
      [0.28, 0.4],
      [0.24, 0.8],
    ],
    segments,
    faceted: true,
    color: [1, 1, 1],
    strip: 'oak',
    uv: 'metres',
  });

/** How often a board ends along a strip: spots where a whole board's width goes dark at once. */
function ends(strip: StripId, boards: number): number {
  const asset = defineAsset({
    name: 'row',
    kind: 'prop',
    budget: { triangles: [20, 20, 20] },
    build: (ctx) => ctx.part('row', box({ size: [1, 1, 0.1], color: [1, 1, 1], strip })),
  });
  const sheet = sheetFor([compiled(asset, 0)], { ...DEFAULT_SHEET, size: 2048 });
  const rect = compileRect(strip);
  const [y0, y1] = [rect.v0 * sheet.size, rect.v1 * sheet.size];
  const pad = (y1 - y0) / 8;
  const lane = (y1 - y0 - 2 * pad) / boards;
  let found = 0;
  for (let b = 0; b < boards; b++) {
    // The middle half of the board, clear of its long edges.
    const [lo, hi] = [y0 + pad + lane * (b + 0.25), y0 + pad + lane * (b + 0.75)];
    const column = Array.from({ length: sheet.size }, (_, x) => {
      let most = 0;
      for (let y = Math.ceil(lo); y < hi; y++)
        most = Math.max(most, sheet.albedo[(y * sheet.size + x) * 4 + 1] ?? 0);
      return most;
    });
    const mean = column.reduce((s, v) => s + v, 0) / column.length;
    for (let x = 1; x < column.length; x++)
      if ((column[x] ?? 0) < mean * 0.72 && (column[x - 1] ?? 0) >= mean * 0.72) found++;
  }
  return found;
}

/** The strip's rectangle as a compile that uses it lays it out. */
function compileRect(strip: StripId): { v0: number; v1: number } {
  let rect = { v0: 0, v1: 0 };
  built(() => {
    rect = stripRect(strip);
    return box({ size: [1, 1, 1], color: [1, 1, 1], strip });
  });
  return rect;
}

describe('staves', () => {
  it('sees the grain of a plain lathe run round the cask', () =>
    expect(uprightShare(built(tub))).toBeLessThan(0.05));
  it('stand up: the grain climbs every one', () =>
    expect(uprightShare(built(() => staved(tub(), 28, 0.063)))).toBe(1));
  // 28 and 10 leave one over: the last stave took the first one's board, side by side with it.
  for (const staves of [28, 10, 12, 14])
    it(`neighbours are different boards all the way round ${staves} staves`, () => {
      const m = built(() => staved(tub(staves), staves, 0.063));
      const rect = compileRect(LONG_BOARDS);
      const lanes = new Map<number, Set<number>>();
      for (let t = 0; t < m.indices.length; t += 3) {
        const mean = (a: Float32Array, size: number, k: number): number =>
          [0, 1, 2].reduce((s, c) => s + (a[(m.indices[t + c] ?? 0) * size + k] ?? 0) / 3, 0);
        const turn = dmath.atan2(mean(m.positions, 3, 1), mean(m.positions, 3, 0)) / (2 * Math.PI);
        const stave = Math.floor((turn < 0 ? turn + 1 : turn) * staves);
        const f = ((mean(m.uvs, 2, 1) - rect.v0) / (rect.v1 - rect.v0) - 1 / 8) / (3 / 4);
        lanes.set(stave, (lanes.get(stave) ?? new Set()).add(Math.floor(f * LANES)));
      }
      expect(lanes.size).toBe(staves);
      for (const [stave, own] of lanes) {
        expect([stave, own.size]).toEqual([stave, 1]);
        const [next] = lanes.get((stave + 1) % staves) ?? [];
        expect([stave, own.has(next ?? -1)]).toEqual([stave, false]);
      }
    });
});

describe('the strip', () => {
  it('sees the library floor end its boards', () => expect(ends('oak', 4)).toBeGreaterThan(2));
  it('has boards without an end', () => expect(ends(LONG_BOARDS, LANES)).toBe(0));
});
