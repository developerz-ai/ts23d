// The recipe the clip film test plays (clip-film.test.ts): one keyed part or group, in any material and
// with any keys, among parts that may share its mesh when the export merges them.

import {
  type Asset,
  type Clip,
  defineAsset,
  type Mesh,
  type PartOptions,
  quatFromAxisAngle,
  type Vec3,
} from '../core/index.ts';
import { box } from '../primitives/index.ts';
import type { GlbOptions } from './glb-options.ts';
import { hide, plate } from './texture-fixtures.ts';

const RED: Vec3 = [0.5, 0.04, 0.03];
const STEEL: Vec3 = [0.3, 0.3, 0.29];
export const GREY: Vec3 = [0.4, 0.4, 0.4];
export const cube = (size: number, color: Vec3): Mesh => box({ size: [size, size, size], color });

/** Two morph targets: the +Z side pushed up, the +X side pushed out. */
export const morphing = (m: Mesh, names: readonly [string, string] = ['up', 'out']): Mesh => {
  const push = (axis: number): Float32Array =>
    m.positions.map((v, i) => (i % 3 === axis && v > 0.01 ? 0.05 + 0.01 * axis : 0));
  return {
    ...m,
    morphs: [
      { name: names[0], positions: push(2) },
      { name: names[1], positions: push(0) },
    ],
  };
};
/** The paint chipped off the whole top face: bare triangles leave a wear slot's mesh. */
const chipped = (m: Mesh): Mesh => {
  const colors = m.colors.slice();
  for (let v = 0; v < colors.length / 3; v++)
    if ((m.positions[v * 3 + 2] ?? 0) > 0.05) colors.set(STEEL, v * 3);
  return { ...m, colors };
};

/** Half on each of two bones. */
export const bound = (m: Mesh): Mesh => {
  const slots = (m.positions.length / 3) * 4;
  return {
    ...m,
    joints: new Uint16Array(slots).map((_, i) => i % 2),
    weights: new Float32Array(slots).map((_, i) => (i % 4 < 2 ? 0.5 : 0)),
  };
};

export interface Look {
  readonly mesh: Mesh;
  readonly o?: PartOptions;
  readonly glb?: GlbOptions;
}
export const LOOKS: Readonly<Record<string, Look>> = {
  plain: { mesh: cube(0.2, GREY) },
  painted: { mesh: cube(0.2, RED), o: { paint: 'team' } },
  'painted and worn': { mesh: chipped(cube(0.2, RED)), o: { paint: 'worn' } },
  glass: { mesh: cube(0.2, GREY), o: { surface: 'glass' } },
  finished: { mesh: cube(0.2, GREY), o: { finish: 'velvet' } },
  glowing: { mesh: cube(0.2, GREY), glb: { glow: [{ parts: ['act*', 'body'] }] } },
  textured: { mesh: plate(2, [1, 1, 1], 1, [0.2, 0, 0.2]), o: { textures: hide } },
};

export const TIMES = new Float32Array([0, 0.4, 1]);
export const KEYS = {
  weights: [0, 0, 1, 0.25, 0.5, 1],
  translation: [0, 0, 0, 0.3, 0.1, 0, 0.5, -0.25, 0.2],
  rotation: [
    [0, 0, 0, 1],
    quatFromAxisAngle([0.6, 0, 0.8], 0.5),
    quatFromAxisAngle([0, 1, 0], 1.2),
  ].flat(),
  scale: [1, 1, 1, 1.5, 1, 1, 1, 0.5, 2],
} as const;
export type Path = keyof typeof KEYS;
const PATHS = Object.keys(KEYS) as Path[];
/** Every combination of them. */
export const KEYED = Array.from({ length: 15 }, (_, i) =>
  PATHS.filter((_p, k) => ((i + 1) >> k) & 1),
);
export const clipOf = (part: string, paths: readonly Path[]): Clip => ({
  name: 'act',
  seconds: 1,
  loop: false,
  tracks: paths.map((path) => ({ part, path, times: TIMES, values: new Float32Array(KEYS[path]) })),
});

export interface Rig {
  readonly look: Look;
  readonly paths: readonly Path[];
  readonly how: 'static' | 'swaying' | 'skinned' | 'grouped' | 'grouped, skinned';
  /** The keyed part's name (default `actor`); without `floor` nothing else goes in the static root. */
  readonly name?: string;
  readonly floor?: boolean;
}
/**
 * The keyed part under a yawed post that merges away, with what may share its mesh: a plain knob, a
 * badge of its own look, a leaf with a target nobody keys. A group hangs on it, with targets of the
 * same names that stay still. `grouped`: the clip keys a group, and so the targets of both its
 * parts, by name: the second lists them the other way round, in another material.
 */
export function rig({ look, paths, how, name = 'actor', floor = true }: Rig): Asset {
  const { mesh, o = {} } = look;
  const [skinned, grouped] = [how.endsWith('skinned'), how.startsWith('grouped')];
  return defineAsset({
    name: 'rig',
    kind: 'prop',
    budget: { triangles: [9999, 9999, 9999], textureSets: { count: 1, size: 1024 } },
    paint: { team: RED, worn: { colour: RED, wear: true } },
    finishes: { velvet: { sheen: { colour: GREY, roughness: 0.4 } } },
    clips: [clipOf(name, paths)],
    build(ctx) {
      const shape = (m: Mesh): Mesh => (skinned ? bound(m) : m);
      if (skinned) {
        ctx.bone('low', { head: [0, 0, 0], tail: [0, 0, 0.5] });
        ctx.bone('high', { parent: 'low', head: [0, 0, 0.5], tail: [0, 0, 1] });
      }
      if (floor) ctx.part('floor', box({ size: [3, 3, 0.1], at: [0, 0, -1], color: GREY }));
      ctx.group('mount', { at: [1, 2, 0], yaw: 0.4 });
      ctx.part('post', cube(0.1, GREY), { parent: 'mount', at: [0.3, 0, 0.5], yaw: 1.5 });
      // LOD2 gates the targets away.
      const actor = shape(ctx.lod === 2 ? mesh : morphing(mesh));
      const place = { parent: 'post', at: [0.5, 0.1, 0.2], yaw: 0.3 } as const;
      if (grouped) {
        ctx.group(name, place);
        ctx.part('actor_skin', actor, { ...o, parent: name, at: [0, 0, 0.1] });
        const collar = cube(0.15, GREY);
        const swapped = ctx.lod === 2 ? collar : morphing(collar, ['out', 'up']);
        ctx.part('collar', shape(swapped), { parent: name });
      } else if (how === 'swaying')
        ctx.part(name, actor, {
          ...o,
          parent: 'post',
          at: place.at,
          motion: { kind: 'sway', axis: [1, 0, 0], degrees: 20, hz: 1 },
        });
      else if (name === 'body') ctx.part(name, actor, { ...o, at: place.at, yaw: place.yaw });
      else ctx.part(name, actor, { ...o, ...place });
      ctx.part('knob', cube(0.05, GREY), { parent: name, at: [0.2, 0, 0] });
      ctx.part('badge', mesh, { ...o, parent: name, at: [0, 0.3, 0] });
      if (!grouped)
        ctx.part('leaf', morphing(mesh, ['curl', 'up']), { ...o, parent: name, at: [0, -0.3, 0] });
      ctx.group('tip', { parent: name, at: [0.4, 0, 0], yaw: 0.2 });
      ctx.part('ball', morphing(cube(0.07, GREY)), { parent: 'tip' });
    },
  });
}
