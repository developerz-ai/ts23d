// A clip that moves nothing in the file is no reason to refuse it: a file written without
// animations, and keys that only hold a part where it rests. Both draw what the recipe draws at rest
// (film-fixtures.ts).

import { describe, expect, it } from 'bun:test';
import { type Asset, type Clip, compile, defineAsset } from '../core/index.ts';
import { clipPlays } from './clip-channels.ts';
import { glbContents } from './draw-budget.ts';
import { apart, filmed, played } from './film-fixtures.ts';
import { clipOf, cube, GREY, KEYED, LOOKS, type Rig, rig, TIMES } from './film-rig-fixtures.ts';
import { readGlbChunks } from './finish-glb.ts';
import { type GlbOptions, toGlb } from './glb.ts';

const AT = { clip: 'act', time: 1 };
const NOTHING: Clip = { ...clipOf('actor', []) };
/** Keys that hold a part at rest, w of a quaternion with either sign. */
const HELD = {
  translation: [0, 0, 0, -0, 0, 0, 0, 0, 0],
  rotation: [0, 0, 0, 1, 0, 0, 0, -1, 0, 0, 0, 1],
  scale: [1, 1, 1, 1, 1, 1, 1, 1, 1],
} as const;

/** How far off its recipe at rest the file of `asset` draws, metres. */
function off(asset: Asset, o: GlbOptions): number {
  const c = compile(asset);
  return apart(filmed(readGlbChunks(toGlb(c, o)), AT), played(c, NOTHING, 0));
}

describe('a file without animations', () => {
  const rigs: Pick<Rig, 'how' | 'name'>[] = [
    { how: 'static', name: 'body' },
    { how: 'skinned', name: 'body' },
    { how: 'static' },
    { how: 'skinned' },
    { how: 'swaying' },
    { how: 'grouped' },
    { how: 'grouped, skinned' },
  ];
  for (const r of rigs)
    it(`holds a ${r.how} part called ${r.name ?? 'actor'}, whatever a clip would do to it`, () => {
      for (const [name, look] of Object.entries(LOOKS))
        for (const paths of KEYED) {
          const far = off(rig({ ...r, look, paths }), look.glb ?? {});
          expect([name, paths, far < 1e-4]).toEqual([name, paths, true]);
        }
    });
});

it('takes a clip that holds `body` where it rests, among other static parts or skinned', () => {
  for (const how of ['static', 'skinned'] as const)
    for (const look of Object.values(LOOKS))
      for (const path of ['translation', 'rotation', 'scale'] as const) {
        const asset = rig({ how, name: 'body', look, paths: [path] });
        const track = { part: 'body', path, times: TIMES, values: new Float32Array(HELD[path]) };
        const held = { ...asset, clips: [{ ...NOTHING, tracks: [track] }] };
        expect(off(held, { ...look.glb, animations: true })).toBeLessThan(1e-4);
        // One key away from there, and it is refused.
        const moved = { ...track, values: track.values.map((v, i) => (i === 1 ? 0.1 : v)) };
        expect(() =>
          toGlb(compile({ ...asset, clips: [{ ...NOTHING, tracks: [moved] }] }), {
            ...look.glb,
            animations: true,
          }),
        ).toThrow(how === 'static' ? 'T3D_RECIPE_INVALID' : 'T3D_SKIN_INVALID');
      }
});

it('leaves out keys that hold a `body` which merging left no node, and says so in the manifest', () => {
  for (const surface of ['glass', undefined] as const)
    for (const path of ['translation', 'rotation', 'scale'] as const) {
      const held = { part: 'body', path, times: TIMES, values: new Float32Array(HELD[path]) };
      const open = { ...clipOf('lid', ['rotation']), name: 'open' };
      const asset = (more: Clip['tracks'], still: Clip['tracks'] = []): Asset =>
        defineAsset({
          name: 'jar',
          kind: 'prop',
          budget: { triangles: [99, 99, 99] },
          clips: [
            { ...open, tracks: [...open.tracks, ...more] },
            ...(still.length ? [{ ...NOTHING, tracks: still }] : []),
          ],
          build(ctx) {
            ctx.group('lid', { at: [0, 0, 1] });
            // All of the root is glass, or `body` goes into a group: no node has its name.
            const place = surface ? { surface } : { parent: 'lid' };
            ctx.part('body', cube(0.2, GREY), place);
          },
        });
      const on = { animations: true } as const;
      expect(toGlb(compile(asset([held])), on)).toEqual(toGlb(compile(asset([])), on));
      // A clip with nothing else is not in the file, and nobody is told that it were.
      const c = compile(asset([], [held]));
      expect(toGlb(c, on)).toEqual(toGlb(compile(asset([])), on));
      const { clipTargets } = glbContents(c);
      expect((c.clips ?? []).filter((k) => clipPlays(k, clipTargets)).map((k) => k.name)).toEqual([
        'open',
      ]);
      const moved = { ...held, values: held.values.map((v, i) => (i === 1 ? v + 0.1 : v)) };
      expect(toGlb(compile(asset([moved])), on)).not.toEqual(toGlb(compile(asset([])), on));
    }
});

it('bakes a skinned part into the root under a group whose keys leave it at rest', () => {
  for (const look of Object.values(LOOKS))
    for (const path of ['translation', 'rotation', 'scale'] as const) {
      const asset = rig({ how: 'grouped, skinned', look, paths: [path] });
      const track = { part: 'actor', path, times: TIMES, values: new Float32Array(HELD[path]) };
      const held = { ...asset, clips: [{ ...NOTHING, tracks: [track] }] };
      expect(off(held, { ...look.glb, animations: true })).toBeLessThan(1e-4);
    }
});

it('merges a skinned part beside a keyed `body` that does not move', () => {
  const beast = (clip: Clip, grouped = false): Asset =>
    defineAsset({
      name: 'beast',
      kind: 'creature',
      budget: { triangles: [99, 99, 99] },
      clips: [clip],
      build(ctx) {
        ctx.bone('low', { head: [0, 0, 0], tail: [0, 0, 0.5] });
        ctx.part('body', cube(0.2, GREY), { at: [1, 0, 0.5] });
        const skin = cube(0.1, GREY);
        const n = skin.positions.length / 3;
        const weights = new Float32Array(n * 4).map((_, i) => (i % 4 === 0 ? 1 : 0));
        if (grouped) ctx.group('back');
        const hide = { ...skin, joints: new Uint16Array(n * 4), weights };
        ctx.part('hide', hide, { at: [0, 1, 0], ...(grouped ? { parent: 'back' } : {}) });
      },
    });
  const held = { part: 'body', path: 'scale', times: TIMES } as const;
  const still = { ...NOTHING, tracks: [{ ...held, values: new Float32Array(HELD.scale) }] };
  expect(off(beast(clipOf('body', ['translation'])), {})).toBeLessThan(1e-4);
  expect(off(beast(still), { animations: true })).toBeLessThan(1e-4);
  // Where it does move, the skin is named: it goes to the root, whatever still group it is in.
  for (const grouped of [false, true])
    expect(() =>
      toGlb(compile(beast(clipOf('body', ['translation']), grouped)), { animations: true }),
    ).toThrow("'hide' merges into the static root");
});
