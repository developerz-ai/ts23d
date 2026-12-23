// The recipe the weights film plays (clip-weights.test.ts): a group with two parts whose morph targets
// share names, each LOD with its own list of them, and clips that key the group, a part or both.

import {
  type Asset,
  type Clip,
  defineAsset,
  type Lod,
  type Mesh,
  quatFromAxisAngle,
  type Vec3,
} from '../core/index.ts';
import { bound, cube, GREY, type Look, TIMES } from './film-rig-fixtures.ts';

export type Target = 'up' | 'out' | 'side';
const PUSH: Readonly<Record<Target, Vec3>> = {
  up: [0, 0, 0.05],
  out: [0.06, 0, 0],
  side: [0, 0.07, 0],
};
/** The corners on the +X side pushed by each target, by its name. */
const shaped = (m: Mesh, targets: readonly Target[]): Mesh => ({
  ...m,
  ...(targets.length === 0
    ? {}
    : {
        morphs: targets.map((name) => ({
          name,
          positions: m.positions.map((_, i) =>
            (m.positions[i - (i % 3)] ?? 0) > 0.01 ? (PUSH[name][i % 3] ?? 0) : 0,
          ),
        })),
      }),
});

/** Targets of the two parts in one LOD, in the order the recipe adds the parts. */
export type Lists = readonly (readonly ['skin' | 'lid', readonly Target[]])[];
const WHOLE: Lists = [
  ['skin', ['up', 'out']],
  ['lid', ['out', 'side']],
];
/** What the LODs of a recipe may do to their targets; a key's order is LOD0's: up, out, side. */
export const LISTS: Readonly<Record<string, readonly [Lists, Lists, Lists]>> = {
  'the same in every LOD': [WHOLE, WHOLE, WHOLE],
  'one target fewer in each LOD': [
    WHOLE,
    [
      ['skin', ['up']],
      ['lid', ['out', 'side']],
    ],
    [
      ['skin', ['up']],
      ['lid', ['side']],
    ],
  ],
  'another order in each LOD': [
    WHOLE,
    [
      ['skin', ['out', 'up']],
      ['lid', ['side', 'out']],
    ],
    [
      ['lid', ['out', 'side']],
      ['skin', ['up', 'out']],
    ],
  ],
  'one part with none, then both': [
    WHOLE,
    [
      ['skin', []],
      ['lid', ['side']],
    ],
    [
      ['skin', []],
      ['lid', []],
    ],
  ],
};

const track = (part: string, values: readonly number[]) =>
  ({ part, path: 'weights', times: TIMES, values: new Float32Array(values) }) as const;
const GROUP = track('mask', [0, 0, 0, 1, 0.25, 0.6, 0.5, 1, 0.2]);
const LID = track('lid', [0, 0, 0.3, 0.9, 1, 0.1]);
const clip = (name: string, tracks: Clip['tracks']): Clip => ({
  name,
  seconds: 1,
  loop: false,
  tracks,
});
/** One mesh, driven by the group, by itself, by both at once, and moved while its group is keyed. */
export const CLIPS: readonly Clip[] = [
  clip('blink', [GROUP]),
  clip('smile', [LID]),
  // Its own keys first: a second channel from the group on the same mesh would win over them.
  clip('laugh', [LID, GROUP]),
  clip('nod', [
    LID,
    {
      part: 'mask',
      path: 'rotation',
      times: TIMES,
      values: new Float32Array([
        ...[0, 0, 0, 1],
        ...quatFromAxisAngle([0, 1, 0], 0.4),
        ...quatFromAxisAngle([0.6, 0, 0.8], 0.9),
      ]),
    },
  ]),
];

export interface Mask {
  readonly look: Look;
  readonly lists: readonly [Lists, Lists, Lists];
  readonly clips: readonly Clip[];
  /** Both parts hang on bones, and so at the root: nothing may move their group. */
  readonly skinned?: boolean;
}
/** The lid looks different from the skin, and a tag beside them has a target nobody keys. */
export function mask({ look, lists, clips, skinned = false }: Mask): Asset {
  const shape = (m: Mesh): Mesh => (skinned ? bound(m) : m);
  return defineAsset({
    name: 'mask',
    kind: 'prop',
    budget: { triangles: [999, 999, 999], textureSets: { count: 1, size: 1024 } },
    paint: { team: [0.5, 0.04, 0.03], worn: { colour: [0.5, 0.04, 0.03], wear: true } },
    finishes: { velvet: { sheen: { colour: GREY, roughness: 0.4 } } },
    clips: [...clips],
    build(ctx) {
      if (skinned) {
        ctx.bone('low', { head: [0, 0, 0], tail: [0, 0, 0.5] });
        ctx.bone('high', { parent: 'low', head: [0, 0, 0.5], tail: [0, 0, 1] });
      }
      ctx.part('floor', cube(0.5, GREY), { at: [0, 0, -1] });
      ctx.group('mask', { at: [1, 2, 0.5], yaw: 0.4 });
      for (const [name, targets] of lists[ctx.lod as Lod])
        if (name === 'skin')
          ctx.part('skin', shape(shaped(cube(0.3, GREY), targets)), { parent: 'mask' });
        else
          ctx.part('lid', shape(shaped(look.mesh, targets)), {
            ...look.o,
            parent: 'mask',
            at: [0.4, 0.1, 0.2],
            yaw: 0.7,
          });
      ctx.group('string', { parent: 'mask', at: [0, 0.5, 0] });
      ctx.part('tag', shaped(cube(0.1, GREY), ['up']), { parent: 'string' });
    },
  });
}
