// Moving meshes between the frames of the exported tree: a part's mesh into its pivot's space
// (merge-pivots.ts), and a skinned part to the asset root when parts keep their own nodes
// (`keepParts`). Bones live in the asset frame, so a skinned mesh may leave its place in the tree
// only if nothing above it moves: no motion up to the root, no clip keying it.

import {
  type CompiledAsset,
  dmath,
  type Mesh,
  type Part,
  type WorldTransform,
  worldTransforms,
} from '../core/index.ts';

export const AT_ROOT: WorldTransform = { origin: [0, 0, 0], yaw: 0 };

/** Every xyz of `from` turned about Z by each yaw in order (directions: normals, morph deltas). */
function turned(from: Float32Array, ...yaws: readonly number[]): Float32Array {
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

/**
 * Whether the part or group named so never moves: no motion up to the root, no clip turning,
 * shifting or scaling it (a `weights` track moves no node).
 */
export function stillIn(asset: CompiledAsset): (name: string) => boolean {
  const byName = new Map(asset.parts.map((p) => [p.name, p]));
  const keyed = new Set(
    (asset.clips ?? []).flatMap((c) =>
      c.tracks.flatMap((t) => ('part' in t && t.path !== 'weights' ? [t.part] : [])),
    ),
  );
  return (name) => {
    for (let q = byName.get(name); q; q = q.parent ? byName.get(q.parent) : undefined)
      if (q.motion !== null || keyed.has(q.name)) return false;
    return true;
  };
}

/**
 * Every skinned part at the asset root, its placement baked into its vertices (what merging does);
 * its own children keep their world place. One under something that moves stays, for writeSkin to
 * refuse with its name.
 */
export function skinnedToRoot(asset: CompiledAsset): CompiledAsset {
  const still = stillIn(asset);
  const placed = (p: Part): boolean =>
    p.parent !== null || p.yaw !== 0 || p.at.some((v) => v !== 0);
  const baked = new Set(
    asset.parts.flatMap((p) => (p.mesh?.joints && placed(p) && still(p.name) ? [p.name] : [])),
  );
  if (baked.size === 0) return asset;
  const world = worldTransforms(asset.parts);
  const parts = asset.parts.map((p) => {
    const t = world.get(p.name) ?? AT_ROOT;
    if (p.mesh && baked.has(p.name))
      return {
        ...p,
        mesh: intoPivot(p.mesh, t, AT_ROOT),
        at: AT_ROOT.origin,
        yaw: 0,
        parent: null,
      };
    return p.parent !== null && baked.has(p.parent) ? { ...p, at: t.origin, yaw: t.yaw } : p;
  });
  return { ...asset, parts };
}
