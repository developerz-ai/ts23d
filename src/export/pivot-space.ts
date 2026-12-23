// Moving meshes between the frames of the exported tree: a part's mesh into its pivot's space
// (merge-pivots.ts), and a skinned part to the asset root when parts keep their own nodes
// (`keepParts`), and how far that turned the frame a part's clip keys are offsets in. Bones live in the asset frame, so a skinned mesh may leave its place in the tree
// only if nothing above it moves: no motion up to the root, no clip keying it.

import {
  type CompiledAsset,
  dmath,
  type Mesh,
  type Part,
  ROOT_PART,
  type Track,
  type WorldTransform,
  worldTransforms,
} from '../core/index.ts';

export const AT_ROOT: WorldTransform = { origin: [0, 0, 0], yaw: 0 };

/** Every xyz of `from` turned about Z by each yaw in order (directions: normals, morph deltas). */
export function turned(from: Float32Array, ...yaws: readonly number[]): Float32Array {
  const out = Float32Array.from(from);
  const turns = yaws.map((yaw) => [dmath.cos(yaw), dmath.sin(yaw)] as const);
  for (let i = 0; i < out.length; i += 3) {
    let x = out[i] ?? 0;
    let y = out[i + 1] ?? 0;
    for (const [c, s] of turns) [x, y] = [x * c - y * s, x * s + y * c];
    out[i] = x;
    out[i + 1] = y;
  }
  return out;
}

/** Re-express a part's mesh in its pivot's local space (morph deltas turn, they do not shift). */
export function intoPivot(mesh: Mesh, part: WorldTransform, pivot: WorldTransform): Mesh {
  // Per vertex of every part: the factors are taken once, and the maths written out.
  const [c, s] = [dmath.cos(part.yaw), dmath.sin(part.yaw)];
  const [pc, ps] = [dmath.cos(-pivot.yaw), dmath.sin(-pivot.yaw)];
  const [ox, oy, oz] = part.origin;
  const [px, py, pz] = pivot.origin;
  const from = mesh.positions;
  const positions = new Float32Array(from.length);
  for (let i = 0; i < positions.length; i += 3) {
    const x = from[i] ?? 0;
    const y = from[i + 1] ?? 0;
    const wx = x * c - y * s + ox - px;
    const wy = x * s + y * c + oy - py;
    positions[i] = wx * pc - wy * ps;
    positions[i + 1] = wx * ps + wy * pc;
    positions[i + 2] = (from[i + 2] ?? 0) + oz - pz;
  }
  const turn = part.yaw - pivot.yaw;
  const morphs = mesh.morphs?.map((t) => ({ ...t, positions: turned(t.positions, turn) }));
  return {
    ...mesh,
    positions,
    normals: turned(mesh.normals, part.yaw, -pivot.yaw),
    ...(morphs ? { morphs } : {}),
  };
}

/** Whether the keys of `t`, which turn, shift or scale, all hold their part at its rest pose. */
export const holds = ({ path, values }: Track): boolean =>
  path !== 'weights' &&
  // Of a quaternion x, y and z: at rest they are 0, whatever the sign of w.
  values.every((v, i) => (path === 'rotation' && i % 4 === 3) || v === (path === 'scale' ? 1 : 0));

/** The parts a clip takes away from their rest pose: keys that hold a part there move nothing. */
export const clipMoved = (asset: CompiledAsset): Set<string> =>
  new Set(
    (asset.clips ?? []).flatMap((c) =>
      c.tracks.flatMap((t) => ('part' in t && t.path !== 'weights' && !holds(t) ? [t.part] : [])),
    ),
  );

/** The parts whose morph `weights` a clip keys, or those it turns, shifts or scales. The part called
 *  like the static root is one of these only when it leaves its rest pose: what merges there would
 *  hang on it. */
export function clipKeyed(asset: CompiledAsset, weights: boolean): Set<string> {
  const keyed = new Set(
    (asset.clips ?? []).flatMap((c) =>
      c.tracks.flatMap((t) => ('part' in t && (t.path === 'weights') === weights ? [t.part] : [])),
    ),
  );
  if (!weights && keyed.has(ROOT_PART) && !clipMoved(asset).has(ROOT_PART)) keyed.delete(ROOT_PART);
  return keyed;
}

const stills = new WeakMap<CompiledAsset, CompiledAsset>();

/** The asset for a file that plays no clips: nothing moves the part called like the static root, or
 *  what a skin hangs on, so both merge there with the rest; and no weights ask for a node of that
 *  name under a group, where a static root may have it. The same object each time, for what is
 *  remembered by asset. */
export function atRest(asset: CompiledAsset): CompiledAsset {
  const byName = new Map(asset.parts.map((p) => [p.name, p]));
  const bound = new Set([ROOT_PART]);
  for (const p of asset.parts)
    for (let q = p.mesh?.joints ? p : undefined; q; q = byName.get(q.parent ?? ''))
      bound.add(q.name);
  const nested = (byName.get(ROOT_PART)?.parent ?? null) !== null;
  const drops = (t: Track): boolean =>
    'part' in t && (t.path === 'weights' ? nested && t.part === ROOT_PART : bound.has(t.part));
  if (!(asset.clips ?? []).some((c) => c.tracks.some(drops))) return asset;
  const known = stills.get(asset);
  if (known) return known;
  const clips = (asset.clips ?? []).map((c) => ({
    ...c,
    tracks: c.tracks.filter((t) => !drops(t)),
  }));
  const still = { ...asset, clips };
  stills.set(asset, still);
  return still;
}

/**
 * What merging keeps as a node with geometry of its own: a group, a part with a motion, and a part a
 * clip moves whose morphs are keyed too, or that is called like the static root. (Any other part a
 * clip moves is refused: make it a group.)
 */
export function pivotRule(asset: CompiledAsset): (p: Part) => boolean {
  const [morphKeyed, moved] = [clipKeyed(asset, true), clipKeyed(asset, false)];
  return (p) =>
    p.mesh === null ||
    p.motion !== null ||
    (moved.has(p.name) && (morphKeyed.has(p.name) || p.name === ROOT_PART) && !p.mesh.joints);
}

/**
 * Whether the part or group named so never moves: no motion up to the root, no clip turning,
 * shifting or scaling it away from its rest pose (a `weights` track moves no node). `moved`: the
 * parts clips do that to.
 */
export function stillIn(
  asset: CompiledAsset,
  moved: ReadonlySet<string> = clipMoved(asset),
): (name: string) => boolean {
  const byName = new Map(asset.parts.map((p) => [p.name, p]));
  return (name) => {
    for (let q = byName.get(name); q; q = q.parent ? byName.get(q.parent) : undefined)
      if (q.motion !== null || moved.has(q.name)) return false;
    return true;
  };
}

/**
 * Yaw from the frame of each part's parent in `written` to its parent's in the recipe, for the
 * parts where they differ: a static parent merged away, or the part rides a bone (joints carry no
 * turn). A clip's translation keys are offsets in the recipe's one. Its rotation keys, a baked
 * motion and an emitter's `dir` are read in the part's own frame, which keeps its place.
 */
export function parentTurns(
  recipe: CompiledAsset,
  written: CompiledAsset,
): ReadonlyMap<string, number> {
  const yawIn = (asset: CompiledAsset): ((p: Part) => number) => {
    const world = worldTransforms(asset.parts);
    return (p) => (p.parent === null ? 0 : (world.get(p.parent)?.yaw ?? 0));
  };
  const [was, is] = [yawIn(recipe), yawIn(written)];
  const byName = new Map(recipe.parts.map((p) => [p.name, p]));
  return new Map(
    written.parts.flatMap((p): [string, number][] => {
      const from = byName.get(p.name);
      const rides = typeof p.socket?.data?.['bone'] === 'string' && written.skeleton !== undefined;
      const yaw = from ? was(from) - (rides ? 0 : is(p)) : 0;
      // Below this it is the rounding of two sums of the same yaws.
      return Math.abs(yaw) > 1e-9 ? [[p.name, yaw]] : [];
    }),
  );
}

/**
 * Every skinned part at the asset root, its placement baked into its vertices (what merging does).
 * Its children go to the root too, at their world place: the node of a skinned mesh stands outside
 * the asset frame (skin.ts turns it back to the file's own axes), so nothing may hang on it. One
 * under something that moves stays, for writeSkin to refuse with its name.
 */
export function skinnedToRoot(asset: CompiledAsset): CompiledAsset {
  const still = stillIn(asset);
  const lifted = new Set(
    asset.parts.flatMap((p) => (p.mesh?.joints && still(p.name) ? [p.name] : [])),
  );
  if (lifted.size === 0) return asset;
  const world = worldTransforms(asset.parts);
  const placed = (p: Part): boolean =>
    p.parent !== null || p.yaw !== 0 || p.at.some((v) => v !== 0);
  const parts = asset.parts.map((p) => {
    const t = world.get(p.name) ?? AT_ROOT;
    if (p.mesh && lifted.has(p.name))
      return placed(p)
        ? { ...p, mesh: intoPivot(p.mesh, t, AT_ROOT), at: AT_ROOT.origin, yaw: 0, parent: null }
        : p;
    return p.parent !== null && lifted.has(p.parent)
      ? { ...p, at: t.origin, yaw: t.yaw, parent: null }
      : p;
  });
  return { ...asset, parts };
}

const borrowed = new WeakMap<CompiledAsset, CompiledAsset>();

/** The LODs as one file animates them: every one by the clips of the first, for those are written, or
 *  `atRest` when it plays none. A LOD whose own clips move and key the same parts stays itself. */
export function asPlayed(lods: readonly CompiledAsset[], plays: boolean): readonly CompiledAsset[] {
  if (!plays) return lods.map(atRest);
  const reach = (l: CompiledAsset): string =>
    JSON.stringify(
      [clipKeyed(l, true), clipKeyed(l, false), clipMoved(l)].map((parts) => [...parts].sort()),
    );
  const [top] = lods;
  const clips = top?.clips ?? [];
  const want = top && reach(top);
  return lods.map((l) => {
    if (reach(l) === want) return l;
    const known = borrowed.get(l);
    if (known?.clips === clips) return known;
    const made = { ...l, clips };
    borrowed.set(l, made);
    return made;
  });
}
