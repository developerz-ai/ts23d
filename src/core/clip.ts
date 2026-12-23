// Named keyframe clips: tracks of baked keys on bones or parts (walk, idle, bite). Springs, IK and
// gaits are baked into these, never run in the engine (ADR 013). A part's `Motion` stays as is;
// export turns it into the reserved `run` clip.

import { Ts23dError } from './errors.ts';
import { checkKeys, checkWord, didYouMean } from './suggest.ts';
import { quatFromAxisAngle, quatRotate } from './vec.ts';

export type TrackPath = 'rotation' | 'translation' | 'scale' | 'weights';

/** Values per key: quaternion xyzw, xyz, xyz; `weights` = one per morph target. */
export const TRACK_STRIDE: Readonly<Record<Exclude<TrackPath, 'weights'>, number>> = {
  rotation: 4,
  translation: 3,
  scale: 3,
};

interface TrackKeys {
  readonly path: TrackPath;
  /** Key times in seconds, strictly increasing, within 0..clip.seconds. */
  readonly times: Float32Array;
  /** times.length × stride values, key-major. */
  readonly values: Float32Array;
  /** Of `weights`: the morph targets a key's values are for, in their order. Without them it is LOD0's
   *  order, and a far LOD exported alone has to ask for it (`GlbOptions.lods`). */
  readonly targets?: readonly string[];
}

/** Keys on exactly one target: a bone (`ctx.bone`) or a part (`ctx.part`). */
export type Track = TrackKeys & ({ readonly bone: string } | { readonly part: string });

export interface Clip {
  readonly name: string;
  readonly seconds: number;
  readonly loop: boolean;
  readonly tracks: readonly Track[];
}

/** Clip name the baked `Motion` of parts exports as; recipes may not declare it. */
export const RUN_CLIP = 'run';

export const trackTarget = (t: Track): { kind: 'bone' | 'part'; name: string } =>
  'bone' in t ? { kind: 'bone', name: t.bone } : { kind: 'part', name: t.part };

const EXAMPLE =
  "{ part: 'door', path: 'translation', times: new Float32Array([0, 1]), values: new Float32Array([0, 0, 0, 0, 0.9, 0]) }";
const PATHS: Readonly<Record<TrackPath, true>> = {
  rotation: true,
  translation: true,
  scale: true,
  weights: true,
};
const TRACK = {
  bone: true,
  part: true,
  path: true,
  times: true,
  values: true,
  targets: true,
} as const;
const TRACK_MEANT = { target: 'part', node: 'part', property: 'path', keys: 'values' };

/** The first rotation key whose length is not 1 within 1%, else −1. */
function unturned(values: Float32Array): number {
  for (let i = 0; i + 3 < values.length; i += 4) {
    let sq = 0;
    for (let k = 0; k < 4; k++) sq += (values[i + k] ?? 0) * (values[i + k] ?? 0);
    if (!(Math.abs(sq - 1) < 0.02)) return i / 4;
  }
  return -1;
}

/** What is wrong with the morph targets a track of `stride` values a key names, or undefined. */
function misnamed({ path, targets }: Track, stride: number): string | undefined {
  if (targets === undefined) return undefined;
  if (path !== 'weights') return `names morph targets, and ${path} keys have none`;
  // (Array.from: `every` passes over the holes of a sparse list.)
  if (!Array.isArray(targets) || !Array.from(targets).every((n) => typeof n === 'string' && n))
    return 'has targets that are not a list of names';
  if (new Set(targets).size !== targets.length) return 'names a morph target twice';
  return targets.length === stride
    ? undefined
    : `names ${targets.length} morph targets and gives ${stride} weights a key`;
}

/** One clip's own shape: name, length, keys sorted, finite, the right count per path. */
export function checkClip(asset: string, c: Clip): Clip {
  const where = `clip '${c.name}' in '${asset}'`;
  const bad = (cause: string, fix: string): never => {
    throw new Ts23dError('T3D_RECIPE_INVALID', { cause: `${where}: ${cause}`, fix });
  };
  if (!/^[a-z][a-z0-9_]*$/.test(c.name)) bad('name is not snake_case', 'rename it, e.g. walk');
  if (c.name === RUN_CLIP)
    bad(`'${RUN_CLIP}' is reserved for part motions`, 'name it for what it does: walk, idle, trot');
  if (!(Number.isFinite(c.seconds) && c.seconds > 0))
    bad(`seconds ${c.seconds} is not > 0`, 'give the clip length in seconds, e.g. 1.2');
  if (!Array.isArray(c.tracks)) bad('has no tracks', `add keys: tracks: [${EXAMPLE}]`);
  if (c.tracks.length === 0) bad('has no tracks', 'add a track or drop the clip');
  const seen = new Set<string>();
  c.tracks.forEach((t, i) => {
    checkKeys(`${where}: track ${i}`, t, TRACK, TRACK_MEANT);
    if ('bone' in t && 'part' in t && t.bone !== undefined && t.part !== undefined)
      bad(
        `track ${i} names a bone and a part`,
        'a track moves one of them: write a track for each',
      );
    const { kind, name } = trackTarget(t);
    if (typeof name !== 'string') bad(`track ${i} moves nothing`, `name its target: ${EXAMPLE}`);
    checkWord(`${where}: track ${i} path`, t.path, PATHS);
    if (!(t.times instanceof Float32Array && t.values instanceof Float32Array))
      bad(
        `track ${i} (${kind} '${name}') has times or values that are not a Float32Array`,
        `wrap them: ${EXAMPLE}`,
      );
    const label = `track ${i} (${kind} '${name}' ${t.path})`;
    const key = `${kind}:${name}:${t.path}`;
    if (seen.has(key)) bad(`${label} is keyed twice`, 'merge the keys into one track');
    seen.add(key);
    if (t.times.length === 0) bad(`${label} has no keys`, 'add at least one key');
    let prev = -Infinity;
    for (const time of t.times) {
      if (!(Number.isFinite(time) && time >= 0 && time <= c.seconds + 1e-6))
        bad(`${label} key time ${time} is outside 0..${c.seconds}`, 'clamp keys to the clip');
      if (time <= prev)
        bad(
          `${label} times are not strictly increasing (${prev} then ${time})`,
          'sort the keys by time and drop duplicates',
        );
      prev = time;
    }
    const stride = t.path === 'weights' ? t.values.length / t.times.length : TRACK_STRIDE[t.path];
    if (!Number.isInteger(stride) || stride < 1 || t.values.length !== t.times.length * stride)
      bad(
        `${label} has ${t.values.length} values for ${t.times.length} keys`,
        t.path === 'weights'
          ? 'give one weight per morph target per key'
          : `give ${stride} values per key`,
      );
    const names = misnamed(t, stride);
    if (names !== undefined)
      bad(
        `${label} ${names}`,
        "name each once, in the order of the values: targets: ['blink', 'talk']",
      );
    if (!t.values.every(Number.isFinite))
      bad(`${label} has a non-finite value`, 'bake finite keys');
    const flat = t.path === 'rotation' ? unturned(t.values) : -1;
    if (flat >= 0)
      bad(
        `${label} key ${flat} is not a unit quaternion`,
        'rotation keys are [x, y, z, w] of length 1: quatFromAxisAngle([0, 0, 1], radians); no turn is [0, 0, 0, 1]',
      );
  });
  return c;
}

/**
 * Bone keys turned by the instance's world yaw (D556). Joints carry no rest rotation, so a bone's
 * keys live in the asset frame: rotation keys are conjugated (yaw ⊗ key ⊗ yaw⁻¹), translation keys
 * turn about Z. Scale keys stay: only a uniform scale reads the same in a turned frame.
 */
function turnBoneKeys(t: Track, yaw: number): Float32Array {
  if (yaw === 0 || (t.path !== 'rotation' && t.path !== 'translation')) return t.values;
  const out = new Float32Array(t.values.length);
  const v = (i: number): number => t.values[i] ?? 0;
  const q = quatFromAxisAngle([0, 0, 1], yaw);
  if (t.path === 'translation') {
    for (let i = 0; i < out.length; i += 3) out.set(quatRotate(q, [v(i), v(i + 1), v(i + 2)]), i);
    return out;
  }
  for (let i = 0; i < out.length; i += 4) {
    const axis = quatRotate(q, [v(i), v(i + 1), v(i + 2)]);
    out.set([axis[0], axis[1], axis[2], v(i + 3)], i);
  }
  return out;
}

/** A child asset's clip seen from the parent: prefixed names, bone keys turned by `yaw`. */
export function useClip(c: Clip, prefix: string, yaw = 0): Clip {
  return {
    ...c,
    name: `${prefix}_${c.name}`,
    tracks: c.tracks.map((t) =>
      'bone' in t
        ? { ...t, bone: `${prefix}_${t.bone}`, values: turnBoneKeys(t, yaw) }
        : { ...t, part: `${prefix}_${t.part}` },
    ),
  };
}

/** The names an asset has: a map keyed by them (an error can then suggest one), or a predicate. */
type Names = ReadonlyMap<string, unknown> | ((name: string) => boolean);

/** Every clip valid, names unique, every track on a bone or part the asset has. */
export function checkClips(
  asset: string,
  clips: readonly Clip[],
  has: { readonly bone: Names; readonly part: Names },
): readonly Clip[] {
  const names = new Set<string>();
  for (const c of clips) {
    checkClip(asset, c);
    if (names.has(c.name))
      throw new Ts23dError('T3D_RECIPE_INVALID', {
        cause: `clip '${c.name}' in '${asset}' is declared twice`,
        fix: 'give each clip a unique name: walk, trot, idle',
      });
    names.add(c.name);
    for (const t of c.tracks) {
      const { kind, name } = trackTarget(t);
      const names = has[kind];
      const known = typeof names === 'function' ? names(name) : names.has(name);
      if (!known)
        throw new Ts23dError('T3D_RECIPE_INVALID', {
          cause: `clip '${c.name}' in '${asset}' keys ${kind} '${name}', which the asset does not have${didYouMean(name, typeof names === 'function' ? [] : names.keys())}`,
          fix: `add it with ctx.${kind}('${name}', …) or key an existing ${kind}`,
        });
    }
  }
  return clips;
}
