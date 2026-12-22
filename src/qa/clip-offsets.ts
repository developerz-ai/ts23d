// Advice `clip-offsets`: a clip's translation keys are offsets from the rest pose, so a part that
// stays put has keys at zero. Keys written as places (where the part is, not how far it moved)
// double the rest: the part plays a whole height too high, and at rest, in the renders, nothing
// shows. The numbers only hint at it: every key of the track lies near the target's own rest
// position, which is itself away from the origin. A hull lifted by its own height, or a drawing
// pulled apart to twice its size, has the same keys and means them, so this fails no build: it says
// what will play, and both ways to read it. Each LOD is asked with its own rest pose. Not seen:
// places given for a target that rests near its parent's origin, or that travels farther than half
// its rest distance.

import { type CompiledAsset, dmath, type Track, trackTarget, type Vec3 } from '../core/index.ts';
import type { Finding } from './types.ts';

/** How far from rest a key may lie and still be taken for a place, as a share of the rest distance:
 *  offsets of a clip that starts from rest begin a whole one away. */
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

/** A target whose keys read as places in some of the LODs. */
interface Placed {
  readonly kind: 'bone' | 'part';
  readonly name: string;
  /** Its rest position in each LOD where they do. */
  readonly rests: { readonly lod: number; readonly rest: Vec3 }[];
}

/** The targets of the clip whose keys read as places, by name. */
function placedIn(lods: readonly CompiledAsset[], clip: string): Placed[] {
  const out = new Map<string, Placed>();
  for (const asset of lods)
    for (const t of asset.clips?.find((c) => c.name === clip)?.tracks ?? []) {
      const rest = t.path === 'translation' ? restOf(asset, t) : undefined;
      if (!rest || !arePlaces(t.values, rest)) continue;
      const { kind, name } = trackTarget(t);
      const known = out.get(`${kind} ${name}`);
      if (known) known.rests.push({ lod: asset.lod, rest });
      else out.set(`${kind} ${name}`, { kind, name, rests: [{ lod: asset.lod, rest }] });
    }
  return [...out.values()];
}

/** One line of advice for each clip, however many of its tracks it is about, over all LODs of an
 *  asset or one alone. Not a gate. */
export function clipOffsets(asset: CompiledAsset | readonly CompiledAsset[]): Finding[] {
  const lods = 'parts' in asset ? [asset] : asset;
  return [...new Set(lods.flatMap((a) => (a.clips ?? []).map((c) => c.name)))].flatMap((clip) => {
    const placed = placedIn(lods, clip);
    const [first] = placed;
    const rest = first?.rests[0]?.rest;
    if (!first || !rest) return [];
    const { kind, name, rests } = first;
    const where = rests.length < lods.length ? `LOD${rests.map((r) => r.lod).join(', LOD')}: ` : '';
    const at = ([x, y, z]: Vec3): string => `[${[x, y, z].map((v) => +v.toFixed(3)).join(', ')}]`;
    const apart = new Set(rests.map((r) => at(r.rest))).size > 1;
    const places = apart ? rests.map((r) => `${at(r.rest)} in LOD${r.lod}`).join(', ') : at(rest);
    const more = placed.length > 1 ? ` (and ${placed.length - 1} more, each by its own)` : '';
    return [
      {
        gate: 'clip-offsets',
        code: 'T3D_QA_CLIP_OFFSETS',
        ...(kind === 'part' ? { part: name } : {}),
        message: `${where}clip '${clip}' keeps ${kind} '${name}' about ${dmath.hypot(rest[0], rest[1], rest[2]).toFixed(2)} m from where it rests${more}: its keys all lie next to its rest position ${places}, and keys are offsets from there`,
        fix: `${apart ? `'${name}' rests elsewhere in each LOD, let every LOD place it alike first; ` : ''}if they are meant as places, subtract the rest position from every key, so a '${name}' that stays put has [0, 0, 0]; if it is to stand that far off through the whole clip, they are right as they are`,
      },
    ];
  });
}
