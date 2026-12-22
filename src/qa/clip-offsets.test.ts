import { describe, expect, it } from 'bun:test';
import { type CompiledAsset, compile, defineAsset, type Track, type Vec3 } from '../core/index.ts';
import { box } from '../primitives/index.ts';
import { clipOffsets } from './clip-offsets.ts';
import { c } from './finding-fixtures.ts';

const REST: Vec3 = [0.3, 0, 2.4];
const keys = (...values: readonly Vec3[]) => ({
  path: 'translation' as const,
  times: Float32Array.from(values, (_, i) => i / 2),
  values: Float32Array.from(values.flat()),
});
/** A hull on a pivot 2.4 m up, with one clip. */
const walker = (track: Track, lod: 0 | 1 = 0): CompiledAsset =>
  compile(
    defineAsset({
      name: 'walker',
      kind: 'prop',
      budget: { triangles: [99, 99, 99] },
      clips: [{ name: 'walk', seconds: 1, loop: false, tracks: [track] }],
      build: (ctx) => {
        ctx.bone('root', { head: [0, 0, 1], tail: [0, 0, 1.2] });
        ctx.bone('neck', { parent: 'root', head: [0, 0, 2], tail: [0, 0, 2.4] });
        ctx.part('leg', box({ size: [0.2, 0.2, 2.4], color: c }));
        ctx.part('hull', box({ size: [1, 1, 1], color: c }), { at: REST });
      },
    }),
    { lod },
  );
const from = (rest: Vec3, ...by: readonly Vec3[]): Vec3[] =>
  by.map((d) => [rest[0] + d[0], rest[1] + d[1], rest[2] + d[2]]);
const BOB: readonly Vec3[] = [
  [0, 0, 0],
  [0.02, 0, -0.04],
  [0, 0, 0],
];

describe('clip-offsets', () => {
  it('flags a part whose keys are places: it would play 2.4 m too high', () => {
    const [f] = clipOffsets(walker({ part: 'hull', ...keys(...from(REST, ...BOB)) }));
    expect(f?.code).toBe('T3D_QA_CLIP_OFFSETS');
    expect(f?.part).toBe('hull');
    expect(f?.message).toContain('it stands 2.42 m off');
    expect(f?.fix).toContain('keys are offsets from the rest pose: subtract it');
  });

  it('flags a bone the same way, from its parent, and a single constant key', () => {
    expect(clipOffsets(walker({ bone: 'neck', ...keys(...from([0, 0, 1], ...BOB)) }))).toHaveLength(
      1,
    );
    expect(clipOffsets(walker({ part: 'hull', ...keys(REST) }))).toHaveLength(1);
  });

  it('passes offsets: a bob, a long journey, and a move as long as the rest that starts at zero', () => {
    for (const values of [
      BOB,
      [
        [0, 0, 0],
        [9, 0, 0],
      ],
      [[0, 0, 0], REST],
    ] satisfies (readonly Vec3[])[])
      expect(clipOffsets(walker({ part: 'hull', ...keys(...values) }))).toEqual([]);
    // Lowered through the whole clip: as far from rest as a place, on the other side of zero.
    expect(clipOffsets(walker({ part: 'hull', ...keys([0, 0, -1.2], [0, 0, -1.3]) }))).toEqual([]);
  });

  it('passes a part that rests at the origin, and says it once, at LOD0', () => {
    expect(clipOffsets(walker({ part: 'leg', ...keys(...BOB) }))).toEqual([]);
    expect(clipOffsets(walker({ part: 'hull', ...keys(REST) }, 1))).toEqual([]);
  });
});
