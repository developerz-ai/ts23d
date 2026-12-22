// Whatever a clip's weights are written on and whatever a LOD made of the targets, each LOD of the file
// plays the recipe: played from the file alone against the recipe's part tree (film-fixtures.ts).

import { describe, expect, it } from 'bun:test';
import { type Clip, type CompiledAsset, compile, defineAsset, type Lod } from '../core/index.ts';
import { apart, filmed, played } from './film-fixtures.ts';
import { clipOf, cube, GREY, LOOKS, type Look, morphing } from './film-rig-fixtures.ts';
import { readGlbChunks } from './finish-glb.ts';
import { toGlb, toLodGlb } from './glb.ts';
import { CLIPS, LISTS, mask } from './mask-fixtures.ts';

const LODS: readonly Lod[] = [0, 1, 2];
/** Between two keys: every weight has a value of its own there. */
const TIME = 0.8;
/** The lid in the skin's mesh, in one of its own, and cut in two over both. */
const SEEN = ['plain', 'glass', 'painted and worn'].map((l) => [l, LOOKS[l] as Look] as const);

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
        clips: [{ ...act, tracks }],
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

it('says how many weights a key needs, over all LODs, and where the order comes from', () => {
  const look = LOOKS['plain'] as Look;
  const lists = LISTS['one target fewer in each LOD'] as (typeof LISTS)[string];
  const lods = LODS.map((lod) => compile(mask({ look, lists, clips: CLIPS }), { lod }));
  // On its own, without the LODs that name them, nobody can tell which weight is whose.
  expect(() => toGlb(lods[1] as CompiledAsset, { animations: true })).not.toThrow();
  expect(() => toGlb(lods[2] as CompiledAsset, { animations: true })).toThrow(
    expect.objectContaining({
      message: expect.stringMatching(/T3D_PART_UNKNOWN.*3 morph .* 'mask'.*2 targets: up, side/),
      fix: expect.stringContaining('{ lods: [lod0, lod1, lod2] }'),
    }),
  );
});
