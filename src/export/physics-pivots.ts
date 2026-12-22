// Collision geometry per exported pivot: the same grouping the GLB writer uses (merge-pivots.ts:
// groups and moving parts are pivots, static top-level geometry is `body`), but over EVERY layer
// (glass, paint, glow) and skipping parts that opt out (`collider: 'none'`) or are leaf cards
// (`surface: 'cutout'`). A non-pivot part that names a shape gets its own entry. Meshes come back
// in the pivot's own frame, ready for fitting.

import {
  type CompiledAsset,
  type Mesh,
  merge,
  type Part,
  ROOT_PART,
  type WorldTransform,
  worldTransforms,
} from '../core/index.ts';
import { AT_ROOT, intoPivot } from './pivot-space.ts';

/** Name of the static root pivot (matches mergeToPivots). */
export const BODY = ROOT_PART;

type ColliderKind = NonNullable<Part['collider']>;

export interface PivotGeometry {
  /** Pivot part name, or BODY for static top-level geometry (attached to the asset root). */
  readonly pivot: string;
  /** Collider node prefix: the pivot, or a part that asked for its own shape. */
  readonly label: string;
  /** The parts whose geometry this is, in part order. */
  readonly parts: readonly string[];
  readonly mesh: Mesh;
  /** The same geometry per source part (compound colliders split along these). */
  readonly pieces: readonly Mesh[];
  /** The pivot part's own `collider` option (BODY: 'auto'). */
  readonly collider: ColliderKind;
}

const isPivot = (p: Part): boolean => p.mesh === null || p.motion !== null;

/** `mesh` in its pivot's frame, shape only: skin and morphs would make rigid + skinned unmergeable. */
function local(mesh: Mesh, part: WorldTransform, pivot: WorldTransform): Mesh {
  const { joints: _joints, weights: _weights, morphs: _morphs, ...shape } = mesh;
  return intoPivot(shape, part, pivot);
}

/** Collision geometry per pivot, in pivot order (BODY first), deterministic. */
export function pivotGeometry(asset: CompiledAsset): PivotGeometry[] {
  const byName = new Map(asset.parts.map((p) => [p.name, p]));
  const xf = worldTransforms(asset.parts);
  const pivotOf = (p: Part): string => {
    if (isPivot(p)) return p.name;
    let cur = p.parent ? byName.get(p.parent) : undefined;
    while (cur && !isPivot(cur)) cur = cur.parent ? byName.get(cur.parent) : undefined;
    return cur?.name ?? BODY;
  };
  const bucket = () => ({ parts: [] as string[], meshes: [] as Mesh[] });
  const buckets = new Map([[BODY, bucket()]]);
  for (const p of asset.parts) if (isPivot(p)) buckets.set(p.name, bucket());
  const own: PivotGeometry[] = [];
  for (const p of asset.parts) {
    if (!p.mesh || p.mesh.indices.length === 0) continue;
    if (p.collider === 'none' || (p.surface === 'cutout' && p.collider === undefined)) continue;
    const pivot = pivotOf(p);
    const pt = pivot === BODY ? AT_ROOT : (xf.get(pivot) ?? AT_ROOT);
    const mesh = local(p.mesh, xf.get(p.name) ?? AT_ROOT, pt);
    // A non-pivot part naming a shape gets its own collider on its pivot.
    if (!isPivot(p) && p.collider !== undefined && p.collider !== 'auto')
      own.push({
        pivot,
        label: p.name,
        parts: [p.name],
        mesh,
        pieces: [mesh],
        collider: p.collider,
      });
    else {
      const b = buckets.get(pivot);
      b?.parts.push(p.name);
      b?.meshes.push(mesh);
    }
  }
  const out: PivotGeometry[] = [];
  for (const [pivot, { parts, meshes }] of buckets) {
    if (meshes.length === 0) continue;
    const collider = byName.get(pivot)?.collider ?? 'auto';
    out.push({ pivot, label: pivot, parts, mesh: merge(meshes), pieces: meshes, collider });
  }
  out.push(...own);
  return out;
}
