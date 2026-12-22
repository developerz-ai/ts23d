import { describe, expect, it } from 'bun:test';
import { type CompiledAsset, compile, defineAsset, type Track, type Vec3 } from '../core/index.ts';
import { box } from '../primitives/index.ts';
import { clipOffsets } from './clip-offsets.ts';
import { c } from './finding-fixtures.ts';
import { runQa } from './gates.ts';
import { runLodQa } from './lods.ts';

const REST: Vec3 = [0.3, 0, 2.4];
const keys = (...values: readonly Vec3[]) => ({
  path: 'translation' as const,
  times: Float32Array.from(values, (_, i) => i / 2),
  values: Float32Array.from(values.flat()),
});
/** A hull on a pivot 2.4 m up (or, at LOD1, `far`), with one clip. */
const walker = (tracks: readonly Track[], lod: 0 | 1 = 0, far: Vec3 = REST): CompiledAsset =>
  compile(
    defineAsset({
      name: 'walker',
      kind: 'prop',
      budget: { triangles: [99, 99, 99] },
      clips: [{ name: 'walk', seconds: 1, loop: false, tracks }],
      build: (ctx) => {
        ctx.bone('root', { head: [0, 0, 1], tail: [0, 0, 1.2] });
        ctx.bone('neck', { parent: 'root', head: [0, 0, 2], tail: [0, 0, 2.4] });
        ctx.part('leg', box({ size: [0.2, 0.2, 2.4], color: c }));
        ctx.part('hull', box({ size: [1, 1, 1], color: c }), {
          at: ctx.lod === 0 ? REST : far,
        });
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

const advice = (track: Track): readonly string[] =>
  clipOffsets([walker([track])]).map((f) => f.message);

describe('clip-offsets', () => {
  it('takes one LOD as well as all of them', () => {
    const lod = walker([{ part: 'hull', ...keys(...from(REST, ...BOB)) }]);
    expect(clipOffsets(lod)).toHaveLength(1);
    expect(clipOffsets(lod)).toEqual(clipOffsets([lod]));
  });

  it('tells of a part whose keys are places: it would play 2.4 m too high', () => {
    const [f] = clipOffsets([walker([{ part: 'hull', ...keys(...from(REST, ...BOB)) }])]);
    expect(f?.code).toBe('T3D_QA_CLIP_OFFSETS');
    expect(f?.part).toBe('hull');
    expect(f?.message).toContain("clip 'walk' keeps part 'hull' about 2.42 m from where it rests");
    expect(f?.fix).toContain('if they are meant as places, subtract the rest position');
  });

  it('fails no build: a hull lifted by its own height has the same keys, and means them', () => {
    const lifts: (readonly Vec3[])[] = [
      [REST, REST],
      [REST, [0.3, 0, 2.6]],
      [
        [0, 0, 2.2],
        [0, 0, 2.6],
      ],
    ];
    for (const by of lifts) {
      const lifted = walker([{ part: 'hull', ...keys(...by) }]);
      expect([...runQa(lifted), ...runLodQa([lifted])].map((f) => f.gate)).not.toContain(
        'clip-offsets',
      );
      expect(clipOffsets([lifted])[0]?.fix).toContain('they are right as they are');
    }
  });

  it('reads a bone the same way, from its parent, and a single constant key', () => {
    expect(advice({ bone: 'neck', ...keys(...from([0, 0, 1], ...BOB)) })).toHaveLength(1);
    expect(advice({ part: 'hull', ...keys(REST) })).toHaveLength(1);
  });

  it('says it once for a clip, however many tracks it is about', () => {
    const [f, ...more] = clipOffsets([
      walker([
        { part: 'hull', ...keys(REST) },
        { bone: 'neck', ...keys([0, 0, 1]) },
      ]),
    ]);
    expect(more).toEqual([]);
    expect(f?.message).toContain('(and 1 more, each by its own)');
  });

  it('asks each LOD with its own rest pose, and names the LOD when only one is off', () => {
    const chain = (at: Vec3, by: Vec3): CompiledAsset[] =>
      ([0, 1] as const).map((lod) => walker([{ part: 'hull', ...keys(by) }], lod, at));
    // 0.9 m is an offset for a hull 2.4 m up, and a place for one 0.9 m up.
    const [f, ...more] = clipOffsets(chain([0, 0, 0.9], [0, 0, 0.9]));
    expect(more).toEqual([]);
    expect(f?.message).toStartWith("LOD1: clip 'walk'");
    expect(clipOffsets(chain(REST, REST)).map((x) => x.message)).toEqual([
      expect.stringMatching(/^clip 'walk'/),
    ]);
  });

  it('gives the rest position of every LOD where they differ', () => {
    const both = ([0, 1] as const).map((lod) =>
      walker([{ part: 'hull', ...keys([0, 0, 2.4]) }], lod, [0, 0, 3]),
    );
    const [f, ...more] = clipOffsets(both);
    expect(more).toEqual([]);
    expect(f?.message).toContain('its rest position [0.3, 0, 2.4] in LOD0, [0, 0, 3] in LOD1');
    expect(f?.fix).toContain('let every LOD place it alike first');
  });

  it('has nothing to say of offsets: a bob, a long journey, a move that starts at zero', () => {
    for (const values of [
      BOB,
      [
        [0, 0, 0],
        [9, 0, 0],
      ],
      [[0, 0, 0], REST],
      // Lowered through the whole clip: as far from rest as a place, on the other side of zero.
      [
        [0, 0, -1.2],
        [0, 0, -1.3],
      ],
    ] satisfies (readonly Vec3[])[])
      expect(advice({ part: 'hull', ...keys(...values) })).toEqual([]);
    expect(advice({ part: 'leg', ...keys(...BOB) })).toEqual([]);
  });
});
