// Named glTF animations: `rest` first (viewers auto-play the first clip and glTF has no "paused"
// flag: two STEP keys holding the root's rest rotation keep the file still), then `run` (every
// part's baked Motion, hierarchy.ts) and every declared `Clip` (ADR 013). A clip's track keys a
// bone (its joint node in every LOD tree) or a part (its node, when the GLB still has it as a
// pivot). Keys are relative to rest: rotation turns from the rest pose, translation offsets the
// rest position in the frame of the parent the recipe gave the part, scale is absolute, `weights`
// drives the morph targets of the part or of a group's parts by name, in whichever meshes they were
// written (morph-routes.ts). LOD trees share a sampler when their node's rest pose (or list of targets) is
// the same, so a clip is stored once per distinct rest in a single-file GLB; a LOD
// without the part's morph targets gets no weights key (clip-channels.ts: the rule the manifest's
// `clips` follows too).

import {
  type Clip,
  type CompiledAsset,
  dmath,
  ROOT_PART,
  RUN_CLIP,
  type Track,
  Ts23dError,
} from '../core/index.ts';
import type { BinWriter, Json } from './bin-writer.ts';
import type { GltfDoc } from './hierarchy.ts';
import { drivenIn, type Morphing, targetOrder, weightsPerKey } from './morph-routes.ts';
import { holds, turned } from './pivot-space.ts';

/** Authoring frame Z up, +X front → glTF Y up, +Z front: maps +X→+Z, +Z→+Y, +Y→+X. */
export const Z_UP_TO_Y_UP = [-0.5, -0.5, -0.5, 0.5];

/** One LOD tree's named nodes: parts (pivots that survived merging) and joints. */
export interface ClipTree {
  readonly parts: ReadonlyMap<string, number>;
  /** The recipe's parts with morph targets, and the meshes those were written into. Without them a
   *  `weights` track drives the mesh on its part's own node. */
  readonly morphs?: readonly Morphing[];
  /** Every exported part's node, generated ones too; without them `parts`. */
  readonly nodes?: ReadonlyMap<string, number>;
  readonly joints: ReadonlyMap<string, number>;
  /** Parts whose parent in the file is turned against the recipe's (`parentTurns`), and by how much. */
  readonly turns: ReadonlyMap<string, number>;
}

function restClip(bin: BinWriter, roots: readonly number[]): Json {
  const input = bin.accessor(new Float32Array([0, 1]), 'SCALAR', undefined, true);
  const output = bin.accessor(new Float32Array([...Z_UP_TO_Y_UP, ...Z_UP_TO_Y_UP]), 'VEC4');
  return {
    name: 'rest',
    samplers: [{ input, output, interpolation: 'STEP' }],
    channels: roots.map((node) => ({ sampler: 0, target: { node, path: 'rotation' } })),
  };
}

const unknown = (clip: string, what: string, fix: string): never => {
  throw new Ts23dError('T3D_PART_UNKNOWN', { cause: `clip '${clip}' keys ${what}`, fix });
};

/** Keys turned into the node's absolute local values; `yaw` takes offsets into its parent's frame. */
function valuesOf(doc: GltfDoc, node: number, t: Track, yaw: number): Float32Array {
  const n = doc.nodes[node] ?? {};
  if (t.path === 'translation') {
    const rest = (n['translation'] as number[] | undefined) ?? [0, 0, 0];
    const offsets = yaw === 0 ? t.values : turned(t.values, yaw);
    return offsets.map((v, i) => v + (rest[i % 3] ?? 0));
  }
  if (t.path !== 'rotation') return t.values;
  const rest = n['rotation'] as number[] | undefined;
  if (!rest) return t.values;
  // rest ⊗ key (Hamilton product): the key turns the node from its rest orientation.
  const out = new Float32Array(t.values.length);
  for (let i = 0; i < t.values.length; i += 4) {
    const [x, y, z, w] = [0, 1, 2, 3].map((k) => t.values[i + k] ?? 0) as [
      number,
      number,
      number,
      number,
    ];
    const [a, b, c, d] = rest as [number, number, number, number];
    out.set(
      [
        d * x + a * w + b * z - c * y,
        d * y - a * z + b * w + c * x,
        d * z + a * y - b * x + c * w,
        d * w - a * x - b * y - c * z,
      ],
      i,
    );
  }
  return out;
}

/** Names of the morph targets on `node`'s mesh, in its order; their places where the mesh, which this
 *  library did not write, leaves the names out. */
function targetsOn(doc: GltfDoc, node: number): readonly string[] {
  const mesh = doc.nodes[node]?.['mesh'];
  const m = typeof mesh === 'number' ? doc.meshes[mesh] : undefined;
  const names = (m?.['extras'] as { targetNames?: readonly string[] } | undefined)?.targetNames;
  return names ?? ((m?.['weights'] as readonly number[] | undefined) ?? []).map((_, i) => `${i}`);
}

/** What a track's absolute keys depend on at `node`: two LOD trees share a sampler only when equal. */
function restKey(doc: GltfDoc, node: number, t: Track, yaw: number): string {
  const n = doc.nodes[node] ?? {};
  if (t.path === 'translation') return JSON.stringify([n['translation'] ?? null, yaw]);
  return t.path === 'rotation' ? JSON.stringify(n['rotation'] ?? null) : '';
}

/**
 * The nodes a `weights` track drives in one LOD, each with the keys for the targets it holds, in the
 * order its mesh holds them. `order`: the targets a key gives weights to. None in a LOD that dropped
 * them all (LOD-gated).
 */
function weightKeys(
  doc: GltfDoc,
  t: Track,
  order: readonly string[],
  driven: readonly Morphing[],
  tree: ClipTree,
): [number, Float32Array][] {
  return [...new Set(driven.flatMap((m) => m.into))].flatMap((part): [number, Float32Array][] => {
    const node = (tree.nodes ?? tree.parts).get(part);
    const held = node === undefined ? [] : targetsOn(doc, node);
    const from = held.map((target) => order.indexOf(target));
    if (node === undefined || !from.some((k) => k >= 0)) return [];
    if (from.length === order.length && from.every((k, i) => k === i)) return [[node, t.values]];
    const keys = Float32Array.from({ length: t.times.length * from.length }, (_, i) => {
      const k = from[i % from.length] ?? -1;
      return k < 0 ? 0 : (t.values[Math.floor(i / from.length) * order.length + k] ?? 0);
    });
    return [[node, keys]];
  });
}

/** The parts with targets in a tree that does not list them: the one called `name`, by its node. */
function morphsAt(doc: GltfDoc, tree: ClipTree, name: string): readonly Morphing[] {
  const node = tree.parts.get(name);
  const targets = node === undefined ? [] : targetsOn(doc, node);
  return targets.length > 0 ? [{ part: name, group: undefined, targets, into: [name] }] : [];
}

/** The targets a `weights` track keys, in the order of its values; [] when no LOD has any. `order`:
 *  those the LODs name; `near`: LOD0 is among them. */
function keyedTargets(
  c: Clip,
  t: Track,
  { order, near }: { readonly order: readonly string[]; readonly near: boolean },
): readonly string[] {
  const name = 'part' in t ? t.part : t.bone;
  const stride = weightsPerKey(t);
  if (t.targets && order.length > 0) {
    // (Without LOD0 it may be one that this LOD dropped.)
    const gone = near ? t.targets.find((n) => !order.includes(n)) : undefined;
    if (gone === undefined) return t.targets;
    return unknown(
      c.name,
      `morph target '${gone}' of '${name}', which has ${order.join(', ')}`,
      'name targets of that part, as in Mesh.morphs (of a group: of its parts)',
    );
  }
  // Their number may fit and the targets not: without LOD0 nobody can tell which weight is whose.
  if (order.length > 0 && !near)
    throw new Ts23dError('T3D_RECIPE_INVALID', {
      cause: `clip '${c.name}' keys ${stride} morph weight${stride === 1 ? '' : 's'} on '${name}' in the order LOD0 names the targets, and the file was asked for without LOD0`,
      fix: "name them on the track, targets: ['blink', 'talk'], or pass the asset's LODs along, they add nothing to the file: toGlb(lod2, { lods: [lod0, lod1, lod2] })",
    });
  if (order.length !== stride && !('part' in t && order.length === 0))
    return unknown(
      c.name,
      `${stride} morph weights on '${name}', whose mesh has ${order.length} targets${order.length ? `: ${order.join(', ')}` : ''}`,
      'give one weight per morph target of that part, in Mesh.morphs order (of a group: every target its parts name, first named first); LOD0 sets the order, and a LOD may drop some',
    );
  return order;
}

function clipJson(
  doc: GltfDoc,
  c: Clip,
  trees: readonly ClipTree[],
  lods: readonly CompiledAsset[] | undefined,
): Json {
  const samplers: Json[] = [];
  const channels: Json[] = [];
  for (const t of c.tracks) {
    const isBone = 'bone' in t;
    const name = isBone ? t.bone : t.part;
    const turns = new Map<number, number>();
    const found = trees.flatMap((tr) => {
      const id = isBone ? tr.joints.get(name) : tr.parts.get(name);
      if (id === undefined) return [];
      if (!isBone) turns.set(id, tr.turns.get(name) ?? 0);
      return [id];
    });
    // The part called like the static root merges, where nothing moves it, and may leave no node of
    // its name (the root is all glass). What the keys hold there stays there without them.
    if (found.length === 0 && !isBone && name === ROOT_PART && holds(t)) continue;
    if (found.length === 0)
      return unknown(
        c.name,
        `${isBone ? 'bone' : 'part'} '${name}', which has no node of its own in the GLB`,
        isBone
          ? 'key a bone of the skeleton'
          : 'make the part a pivot (ctx.group or a motion) so merging keeps its node',
      );
    const drivenBy = (r: ClipTree) => drivenIn(c, name, r.morphs ?? morphsAt(doc, r, name));
    const names = (): string[] =>
      lods ? targetOrder(lods, name) : trees.flatMap((r) => drivenBy(r).flatMap((m) => m.targets));
    const order =
      t.path === 'weights'
        ? keyedTargets(c, t, {
            order: isBone ? [] : [...new Set(names())],
            near: !lods || lods.some((l) => l.lod === 0),
          })
        : null;
    const weights =
      order && new Map(trees.flatMap((r) => weightKeys(doc, t, order, drivenBy(r), r)));
    const nodes = weights ? [...weights.keys()] : found;
    if (nodes.length === 0) continue;
    // One sampler per distinct rest pose: a pivot placed differently per LOD keys from its own.
    const input = doc.bin.accessor(t.times, 'SCALAR', undefined, true);
    const byRest = new Map<string, number>();
    for (const node of nodes) {
      const yaw = turns.get(node) ?? 0;
      const key = weights ? JSON.stringify(targetsOn(doc, node)) : restKey(doc, node, t, yaw);
      let sampler = byRest.get(key);
      if (sampler === undefined) {
        samplers.push({
          input,
          output: doc.bin.accessor(
            weights?.get(node) ?? valuesOf(doc, node, t, yaw),
            t.path === 'rotation' ? 'VEC4' : weights ? 'SCALAR' : 'VEC3',
          ),
          interpolation: 'LINEAR',
        });
        sampler = samplers.length - 1;
        byRest.set(key, sampler);
      }
      channels.push({ sampler, target: { node, path: t.path } });
    }
  }
  return { name: c.name, samplers, channels, extras: { seconds: c.seconds, loop: c.loop } };
}

/** Every animation of the file: rest, run (when parts move), declared clips; [] when none. `lods`: the
 *  asset's, in the file or not, whose targets a key gives weights to; without them the trees' own. */
export function animationsOf(
  doc: GltfDoc,
  roots: readonly number[],
  trees: readonly ClipTree[],
  clips: readonly Clip[],
  lods?: readonly CompiledAsset[],
): Json[] {
  const run = doc.channels.length
    ? [{ name: RUN_CLIP, samplers: doc.samplers, channels: doc.channels }]
    : [];
  // A clip that keys nothing in this file (only morphs this LOD dropped) is left out: glTF
  // needs at least one channel per animation.
  const named = clips
    .map((c) => clipJson(doc, c, trees, lods))
    .filter((a) => (a['channels'] as Json[]).length > 0);
  return run.length || named.length ? [restClip(doc.bin, roots), ...run, ...named] : [];
}

/** Manifest `clips`: name, length, loop and the root's mean ground speed (m/s). */
export function clipSummary(
  clips: readonly Clip[],
  hasRun: boolean,
  runSeconds: number,
): { name: string; seconds: number; loop: boolean; speed: number }[] {
  const r4 = (x: number): number => Math.round(x * 1e4) / 1e4;
  return [
    ...(hasRun ? [{ name: RUN_CLIP, seconds: runSeconds, loop: true, speed: 0 }] : []),
    ...clips.map((c) => {
      const root = c.tracks.find((t) => t.path === 'translation');
      const n = root ? root.times.length : 0;
      const d =
        root && n > 1
          ? dmath.norm(
              [0, 1].map((k) => (root.values[(n - 1) * 3 + k] ?? 0) - (root.values[k] ?? 0)),
            )
          : 0;
      return { name: c.name, seconds: c.seconds, loop: c.loop, speed: r4(d / c.seconds) };
    }),
  ];
}
