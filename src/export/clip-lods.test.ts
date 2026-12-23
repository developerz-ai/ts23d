// The LODs of one file and the clips of its first: what a caller may pass, what a LOD may lack, and what
// a clip that keys nothing new must leave as it was. Played from the file (film-fixtures.ts).

import { describe, expect, it } from 'bun:test';
import { type Clip, type CompiledAsset, compile, defineAsset, type Lod } from '../core/index.ts';
import { BinWriter } from './bin-writer.ts';
import { animationsOf } from './clips.ts';
import { apart, filmed, played, standing } from './film-fixtures.ts';
import {
  bound,
  clipOf,
  cube,
  GREY,
  KEYS,
  LOOKS,
  type Look,
  morphing,
  TIMES,
} from './film-rig-fixtures.ts';
import { readGlbChunks } from './finish-glb.ts';
import { toGlb, toLodGlb } from './glb.ts';
import { newDoc } from './hierarchy.ts';
import { CLIPS, LISTS, mask } from './mask-fixtures.ts';
import { targetOrder } from './morph-routes.ts';

const on = { animations: true } as const;
const AT = { clip: 'act', time: 1 } as const;
interface Animation {
  readonly name: string;
  readonly channels: readonly {
    readonly target: { readonly node: number; readonly path: string };
  }[];
}
const films = (glb: Uint8Array): readonly Animation[] =>
  (readGlbChunks(glb).json['animations'] ?? []) as Animation[];
const lodsOf = (clips: readonly Clip[]): CompiledAsset[] => {
  const lists = LISTS['the same in every LOD'] as (typeof LISTS)[string];
  const asset = mask({ look: LOOKS['plain'] as Look, lists, clips });
  return ([0, 1, 2] as Lod[]).map((lod) => compile(asset, { lod }));
};

describe('GlbOptions.lods', () => {
  it('never takes the LOD being written out of the count', () => {
    const [near, mid] = lodsOf(CLIPS);
    if (!near || !mid) throw new Error('two LODs');
    const plain = toGlb(near, on);
    for (const lods of [[], [mid]]) expect(toGlb(near, { ...on, lods })).toEqual(plain);
  });

  it('refuses the LODs of another asset', () => {
    const [near] = lodsOf(CLIPS);
    if (!near) throw new Error('LOD0');
    expect(() => toGlb(near, { ...on, lods: [{ ...near, name: 'other' }] })).toThrow(
      /T3D_RECIPE_INVALID.*'other'/,
    );
  });

  it('refuses another order for a LOD it writes, where a key leaves the order to the LODs', () => {
    const [near, , far] = lodsOf(CLIPS);
    if (!near || !far) throw new Error('two LODs');
    /** The same LOD, each part naming its targets the other way round. */
    const turned = (c: CompiledAsset): CompiledAsset => ({
      ...c,
      parts: c.parts.map((p) =>
        p.mesh?.morphs ? { ...p, mesh: { ...p.mesh, morphs: [...p.mesh.morphs].reverse() } } : p,
      ),
    });
    const refused = expect.objectContaining({
      message: expect.stringMatching(
        /T3D_RECIPE_INVALID.*LOD0 of 'mask' twice.*'mask': up, out, side, then out, up, side/,
      ),
      fix: expect.stringContaining('compile(asset, { lod })'),
    });
    expect(() => toGlb(near, { ...on, lods: [turned(near)] })).toThrow(refused);
    expect(() => toGlb(far, { ...on, lods: [near, turned(near)] })).toThrow(refused);
    // Nothing is played, or every key says whose its weights are: the order is nobody's question.
    expect(toGlb(near, { lods: [turned(near)] })).toEqual(toGlb(near));
    const named = (c: CompiledAsset): CompiledAsset => ({
      ...c,
      clips: (c.clips ?? []).map((k) => ({
        ...k,
        tracks: k.tracks.map((t) =>
          'part' in t && t.path === 'weights' ? { ...t, targets: targetOrder([near], t.part) } : t,
        ),
      })),
    });
    expect(toGlb(named(near), { ...on, lods: [turned(near)] })).toEqual(toGlb(near, on));
  });
});

it('keys a mesh once also in a LOD that was compiled without the clip', () => {
  const laugh = CLIPS.filter((c) => c.name === 'laugh');
  const [near, mid] = lodsOf(laugh);
  if (!near || !mid) throw new Error('two LODs');
  const { clips: _none, ...bare } = mid;
  const glb = toLodGlb([near, bare], on);
  const [film] = films(glb).filter((a) => a.name === 'laugh');
  const keyed = (film?.channels ?? []).map(({ target }) => `${target.node} ${target.path}`);
  expect(new Set(keyed).size).toBe(keyed.length);
  const [clip] = laugh;
  const at = { clip: 'laugh', time: 0.8, lod: 1 };
  expect(apart(filmed(readGlbChunks(glb), at), played(mid, clip as Clip, 0.8))).toBeLessThan(1e-4);
});

it('animationsOf still takes the four arguments it had, and trees of parts and joints', () => {
  const filmOf = (mesh: Record<string, unknown>) => {
    const doc = newDoc(new BinWriter());
    doc.nodes.push({ name: 'root' }, { name: 'lid', mesh: 0 });
    doc.meshes.push(mesh);
    const tree = { parts: new Map([['lid', 1]]), joints: new Map(), turns: new Map() };
    return animationsOf(doc, [0], [tree], [clipOf('lid', ['weights'])]);
  };
  // glTF leaves the names of a mesh's targets out where the writer wants: their number is enough.
  for (const mesh of [{ extras: { targetNames: ['up', 'out'] } }, { weights: [0, 0] }])
    expect(filmOf(mesh).map((a) => [a['name'], (a['channels'] as unknown[]).length])).toEqual([
      ['rest', 1],
      ['act', 1],
    ]);
  expect(() => filmOf({ weights: [0] })).toThrow(/T3D_PART_UNKNOWN.*2 morph weights on 'lid'/);
});

describe('a skin in a group that stays still', () => {
  /** A hide on two bones, a rigid badge beside it, and a clip that bends the upper bone. */
  const beast = (extra: Clip['tracks']): CompiledAsset =>
    compile(
      defineAsset({
        name: 'beast',
        kind: 'creature',
        budget: { triangles: [99, 99, 99] },
        clips: [
          {
            ...clipOf('', []),
            tracks: [
              {
                bone: 'high',
                path: 'rotation',
                times: TIMES,
                values: new Float32Array(KEYS.rotation),
              },
              ...extra,
            ],
          },
        ],
        build(ctx) {
          ctx.bone('low', { head: [0, 0, 0], tail: [0, 0, 0.5] });
          ctx.bone('high', { parent: 'low', head: [0, 0, 0.5], tail: [0, 0, 1] });
          ctx.group('hung', { at: [0.1, 0, 0] });
          ctx.part('hide', bound(morphing(cube(0.2, GREY))), { parent: 'hung' });
          ctx.part('badge', cube(0.1, GREY), { parent: 'hung', at: [0, 0, 0.9] });
        },
      }),
    );

  it('keeps its badge on the bone when a clip adds weights of zero', () => {
    const still = {
      part: 'hung',
      path: 'weights',
      times: TIMES,
      values: new Float32Array(6),
    } as const;
    const [plain, keyed] = [beast([]), beast([still])].map((c) => readGlbChunks(toGlb(c, on)));
    if (!plain || !keyed) throw new Error('two files');
    expect(apart(filmed(keyed, AT), filmed(plain, AT))).toBeLessThan(1e-4);
    expect(apart(filmed(keyed, AT), filmed(keyed, { ...AT, time: 0 }))).toBeGreaterThan(0.1);
  });
});

it('puts the collider of a skin where the skin is, with keepParts and keys that hold it', () => {
  const held = {
    part: 'hide',
    path: 'scale',
    times: TIMES,
    values: new Float32Array(9).fill(1),
  } as const;
  const asset = compile(
    defineAsset({
      name: 'beast',
      kind: 'creature',
      budget: { triangles: [99, 99, 99] },
      clips: [{ ...clipOf('', []), tracks: [held] }],
      build(ctx) {
        ctx.bone('low', { head: [0, 0, 0], tail: [0, 0, 0.5] });
        ctx.bone('high', { parent: 'low', head: [0, 0, 0.5], tail: [0, 0, 1] });
        ctx.part('hide', bound(cube(0.2, GREY)), { at: [1, 0, 0] });
      },
    }),
  );
  const file = readGlbChunks(toGlb(asset, { ...on, keepParts: true, physics: true }));
  const nodes = file.json['nodes'] as { name: string }[];
  const name = nodes.find((n) => n.name.includes('collider'))?.name ?? 'no collider';
  const middle = cube(0.2, GREY).positions.reduce((z, v, i) => (i % 3 === 2 ? z + v : z), 0) / 24;
  expect(apart([standing(file, name, AT)], [[1, 0, middle]])).toBeLessThan(1e-4);
});
