// Input checks of the GLB writer: glow rules, the LOD list of a single-file export, and mesh
// attribute arrays that must match their vertex count and be finite before merging reads them (QA
// reports the same as `mesh-arrays` and `non-finite`; this is the export's own lock for callers
// that skip QA).

import { type CompiledAsset, type Mesh, type Part, ROOT_PART, Ts23dError } from '../core/index.ts';
import type { GlowRule } from './materials.ts';
import { clipMoved, pivotRule, stillIn } from './pivot-space.ts';

export function checkGlow(rules: readonly GlowRule[]): void {
  for (const r of rules)
    if (!((r.strength ?? 4) >= 0) || !(r.color ?? [0, 0, 0]).every((c) => c >= 0 && c <= 1))
      throw new Ts23dError('T3D_RECIPE_INVALID', {
        cause: `glow rule for ${JSON.stringify(r.parts)} has a colour outside 0..1 or a negative strength`,
        fix: 'colour is linear 0..1 (hex() converts sRGB); brightness goes in `strength`',
      });
}

export function checkLods(lods: readonly CompiledAsset[]): void {
  const names = new Set(lods.map((l) => l.name));
  const levels = lods.map((l) => l.lod);
  if (
    lods.length === 0 ||
    names.size !== 1 ||
    levels.some((l, i) => i > 0 && l <= (levels[i - 1] ?? 0))
  )
    throw new Ts23dError('T3D_RECIPE_INVALID', {
      cause: `exportLodGlb got LODs [${levels.join(', ')}] of [${[...names].join(', ')}]`,
      fix: 'pass compile(asset, { lod }) results of ONE asset, highest detail first: LOD0, LOD1, LOD2',
    });
  const preview = lods.find((l) => l.variant !== undefined);
  if (preview)
    throw new Ts23dError('T3D_RECIPE_INVALID', {
      cause: `exportLodGlb got '${preview.name}' compiled as variant '${preview.variant}'`,
      fix: 'export compile(asset, { lod }) without `variant`: the GLB carries every variant',
    });
}

/** The LODs whose targets a clip's weights are read by: those the caller passes along, and always the
 *  ones being written. */
export function lodsKnown(
  written: readonly CompiledAsset[],
  along: readonly CompiledAsset[] = [],
): readonly CompiledAsset[] {
  const other = along.find((l) => l.name !== written[0]?.name);
  if (other)
    throw new Ts23dError('T3D_RECIPE_INVALID', {
      cause: `\`lods\` holds LOD${other.lod} of '${other.name}' for a file of '${written[0]?.name}'`,
      fix: 'pass compile(asset, { lod }) results of the asset being written',
    });
  return [...along, ...written];
}

/** Joints carry a skinned mesh and every reader ignores its node: no pivot can move one, and no clip
 *  when the file `plays` them. */
function checkSkinStill(asset: CompiledAsset, plays: boolean): void {
  const still = stillIn(asset, plays ? clipMoved(asset) : new Set());
  const moving = asset.parts.find((p) => p.mesh?.joints && !still(p.name));
  if (moving)
    throw new Ts23dError('T3D_SKIN_INVALID', {
      cause: `skinned part '${moving.name}' in '${asset.name}' is moved or parented: a motion or a clip moves it or a parent of it`,
      fix: 'keep skinned meshes static at the asset root: bones move them, not pivots (key the root bone)',
    });
}

/** A part called like the merged static root moves only alone: what merges into the root would move
 *  along. (`compile` refuses a group or a motion of that name, a clip may still move such a part.) */
function checkRootStill(asset: CompiledAsset): void {
  const byName = new Map(asset.parts.map((p) => [p.name, p]));
  const isPivot = pivotRule(asset);
  const root = byName.get(ROOT_PART);
  if (!root || !isPivot(root) || stillIn(asset)(ROOT_PART)) return;
  const stray = asset.parts.find((p) => {
    // A skin goes to the root from any group that stays still, as this one does (checkSkinStill).
    if (p.mesh?.joints) return true;
    let up: Part | undefined = p.mesh ? p : undefined;
    while (up?.parent && !isPivot(up)) up = byName.get(up.parent);
    return up !== undefined && !isPivot(up);
  });
  if (stray)
    throw new Ts23dError('T3D_RECIPE_INVALID', {
      cause: `a clip or a motion moves the part '${ROOT_PART}' of '${asset.name}', and '${stray.name}' merges into the static root of that name and would move with it`,
      fix: `rename the part '${ROOT_PART}': '${ROOT_PART}' is the merged static root`,
    });
}

/** What the file cannot hold of the recipe's motions and, when it `plays` them, its clips (without
 *  them the asset comes here `atRest`). */
export function checkMoves(asset: CompiledAsset, plays: boolean, keepParts: boolean): void {
  checkSkinStill(asset, plays);
  if (!keepParts) checkRootStill(asset);
}

/**
 * Normals, uvs and colours of the vertex count, whole triangles (else a typed-array RangeError),
 * and no index past the last vertex (an engine reads another mesh's memory, or refuses the file).
 */
export function checkMeshArrays(m: Mesh, label: string): void {
  const verts = m.positions.length / 3;
  const wrong = [
    Number.isInteger(verts) ? '' : `positions ${m.positions.length}`,
    m.normals.length === m.positions.length ? '' : `normals ${m.normals.length}`,
    m.uvs.length === Math.floor(verts) * 2 ? '' : `uvs ${m.uvs.length}`,
    m.colors.length === m.positions.length ? '' : `colors ${m.colors.length}`,
    m.indices.length % 3 === 0 ? '' : `indices ${m.indices.length}`,
  ].filter((w) => w !== '');
  if (wrong.length)
    throw new Ts23dError('T3D_RECIPE_INVALID', {
      cause: `${label} (${Math.floor(verts)} vertices) has attribute arrays of the wrong length: ${wrong.join(', ')}`,
      fix: 'run QA first (the mesh-arrays gate names it); a Mesh needs 3 normals, 2 uvs and 3 colours per vertex and 3 indices per triangle',
    });
  let top = -1;
  for (let i = 0; i < m.indices.length; i++) top = Math.max(top, m.indices[i] ?? 0);
  if (top >= verts)
    throw new Ts23dError('T3D_RECIPE_INVALID', {
      cause: `${label} has a triangle on vertex ${top}, but only ${verts} vertices`,
      fix: 'offset the indices by the vertices already in the mesh when joining two by hand, or join them with merge()',
    });
  checkFinite(label, 'colour', m.colors, 3);
  if (m.weights) checkFinite(label, 'skin weight', m.weights, 4);
  for (const t of m.morphs ?? []) checkFinite(label, `morph '${t.name}' delta`, t.positions, 3);
}

/** What the file stores quantised or sparse: BinWriter never sees a NaN there, which became a 0. */
function checkFinite(label: string, what: string, data: Float32Array, stride: number): void {
  for (let i = 0; i < data.length; i++)
    if (!Number.isFinite(data[i] ?? 0))
      throw new Ts23dError('T3D_RECIPE_INVALID', {
        cause: `${label} has a ${what} ${data[i]} at vertex ${Math.floor(i / stride)}`,
        fix: 'look for a divide by zero or a zero-length normalize in the maths of that mesh',
      });
}
