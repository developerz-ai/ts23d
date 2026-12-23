// Whatever a clip's weights are written on and whatever a LOD made of the targets, each LOD of the file
// plays the recipe: played from the file alone against the recipe's part tree (film-fixtures.ts).

import { describe, expect, it } from 'bun:test';
import { type Clip, type CompiledAsset, compile, defineAsset, type Lod } from '../core/index.ts';
import { apart, filmed, played } from './film-fixtures.ts';
import { clipOf, cube, GREY, LOOKS, type Look, morphing, TIMES } from './film-rig-fixtures.ts';
import { readGlbChunks } from './finish-glb.ts';
import { toGlb, toLodGlb } from './glb.ts';
import { CLIPS, LISTS, mask } from './mask-fixtures.ts';
import { needsLod0, targetOrder } from './morph-routes.ts';

const LODS: readonly Lod[] = [0, 1, 2];
/** Between two keys: every weight has a value of its own there. */
const TIME = 0.8;
/** The lid in the skin's mesh, in one of its own, and cut in two over both. */
const SEEN = ['plain', 'glass', 'painted and worn'].map((l) => [l, LOOKS[l] as Look] as const);

/** A key with one weight. */
const ONE = { path: 'weights', times: TIMES, values: new Float32Array([0, 1, 0.5]) } as const;

/** Where a file of `lods` leaves the recipe, clip by clip and LOD by LOD. */
function strays(
  glb: Uint8Array,
  drawn: readonly CompiledAsset[],
  clips: readonly Clip[],
  lods: readonly CompiledAsset[],
): string[] {
  const file = readGlbChunks(glb);
  return clips.flatMap((clip) =>
    drawn.flatMap((c, lod) => {
      const film = filmed(file, { clip: clip.name, time: TIME, lod });
      const off = apart(film, played(c, clip, TIME, lods));
      return off < 1e-4 ? [] : [`${clip.name}, LOD${c.lod}: ${off.toFixed(3)} m off`];
    }),
  );
}

describe('weights on a group, on one of its parts, or on both', () => {
  for (const skinned of [false, true])
    for (const [what, lists] of Object.entries(LISTS))
      it(`play in every LOD with ${what}, ${skinned ? 'skinned' : 'rigid'}, in one file and in its own`, () => {
        const all = skinned ? CLIPS.filter((c) => c.name !== 'nod') : CLIPS;
        const wrong: string[] = [];
        // Together the clips share meshes; alone nobody else keeps two of them apart.
        for (const [name, look] of SEEN)
          for (const clips of [all, ...all.map((c) => [c])]) {
            const asset = mask({ look, lists, clips, skinned });
            const lods = LODS.map((lod) => compile(asset, { lod }));
            for (const keepParts of [false, true]) {
              const o = { animations: true, keepParts, ...look.glb };
              const own = lods.map((c) => strays(toGlb(c, { ...o, lods }), [c], clips, lods));
              for (const s of [...strays(toLodGlb(lods, o), lods, clips, lods), ...own.flat()])
                wrong.push(`${name}${keepParts ? ', keepParts' : ''}, ${clips.length} clips: ${s}`);
            }
          }
        expect(wrong).toEqual([]);
      });
});

describe('a part whose targets a clip keys, beside others', () => {
  const act = clipOf('act', ['weights']);
  const face = (name: string, floor: boolean, tracks: Clip['tracks']) =>
    compile(
      defineAsset({
        name: 'face',
        kind: 'prop',
        budget: { triangles: [999, 999, 999] },
        clips: tracks.length ? [{ ...act, tracks }] : [],
        build(ctx) {
          if (floor) ctx.part('floor', cube(0.5, GREY), { at: [0, 0, -1] });
          ctx.group('stand', { at: [1, 2, 0.5], yaw: 0.4 });
          ctx.part(name, morphing(cube(0.2, GREY)), { parent: 'stand', at: [0.3, 0, 0.2] });
          ctx.part('twin', morphing(cube(0.1, GREY)), { parent: 'stand', at: [0, 0.5, 0] });
        },
      }),
    );

  it("plays under a group also when it is called 'body'", () => {
    const { tracks } = clipOf('body', ['weights']);
    for (const keepParts of [false, true]) {
      const c = face('body', false, tracks);
      const glb = toGlb(c, { animations: true, keepParts });
      expect(strays(glb, [c], [{ ...act, tracks }], [c])).toEqual([]);
    }
    // Beside a static root there is one name for two nodes.
    expect(() => toGlb(face('body', true, tracks), { animations: true })).toThrow(
      expect.objectContaining({
        message: expect.stringMatching(/T3D_RECIPE_INVALID.*'body', which needs a node of its own/),
        fix: expect.stringContaining("rename the part 'body'"),
      }),
    );
  });

  it("asks no node for a nested 'body' of a file that plays nothing", () => {
    const { tracks } = clipOf('body', ['weights']);
    const c = face('body', true, tracks);
    const still = face('body', true, []);
    for (const keepParts of [false, true])
      expect(toGlb(c, { keepParts })).toEqual(toGlb(still, { keepParts }));
  });

  it("leaves the name of its layer to a static pane beside a nested 'body' of glass", () => {
    const { tracks } = clipOf('body', ['weights']);
    const c = compile(
      defineAsset({
        name: 'face',
        kind: 'prop',
        budget: { triangles: [999, 999, 999] },
        clips: [{ ...act, tracks }],
        build(ctx) {
          ctx.part('pane', cube(0.5, GREY), { at: [0, 0, -1], surface: 'glass' });
          // Nobody keys it, and it hangs on nothing: it merges, though a 'body' somewhere is keyed.
          ctx.part('tag', morphing(cube(0.1, GREY)), { at: [0, 0, 2], surface: 'glass' });
          ctx.group('stand', { at: [1, 2, 0.5], yaw: 0.4 });
          ctx.part('body', morphing(cube(0.2, GREY)), { parent: 'stand', surface: 'glass' });
        },
      }),
    );
    const glb = toGlb(c, { animations: true });
    const nodes = readGlbChunks(glb).json['nodes'] as { name: string }[];
    expect(nodes.map((n) => n.name)).toEqual(['face', 'body_glass', 'stand', 'body']);
    expect(strays(glb, [c], [{ ...act, tracks }], [c])).toEqual([]);
  });

  it('turns about its own origin or is refused, when its parent is what keeps it apart', () => {
    const turn = clipOf('leaf', ['rotation']);
    const asset = defineAsset({
      name: 'plant',
      kind: 'prop',
      budget: { triangles: [999, 999, 999] },
      clips: [clipOf('stem', ['weights']), { ...turn, name: 'flap' }],
      build(ctx) {
        ctx.part('stem', morphing(cube(0.2, GREY)), {
          motion: { kind: 'sway', axis: [1, 0, 0], degrees: 9, hz: 1 },
        });
        ctx.part('leaf', morphing(cube(0.1, GREY)), { parent: 'stem', at: [1, 0, 0] });
      },
    });
    const c = compile(asset);
    expect(() => toGlb(c, { animations: true })).toThrow(
      /T3D_PART_UNKNOWN.*'flap' keys part 'leaf'/,
    );
    const glb = toGlb(c, { animations: true, keepParts: true });
    expect(strays(glb, [c], [{ ...turn, name: 'flap' }], [c])).toEqual([]);
  });
});

describe('a file without LOD0, whose order the weights are in', () => {
  const look = LOOKS['plain'] as Look;
  const lodsOf = (what: string): CompiledAsset[] => {
    const lists = LISTS[what] as (typeof LISTS)[string];
    return LODS.map((lod) => compile(mask({ look, lists, clips: CLIPS }), { lod }));
  };
  const on = { animations: true } as const;

  it('is refused where a key has several weights, also when their number fits', () => {
    for (const what of ['another order in each LOD', 'one target fewer in each LOD']) {
      const [near, mid, far] = lodsOf(what);
      if (!near || !mid || !far) throw new Error('three LODs');
      const refused = expect.objectContaining({
        message: expect.stringMatching(/T3D_RECIPE_INVALID.*3 morph weights on 'mask'.*LOD0/),
        fix: expect.stringMatching(
          /targets: \['blink', 'talk'\].*\{ lods: \[lod0, lod1, lod2\] \}/,
        ),
      });
      expect(() => toGlb(far, on)).toThrow(refused);
      expect(() => toGlb(far, { ...on, lods: [mid, far] })).toThrow(refused);
      expect(() => toLodGlb([mid, far], on)).toThrow(refused);
      // In any order, and with no clips there is nothing to know.
      expect(toGlb(far, { ...on, lods: [far, near] })).toEqual(
        toGlb(far, { ...on, lods: [near, far] }),
      );
      expect(() => toGlb(far)).not.toThrow();
      expect([near, mid, far].map(needsLod0)).toEqual([false, true, true]);
    }
  });

  it('is written alone, byte for byte as with LOD0 along, where the track names its targets', () => {
    const look = LOOKS['plain'] as Look;
    const naming = (lods: readonly CompiledAsset[]): Clip[] =>
      CLIPS.map((c) => ({
        ...c,
        tracks: c.tracks.map((t) =>
          'part' in t && t.path === 'weights' ? { ...t, targets: targetOrder(lods, t.part) } : t,
        ),
      }));
    for (const [what, lists] of Object.entries(LISTS)) {
      const lods = lodsOf(what);
      const clips = naming(lods);
      for (const [i, lod] of LODS.entries()) {
        const named = compile(mask({ look, lists, clips }), { lod });
        expect(needsLod0(named)).toBe(false);
        expect(toGlb(named, on)).toEqual(toGlb(lods[i] ?? named, { ...on, lods }));
      }
    }
  });

  it('refuses a named target that LOD0 has not, and lets a far LOD be that dropped it', () => {
    const lists = LISTS['the same in every LOD'] as (typeof LISTS)[string];
    const lid = CLIPS.find((c) => c.name === 'smile')?.tracks[0] as Clip['tracks'][number];
    const clips = [
      { ...clipOf('lid', ['weights']), tracks: [{ ...lid, targets: ['out', 'cheek'] }] },
    ];
    const at = (lod: Lod) => compile(mask({ look: LOOKS['plain'] as Look, lists, clips }), { lod });
    expect(() => toGlb(at(0), on)).toThrow(
      /T3D_PART_UNKNOWN.*morph target 'cheek' of 'lid', which has/,
    );
    expect(() => toGlb(at(2), on)).not.toThrow();
  });

  it('is refused for one weight too, which LOD0 may give to another target', () => {
    const lid = { ...clipOf('lid', []), tracks: [{ ...ONE, part: 'lid' }] };
    const [near, far] = ([0, 2] as const).map((lod) =>
      compile(
        defineAsset({
          name: 'eye',
          kind: 'prop',
          budget: { triangles: [99, 99, 99] },
          clips: [lid],
          build(ctx) {
            const mesh = morphing(cube(0.2, GREY));
            const [target] = mesh.morphs ?? [];
            const name = ctx.lod === 0 ? 'blink' : 'squint';
            const morphs = target ? [{ ...target, name }] : [];
            ctx.part('lid', { ...mesh, morphs });
          },
        }),
        { lod },
      ),
    );
    if (!near || !far) throw new Error('two LODs');
    expect([near, far].map(needsLod0)).toEqual([false, true]);
    expect(() => toGlb(far, on)).toThrow(/T3D_RECIPE_INVALID.*1 morph weight on 'lid'.*LOD0/);
  });

  it('is refused exactly where needsLod0 says so', () => {
    const said: string[] = [];
    for (const [what, lists] of Object.entries(LISTS))
      for (const clip of CLIPS)
        for (const lod of LODS) {
          const c = compile(mask({ look, lists, clips: [clip] }), { lod });
          let alone = true;
          try {
            toGlb(c, on);
          } catch {
            alone = false;
          }
          if (alone === needsLod0(c)) said.push(`${what}, ${clip.name}, LOD${lod}`);
        }
    expect(said).toEqual([]);
  });

  it('is written alone where the LOD has no targets', () => {
    const [, , bare] = lodsOf('one part with none, then both');
    if (!bare) throw new Error('three LODs');
    expect(needsLod0(bare)).toBe(false);
    expect(() => toGlb(bare, on)).not.toThrow();
  });

  it('says which targets there are when a key has more weights than all LODs name', () => {
    const [near] = lodsOf('the same in every LOD');
    if (!near) throw new Error('LOD0');
    const parts = near.parts.filter((p) => p.name !== 'lid');
    const clips = (near.clips ?? []).filter((c) => c.name === 'blink');
    expect(() => toGlb({ ...near, parts, clips }, on)).toThrow(
      /T3D_PART_UNKNOWN.*3 morph weights on 'mask', whose mesh has 2 targets: up, out/,
    );
  });
});
