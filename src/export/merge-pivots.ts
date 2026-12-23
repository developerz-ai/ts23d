// Batching for engines: every part that is NOT a pivot is merged into its nearest pivot ancestor,
// so draw calls = pivots with geometry, not parts. A pivot is anything the engine may move: a
// group (`ctx.group`, a named handle like `turret`, `gun`, `door_l`) or a part with `motion`.
// Static top-level geometry merges into one `body` part. Names the engine binds to survive.
// Non-opaque surfaces split into `<pivot>_<surface>` children (one draw call per surface), and
// glowing parts (GlbOptions.glow) into `<pivot>_glow_<i>` children with their emissive material,
// and painted parts (`paint: slot`) into `<pivot>_paint_<slot>` children with the slot's material,
// and finished parts (`finish: name`) into `<pivot>_finish_<name>` children with the finish's.
// Wear-slot parts first give up their bare triangles to the pivot's own mesh (paint-wear.ts).
// Parts with their own texture set (ADR 016) never mix with trim-sheet geometry: a pivot whose own
// geometry is all ONE set carries that set itself; otherwise each set in use splits into a
// `<pivot>_tex_<set>` child (`<pivot>_cutout_tex_<set>` for its cutout parts).
// A pivot whose static parent merged away is re-parented to its nearest surviving pivot ancestor
// (or the root), with `at` / `yaw` re-expressed so its world transform is exactly what QA measured.
// Unskinned meshes merging into a skinned one, or into another material layer of its pivot, bind
// rigidly to their nearest bone. Bones live in the asset frame, so a skinned mesh must sit at the
// root: a group that never moves (no motion up to the root, no clip keying it; a `ctx.use` prefix
// group) hands its geometry to the root, baked into world space, once any of it is skinned.
// A part a clip keys morph weights on keeps its own node under the pivot it would merge into
// (D555): the track still finds it by name, and its targets keep the order the keys are in; so does
// the `<part>_bare` cut from it. If a clip turns, shifts or scales that part too it is a pivot like
// any other, with its own origin, and wears its own layer on its node. Morphs only share a mesh when
// one key drives them all (morph-routes.ts).

import {
  type CompiledAsset,
  type Mesh,
  merge,
  type Part,
  ROOT_PART,
  rotateZ,
  Ts23dError,
  type Vec3,
  type WorldTransform,
  worldTransforms,
} from '../core/index.ts';
import { type Layer, layerOf, layersIn } from './merge-layers.ts';
import { morphDrivers } from './morph-routes.ts';
import { splitWornParts } from './paint-wear.ts';
import { AT_ROOT, clipKeyed, intoPivot, pivotRule, stillIn } from './pivot-space.ts';
import { bindLoose } from './skin.ts';
import { mergedFrom } from './written-as.ts';

/** Merged layer parts that glow → index of the glow rule (read by the GLB writer). */
export const glowLayer = new WeakMap<Part, number>();

/** `*`/`?` glob → anchored RegExp (export cannot import /qa: same tier). */
export const globRe = (pattern: string): RegExp =>
  new RegExp(
    `^${pattern
      .replace(/[.+^${}()|[\]\\]/g, '\\$&')
      .replaceAll('*', '.*')
      .replaceAll('?', '.')}$`,
  );

export function mergeToPivots(
  compiled: CompiledAsset,
  glow: readonly (readonly string[])[] = [],
): CompiledAsset {
  const asset = splitWornParts(compiled);
  const morphKeyed = clipKeyed(asset, true);
  const driver = morphDrivers(compiled);
  const recipe = new Set(compiled.parts.map((p) => p.name));
  // A recipe's rigid prop merging into a skinned body binds to its nearest bone (skin.ts).
  // The body's layers are separate meshes: a rigid prop rides its bone in whichever it lands.
  const skinned = new Set<string>();
  const join = (ms: readonly Mesh[], pivot: string): Mesh =>
    merge(bindLoose(ms, asset.skeleton, skinned.has(pivot)));
  const glowRes = glow.map((globs) => globs.map(globRe));
  const glowOf = (name: string): number => glowRes.findIndex((rs) => rs.some((r) => r.test(name)));
  const byName = new Map(asset.parts.map((p) => [p.name, p]));
  const xf = worldTransforms(asset.parts);
  const ROOT = ROOT_PART;
  const isPivot = pivotRule(asset);
  const pivotAbove = (p: Part): Part | undefined => {
    let cur = p.parent ? byName.get(p.parent) : undefined;
    while (cur && !isPivot(cur)) cur = cur.parent ? byName.get(cur.parent) : undefined;
    return cur;
  };
  const pivotOf = (p: Part): string => pivotAbove(p)?.name ?? ROOT;
  // A clip that keys the part called like the static root makes it a pivot, and what merges into the
  // root hangs on it (glb-checks.ts refuses that where it would move along).
  const root = byName.get(ROOT);
  const rootMoves = root !== undefined && isPivot(root);
  const frameOf = (pivot: string): WorldTransform =>
    pivot === ROOT && !rootMoves ? AT_ROOT : (xf.get(pivot) ?? AT_ROOT);
  const nodeUnder = (pivot: string): string | null => (pivot === ROOT && !rootMoves ? null : pivot);
  // Buckets keyed by pivot + layer: opaque merges into the pivot's own mesh; each other layer in
  // use becomes one child `<pivot>_<layer>` so materials never mix in a primitive.
  const extra = new Map<string, Mesh[]>();
  const landed: { part: string; pivot: string; layer: string }[] = [];
  const bucket = (part: string, pivot: string, layer: string, mesh: Mesh): void => {
    landed.push({ part, pivot, layer });
    const k = `${pivot}|${layer}`;
    const known = extra.get(k);
    if (known) known.push(mesh);
    else extra.set(k, [mesh]);
  };
  // Pivots that never move (no motion up to the root, no clip keys them) and hold skinned
  // geometry: all of it goes to the root, where the bones are.
  const kept: { part: Part; pivot: string; layer: string }[] = [];
  const still = stillIn(asset);
  const lifted = new Set(
    asset.parts
      .filter((p) => p.mesh?.joints && !isPivot(p))
      .map(pivotOf)
      .filter((pivot) => pivot !== ROOT && still(pivot)),
  );
  // A part called like the static root is the root's own only where it merges there: under a group
  // it says nothing of the static geometry.
  const over = root && pivotOf(root);
  const inRoot = rootMoves || over === ROOT || (over !== undefined && lifted.has(over));
  const ownerOf = (pivot: string): Part | undefined =>
    pivot === ROOT && !inRoot ? undefined : byName.get(pivot);
  // Targets merge by name, and one weight drives a merged target: morphs share a mesh only if one
  // key drives them all. A track on a pivot keys what merges into it; any other keeps a node.
  const apart = (p: Part, pivot: string): boolean => {
    if (morphKeyed.has(p.name)) return p.name !== ROOT || pivot !== ROOT;
    if (!p.mesh?.morphs?.length) return false;
    const whole = recipe.has(p.name) ? p : byName.get(p.parent ?? '');
    const key = whole && driver(whole);
    return key === undefined ? !!ownerOf(pivot)?.mesh && morphKeyed.has(pivot) : key !== pivot;
  };
  for (const p of asset.parts) {
    if (!p.mesh) continue;
    const layer = layerOf(p, glowOf(p.name));
    if (isPivot(p)) {
      if (p.mesh.joints) skinned.add(p.name);
      bucket(p.name, p.name, layer, p.mesh);
      continue;
    }
    const under = pivotOf(p);
    const pivot = lifted.has(under) ? ROOT : under;
    const t = xf.get(p.name) ?? AT_ROOT;
    const mesh = intoPivot(p.mesh, t, frameOf(pivot));
    if (mesh.joints) skinned.add(pivot);
    if (apart(p, pivot)) {
      const parent = nodeUnder(pivot);
      const part: Part = { name: p.name, mesh, at: [0, 0, 0], parent, yaw: 0, motion: null };
      kept.push({ part, pivot, layer });
      continue;
    }
    bucket(p.name, pivot, layer, mesh);
  }
  const { all, sets } = layersIn(asset, glow.length);
  // The pivot's own mesh: its trim-sheet opaque geometry; with none, its ONE opaque texture set
  // (a fully textured body stays the node `body`, so skins, morph tracks and names hold). A pivot
  // whose morphs a clip keys always wears its own layer: the keys drive the targets on its node.
  const ownOf = (pivot: string): Layer | null => {
    const p = ownerOf(pivot);
    if (p?.mesh && morphKeyed.has(pivot))
      return all.find((l) => l.key === layerOf(p, glowOf(pivot))) ?? null;
    if (extra.has(`${pivot}|opaque`)) return { key: 'opaque', props: {} };
    const own = sets.filter((s) => extra.has(`${pivot}|${s.key}`));
    return own.length === 1 ? (own[0] ?? null) : null;
  };
  const meshOf = (pivot: string, layer: Layer | null): Mesh | null => {
    const meshes = layer ? extra.get(`${pivot}|${layer.key}`) : undefined;
    return meshes ? join(meshes, pivot) : null;
  };
  const parts: Part[] = [];
  const layers = (pivot: string, parent: string | null, own: Layer | null): void => {
    for (const layer of all) {
      const mesh = layer.key === own?.key ? null : meshOf(pivot, layer);
      if (!mesh) continue;
      const part: Part = {
        name: `${pivot}_${layer.key}`,
        mesh,
        at: [0, 0, 0],
        parent,
        yaw: 0,
        motion: null,
        ...layer.props,
      };
      add(part, layer.glow);
    }
  };
  const add = (part: Part, glows: number | undefined): void => {
    if (glows !== undefined) glowLayer.set(part, glows);
    parts.push(part);
  };
  if (!rootMoves) {
    const body = ownOf(ROOT);
    const mesh = meshOf(ROOT, body);
    const still = { at: [0, 0, 0], parent: null, yaw: 0, motion: null } as const;
    if (mesh) add({ name: ROOT, mesh, ...still, ...body?.props }, body?.glow);
    layers(ROOT, null, body);
  }
  // A pivot under a static (merged) parent keeps its world transform under the nearest pivot.
  const reparented = (p: Part): Pick<Part, 'parent' | 'at' | 'yaw'> => {
    const parent = p.parent ? byName.get(p.parent) : undefined;
    // Only these three: spreading `p` would hand its paint / finish / textures to the merged mesh.
    if (!parent || isPivot(parent)) return { parent: p.parent, at: p.at, yaw: p.yaw };
    const anchor = pivotOf(p);
    const w = xf.get(p.name) ?? AT_ROOT;
    const a = frameOf(anchor);
    const d: Vec3 = [
      w.origin[0] - a.origin[0],
      w.origin[1] - a.origin[1],
      w.origin[2] - a.origin[2],
    ];
    return { parent: nodeUnder(anchor), at: rotateZ(d, -a.yaw), yaw: w.yaw - a.yaw };
  };
  for (const p of asset.parts) {
    if (!isPivot(p)) continue;
    const own = ownOf(p.name);
    const { surface: _drop, paint: _slot, finish: _finish, textures: _set, ...rest } = p;
    const mesh = meshOf(p.name, own);
    add({ ...rest, ...reparented(p), mesh, ...own?.props }, mesh ? own?.glow : undefined);
    layers(p.name, p.name, own);
  }
  for (const { part, pivot, layer } of kept) {
    const l = all.find((x) => x.key === layer);
    // Beside a skin it rides its nearest bone, as it would merged.
    add({ ...part, mesh: part.mesh && join([part.mesh], pivot), ...l?.props }, l?.glow);
  }
  // What is kept apart only from its pivot's keys sits at the pivot's origin: no clip may turn it.
  const own = new Set([
    ...asset.parts.filter(isPivot).map((p) => p.name),
    ...kept.flatMap(({ part }) => (morphKeyed.has(part.name) ? [part.name] : [])),
  ]);
  const into = new Map(kept.map(({ part }) => [part.name, part.name]));
  for (const { part, pivot, layer } of landed)
    into.set(part, layer === ownOf(pivot)?.key ? pivot : `${pivot}_${layer}`);
  if (into.get(ROOT) === ROOT) own.add(ROOT);
  return mergedFrom({ ...asset, parts: unique(parts) }, { own, into });
}

/** A generated `<pivot>_<layer>` node named like a recipe pivot: clips and engines would bind to
 *  whichever comes first, so refuse it. */
function unique(parts: readonly Part[]): Part[] {
  const seen = new Set<string>();
  for (const p of parts) {
    if (seen.has(p.name) && p.name === ROOT_PART)
      throw new Ts23dError('T3D_RECIPE_INVALID', {
        cause: `a clip keys the morph targets of the part '${ROOT_PART}', which needs a node of its own, and the merged static root of the file has that name too`,
        fix: `rename the part '${ROOT_PART}' and the clip's target: '${ROOT_PART}' is the merged static root`,
      });
    if (seen.has(p.name))
      throw new Ts23dError('T3D_RECIPE_INVALID', {
        cause: `merging made two nodes named '${p.name}': a pivot of the recipe and a generated '<pivot>_<opaque|surface|glow_i|paint_x|finish_x|tex_x>' layer`,
        fix: `rename the pivot '${p.name}' (e.g. '${p.name}_pivot'): '<pivot>_glass', '<pivot>_paint_<slot>' and the like are generated names`,
      });
    seen.add(p.name);
  }
  return [...parts];
}
