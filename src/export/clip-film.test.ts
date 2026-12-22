// Every way a clip can key a part, against every way the export can write it: the file, played from
// its own nodes, keys, targets and skin, draws the same vertices as the recipe's part tree at every
// moment of the clip (film-fixtures.ts). What a file cannot hold is refused with a code.

import { describe, expect, it } from 'bun:test';
import { type Asset, type Clip, compile, defineAsset, type Lod } from '../core/index.ts';
import { apart, filmed, played, standing } from './film-fixtures.ts';
import {
  clipOf,
  cube,
  GREY,
  KEYED,
  KEYS,
  LOOKS,
  type Look,
  morphing,
  type Rig,
  rig,
  TIMES,
} from './film-rig-fixtures.ts';
import { readGlbChunks } from './finish-glb.ts';
import { toGlb, toLodGlb } from './glb.ts';

/** The code the export refuses a case with, for what a file cannot hold. */
function refusal(
  { paths, how, name, floor = true }: Omit<Rig, 'look'>,
  keepParts: boolean,
): string | undefined {
  const [morphs, moves] = [paths.includes('weights'), paths.some((p) => p !== 'weights')];
  if (!moves) return undefined;
  // Bones move a skinned mesh; what its node says is ignored by every reader.
  if (how.endsWith('skinned')) return 'T3D_SKIN_INVALID';
  if (keepParts || how === 'swaying' || how === 'grouped') return undefined;
  // `body` is the static root: a floor merged into it would move along.
  if (name === 'body') return floor ? 'T3D_RECIPE_INVALID' : undefined;
  // A merged part has no node to move: make it a group.
  return morphs ? undefined : 'T3D_PART_UNKNOWN';
}

/** What is wrong with the file of `r`, in either export; nothing when it plays as the recipe does. */
function faults(r: Rig): string[] {
  const { look, paths, name = 'actor' } = r;
  const asset = compile(rig(r));
  return [false, true].flatMap((keepParts) => {
    const code = refusal(r, keepParts);
    const label = `${paths.join(' + ')}${keepParts ? ', keepParts' : ''}`;
    try {
      const glb = toGlb(asset, { animations: true, keepParts, ...look.glb });
      if (code) return [`${label}: not refused with ${code}`];
      const file = readGlbChunks(glb);
      return [0.2, 0.7, 1].flatMap((time) => {
        const off = apart(
          filmed(file, { clip: 'act', time }),
          played(asset, clipOf(name, paths), time),
        );
        return off < 1e-4 ? [] : [`${label}: ${off.toFixed(3)} m off at ${time} s`];
      });
    } catch (e) {
      return code && String(e).includes(`${code}:`) ? [] : [`${label}: ${String(e)}`];
    }
  });
}

for (const how of ['static', 'swaying', 'skinned', 'grouped', 'grouped, skinned'] as const)
  describe(`a ${how} part keyed by a clip`, () => {
    for (const [name, look] of Object.entries(LOOKS))
      it(`${name}: the file plays what the recipe says, whatever is keyed`, () => {
        expect(KEYED.flatMap((paths) => faults({ look, paths, how }))).toEqual([]);
      });
  });

describe("a part called 'body', like the static root", () => {
  for (const [name, look] of Object.entries(LOOKS))
    it(`${name}: plays right, alone or with other static parts, or is refused`, () => {
      const cases = KEYED.flatMap((paths) =>
        [true, false].map((floor): Rig => ({ look, paths, how: 'static', name: 'body', floor })),
      );
      const skinned: Rig = { look, paths: ['weights'], how: 'skinned', name: 'body' };
      expect([...cases, skinned].flatMap(faults)).toEqual([]);
    });
});

it('every LOD of one file plays its own recipe LOD, also the one without targets', () => {
  const paths = ['weights', 'translation', 'rotation'] as const;
  for (const look of Object.values(LOOKS)) {
    const asset = rig({ look, paths, how: 'static' });
    const lods = ([0, 1, 2] as Lod[]).map((lod) => compile(asset, { lod }));
    const file = readGlbChunks(toLodGlb(lods, { animations: true, ...look.glb }));
    lods.forEach((c, lod) => {
      const at = { clip: 'act', time: 0.7, lod };
      expect(apart(filmed(file, at), played(c, clipOf('actor', paths), 0.7))).toBeLessThan(1e-4);
    });
  }
});

it('the film misses a face whose corners are all still there', () => {
  const look = LOOKS['plain'] as Look;
  const c = compile(rig({ look, paths: ['weights'], how: 'static' }));
  const file = readGlbChunks(toGlb(c, { animations: true }));
  const holed = {
    ...c,
    parts: c.parts.map((p) =>
      p.name === 'badge' && p.mesh
        ? { ...p, mesh: { ...p.mesh, indices: p.mesh.indices.slice(3) } }
        : p,
    ),
  };
  const [whole, less] = [c, holed].map((a) => played(a, clipOf('actor', ['weights']), 0.7));
  const film = filmed(file, { clip: 'act', time: 0.7 });
  expect(apart(film, whole ?? [])).toBeLessThan(1e-4);
  expect(apart(film, less ?? [])).toBeGreaterThan(0.02);
});

it('a clip on a merged part never moves a generated node of the same name', () => {
  const asset = defineAsset({
    name: 'car',
    kind: 'prop',
    budget: { triangles: [999, 999, 999] },
    clips: [clipOf('body_glass', ['translation'])],
    build(ctx) {
      ctx.part('body_glass', cube(0.2, GREY));
      ctx.part('pane', cube(0.1, GREY), { at: [1, 0, 0], surface: 'glass' });
    },
  });
  expect(() => toGlb(compile(asset), { animations: true })).toThrow(/T3D_PART_UNKNOWN.*body_glass/);
});

it('an unskinned part with keyed morphs rides its bone in a skinned body like any other', () => {
  const bend: Clip = {
    name: 'act',
    seconds: 1,
    loop: false,
    tracks: [
      { bone: 'high', path: 'rotation', times: TIMES, values: new Float32Array(KEYS.rotation) },
    ],
  };
  const body = (lidKeyed: boolean): Asset => {
    const still = { ...clipOf('lid', ['weights']).tracks[0], values: new Float32Array(6) };
    return defineAsset({
      name: 'beast',
      kind: 'creature',
      budget: { triangles: [999, 999, 999] },
      clips: [
        {
          ...bend,
          tracks: lidKeyed ? [...bend.tracks, still as Clip['tracks'][number]] : bend.tracks,
        },
      ],
      build(ctx) {
        ctx.bone('low', { head: [0, 0, 0], tail: [0, 0, 0.5] });
        ctx.bone('high', { parent: 'low', head: [0, 0, 0.5], tail: [0, 0, 1] });
        const trunk = cube(0.2, GREY);
        const n = trunk.positions.length / 3;
        const weights = new Float32Array(n * 4).map((_, i) => (i % 4 === 0 ? 1 : 0));
        ctx.part('body', { ...trunk, joints: new Uint16Array(n * 4), weights });
        ctx.part('lid', morphing(cube(0.1, GREY)), { at: [0, 0, 0.9] });
      },
    });
  };
  const [plain, keyed] = [false, true].map((k) =>
    readGlbChunks(toGlb(compile(body(k)), { animations: true })),
  );
  if (!plain || !keyed) throw new Error('two files');
  const at = { clip: 'act', time: 1 };
  expect(apart(filmed(keyed, at), filmed(plain, at))).toBeLessThan(1e-4);
  expect(apart(filmed(keyed, at), filmed(keyed, { ...at, time: 0 }))).toBeGreaterThan(0.1);
});

describe('the collider of a part a clip moves', () => {
  const paths = ['weights', 'translation'] as const;
  for (const keepParts of [false, true])
    it(`${keepParts ? 'keepParts' : 'merged'}: goes with it, and is not in the static one`, () => {
      const look = LOOKS['painted'] as Look;
      const asset = compile(rig({ look, paths, how: 'static' }));
      const file = readGlbChunks(toGlb(asset, { animations: true, keepParts, physics: true }));
      const [rest, end] = [0, 1].map((time) =>
        ['actor_collider', 'body_collider'].map((start) => {
          const nodes = file.json['nodes'] as { name: string }[];
          const name = nodes.find((n) => n.name.startsWith(start))?.name ?? start;
          return standing(file, name, { clip: 'act', time });
        }),
      );
      // Its box spans the badge and the leaf too, so ask how far it went: the last key's length.
      expect(apart([rest?.[0] ?? [0, 0, 0]], [end?.[0] ?? [0, 0, 0]])).toBeCloseTo(
        Math.sqrt(0.5 * 0.5 + 0.25 * 0.25 + 0.2 * 0.2),
        5,
      );
      // The floor alone: 0.1 m thick from z = −1.
      expect([rest?.[1], end?.[1]]).toEqual([
        [0, 0, -0.95],
        [0, 0, -0.95],
      ]);
    });
});
