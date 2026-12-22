// Gate `clip-offsets`: a clip's translation keys are offsets from the rest pose, so a part that
// stays put has keys at zero. Keys written as places (where the part is, not how far it moved)
// double the rest: the part plays a whole height too high, and at rest, in the renders, nothing
// shows. Told by the numbers: every key of the track lies near the target's own rest position,
// which is itself away from the origin. Not seen: places given for a target that rests near its
// parent's origin, or that travels farther than half its rest distance.

import { type CompiledAsset, dmath, type Track, trackTarget, type Vec3 } from '../core/index.ts';
import type { Finding, Gate } from './types.ts';

/** How far from rest a key may lie and still be taken for a place, as a share of the rest distance:
 *  real offsets start at zero, a whole one away. */
const NEAR = 0.5;
/** Shortest rest distance judged, metres: next to the origin a place and an offset look alike. */
const AWAY = 0.01;

/** The target's rest position, from its parent's pivot or head. */
function restOf(asset: CompiledAsset, t: Track): Vec3 | undefined {
  const { kind, name } = trackTarget(t);
  if (kind === 'part') return asset.parts.find((p) => p.name === name)?.at;
  const bone = asset.skeleton?.bones.find((b) => b.name === name);
  const parent = asset.skeleton?.bones.find((b) => b.name === bone?.parent);
  const [x, y, z] = parent?.head ?? [0, 0, 0];
  return bone && [bone.head[0] - x, bone.head[1] - y, bone.head[2] - z];
}

/** Every key is a place next to `rest`. */
function arePlaces(values: Float32Array, rest: Vec3): boolean {
  const away = dmath.hypot(rest[0], rest[1], rest[2]);
  if (away < AWAY || values.length < 3) return false;
  for (let i = 0; i < values.length; i += 3) {
    const [x, y, z] = [values[i] ?? 0, values[i + 1] ?? 0, values[i + 2] ?? 0];
    if (dmath.hypot(x - rest[0], y - rest[1], z - rest[2]) > NEAR * away) return false;
  }
  return true;
}

/** Every LOD carries the same clips: LOD0 answers for all. */
export const clipOffsets: Gate = (asset): Finding[] =>
  asset.lod !== 0
    ? []
    : (asset.clips ?? []).flatMap((c) =>
        c.tracks.flatMap((t): Finding[] => {
          if (t.path !== 'translation') return [];
          const rest = restOf(asset, t);
          if (!rest || !arePlaces(t.values, rest)) return [];
          const { kind, name } = trackTarget(t);
          const at = rest.map((v) => +v.toFixed(3)).join(', ');
          return [
            {
              gate: 'clip-offsets',
              code: 'T3D_QA_CLIP_OFFSETS',
              ...(kind === 'part' ? { part: name } : {}),
              message: `clip '${c.name}' moves ${kind} '${name}' by keys that all lie at its rest position [${at}]: played, it stands ${dmath.hypot(rest[0], rest[1], rest[2]).toFixed(2)} m off`,
              fix: `keys are offsets from the rest pose: subtract it, so a '${name}' that stays put has [0, 0, 0]`,
            },
          ];
        }),
      );
