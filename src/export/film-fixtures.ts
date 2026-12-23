// Two films of one clip, for tests: `filmed` plays an exported GLB from the file alone (nodes, keys,
// morph targets, skins) and `played` plays the compiled recipe's own part tree. Both give the corners
// and the middle of every triangle in the asset's frame, so whatever the export merged, split,
// renamed or hung elsewhere, the two clouds must be the same at every moment. Not exported publicly.

import {
  type Clip,
  type CompiledAsset,
  dmath,
  type Part,
  type Quat,
  quatRotate,
  rotateZ,
  type Track,
  Ts23dError,
  type Vec3,
} from '../core/index.ts';
import type { Json } from './bin-writer.ts';
import type { readGlbChunks } from './finish-glb.ts';
import { floats } from './tread-fixtures.ts';

type Move = (p: Vec3) => Vec3;
interface Pose {
  translation?: readonly number[];
  rotation?: readonly number[];
  scale?: readonly number[];
  weights?: readonly number[];
}
interface Node extends Pose {
  readonly name: string;
  readonly mesh?: number;
  readonly skin?: number;
  readonly children?: readonly number[];
  readonly extensions?: { readonly MSFT_lod?: { readonly ids: readonly number[] } };
}
interface Primitive {
  readonly attributes: Readonly<Record<string, number>>;
  readonly indices: number;
  readonly targets?: readonly { readonly POSITION: number }[];
}
interface Drawn {
  readonly primitives: readonly Primitive[];
}
interface Skin {
  readonly joints: readonly number[];
  readonly inverseBindMatrices: number;
}
interface Animation {
  readonly name: string;
  readonly samplers: readonly { readonly input: number; readonly output: number }[];
  readonly channels: readonly {
    readonly sampler: number;
    readonly target: { readonly node: number; readonly path: keyof Pose };
  }[];
}

const xyz = (a: ArrayLike<number>, at = 0): Vec3 => [a[at] ?? 0, a[at + 1] ?? 0, a[at + 2] ?? 0];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const times = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];

/** LINEAR keys at `time`; a quaternion still needs `unit`. */
function keyed(at: ArrayLike<number>, values: ArrayLike<number>, time: number): number[] {
  const width = values.length / at.length;
  let i = 0;
  while (i + 2 < at.length && (at[i + 1] ?? 0) <= time) i++;
  const [a, b] = [at[i] ?? 0, at[i + 1] ?? (at[i] ?? 0) + 1];
  const f = Math.min(1, Math.max(0, (time - a) / (b - a)));
  return Array.from({ length: width }, (_, k) => {
    const from = values[i * width + k] ?? 0;
    return from + ((values[(i + 1) * width + k] ?? from) - from) * f;
  });
}
const unit = (q: readonly number[]): Quat => {
  const [x = 0, y = 0, z = 0, w = 0] = q;
  const l = dmath.hypot(x, y, z, w);
  return [x / l, y / l, z / l, w / l];
};

/** Scaled, turned, moved: how a glTF node carries a point of its own frame. */
const carry = (n: Pose, p: Vec3): Vec3 => {
  const s = xyz(n.scale ?? [1, 1, 1]);
  const turned = quatRotate(unit(n.rotation ?? [0, 0, 0, 1]), [
    p[0] * s[0],
    p[1] * s[1],
    p[2] * s[2],
  ]);
  return add(turned, xyz(n.translation ?? [0, 0, 0]));
};
const morphed = (
  at: Float32Array,
  deltas: readonly Float32Array[],
  w: readonly number[],
  v: number,
) => deltas.reduce((p, d, k) => add(p, times(xyz(d, v * 3), w[k] ?? 0)), xyz(at, v * 3));

/** The file's nodes with `clip`'s keys at `time` written over their rest. */
function posedNodes(json: Json, bin: Uint8Array, clip: string, time: number): Node[] {
  const nodes = (json['nodes'] as Node[]).map((n) => ({ ...n }));
  const meshes = (json['meshes'] ?? []) as Drawn[];
  const film = ((json['animations'] ?? []) as Animation[]).find((a) => a.name === clip);
  for (const { sampler, target } of film?.channels ?? []) {
    const s = film?.samplers[sampler];
    const node = nodes[target.node];
    const width = { translation: 3, scale: 3, rotation: 4, weights: 1 }[target.path];
    const at = floats(json, bin, s?.input ?? -1, 1);
    const values = floats(json, bin, s?.output ?? -1, width);
    const targets = meshes[node?.mesh ?? -1]?.primitives[0]?.targets?.length ?? 0;
    if (!node || values.length !== at.length * (target.path === 'weights' ? targets : width))
      throw new Ts23dError('T3D_ASSERT_INPUT', {
        cause: `${clip}: ${target.path} keys do not fit node '${node?.name}'`,
        fix: 'write one value per key, component and morph target (src/export/clips.ts)',
      });
    node[target.path] = keyed(at, values, time);
  }
  return nodes;
}

/** JOINTS_0 or WEIGHTS_0 (both unsigned shorts here). */
function shorts(json: Json, bin: Uint8Array, index: number | undefined): Uint16Array {
  const acc = (json['accessors'] as { bufferView: number }[])[index ?? -1];
  const view = (json['bufferViews'] as { byteOffset: number; byteLength: number }[])[
    acc?.bufferView ?? -1
  ];
  const from = view?.byteOffset ?? 0;
  return new Uint16Array(bin.slice(from, from + (view?.byteLength ?? 0)).buffer);
}

/** Vertex numbers of a primitive: 16 bits each, or 32 where there are more than fit. */
function corners(json: Json, bin: Uint8Array, index: number): ArrayLike<number> {
  const acc = (json['accessors'] as { bufferView: number; componentType: number }[])[index];
  const view = (json['bufferViews'] as { byteOffset: number; byteLength: number }[])[
    acc?.bufferView ?? -1
  ];
  const from = view?.byteOffset ?? 0;
  const { buffer } = bin.slice(from, from + (view?.byteLength ?? 0));
  return acc?.componentType === 5125 ? new Uint32Array(buffer) : new Uint16Array(buffer);
}

/** The corners and the middle of every triangle: a face is missed though its corners stay. */
const faces = (at: readonly Vec3[], indices: ArrayLike<number>): Vec3[] => {
  const out: Vec3[] = [];
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k): Vec3 => at[indices[t + k] ?? -1] ?? [NaN, NaN, NaN]);
    if (a && b && c) out.push(a, b, c, times(add(add(a, b), c), 1 / 3));
  }
  return out;
};

/** One moment of a file's animation: which one, when, and in which LOD (0 = the scene's). */
export interface Moment {
  readonly clip: string;
  readonly time: number;
  readonly lod?: number;
}
type Chunks = ReturnType<typeof readGlbChunks>;

/** The LOD's posed nodes and what carries a point of each into the asset's frame (Z up). */
function posedTree({ json, bin }: Chunks, { clip, time, lod = 0 }: Moment) {
  const nodes = posedNodes(json, bin, clip, time);
  const lods = nodes[0]?.extensions?.MSFT_lod?.ids ?? [];
  const worlds = new Map<number, Move>();
  const walk = (id: number, above: Move): void => {
    const node = nodes[id];
    if (!node) return;
    const world: Move = (p) => above(carry(node, p));
    worlds.set(id, world);
    for (const k of node.children ?? []) walk(k, world);
  };
  // The LOD's root is left out: its turn is only glTF's Y-up.
  for (const k of nodes[[0, ...lods][lod] ?? -1]?.children ?? []) walk(k, (p) => p);
  return { nodes, worlds };
}

/** Where the node called `name` stands. */
export function standing(file: Chunks, name: string, at: Moment): Vec3 {
  const { nodes, worlds } = posedTree(file, at);
  const world = worlds.get(nodes.findIndex((n) => n.name === name));
  if (!world)
    throw new Ts23dError('T3D_ASSERT_INPUT', {
      cause: `the file has no node '${name}'`,
      fix: 'ask for a node that the export keeps: a pivot, or any part with keepParts',
    });
  return world([0, 0, 0]);
}

/** Every triangle one LOD of the file draws. */
export function filmed(file: Chunks, at: Moment): Vec3[] {
  const { json, bin } = file;
  const { nodes, worlds } = posedTree(file, at);
  return [...worlds].flatMap(([id, world]) => {
    const node = nodes[id];
    const drawn = ((json['meshes'] ?? []) as Drawn[])[node?.mesh ?? -1];
    const skin = ((json['skins'] ?? []) as Skin[])[node?.skin ?? -1];
    const bind = skin ? floats(json, bin, skin.inverseBindMatrices, 16) : [];
    return (drawn?.primitives ?? []).flatMap(({ attributes, targets, indices }) => {
      const rest = floats(json, bin, attributes['POSITION'] ?? -1, 3);
      const deltas = (targets ?? []).map((t) => floats(json, bin, t.POSITION, 3));
      const joints = skin ? shorts(json, bin, attributes['JOINTS_0']) : [];
      const shares = skin ? shorts(json, bin, attributes['WEIGHTS_0']) : [];
      const points = Array.from({ length: rest.length / 3 }, (_, v): Vec3 => {
        const p = morphed(rest, deltas, node?.weights ?? [], v);
        // The node of a skinned mesh does not carry it: only its joints do.
        if (!skin) return world(p);
        return [0, 1, 2, 3].reduce(
          (sum: Vec3, k) => {
            const j = joints[v * 4 + k] ?? 0;
            const joint = worlds.get(skin.joints[j] ?? -1);
            // Bind matrices of an unturned rest pose are translations (skin.ts).
            const q = add(p, xyz(bind, j * 16 + 12));
            return joint ? add(sum, times(joint(q), (shares[v * 4 + k] ?? 0) / 65535)) : sum;
          },
          [0, 0, 0],
        );
      });
      return faces(points, corners(json, bin, indices));
    });
  });
}

/** Every triangle of the recipe's own parts at `time` of `clip`: keys on parts, bones at rest. `lods`:
 *  all of the asset's, whose targets the clip gives weights to in the order they are first named. */
export function played(
  asset: CompiledAsset,
  clip: Clip,
  time: number,
  lods: readonly CompiledAsset[] = [asset],
): Vec3[] {
  const parts = new Map(asset.parts.map((p) => [p.name, p]));
  const at = (part: string, path: Track['path']): number[] | undefined => {
    const t = clip.tracks.find((x) => 'part' in x && x.part === part && x.path === path);
    return t ? keyed(t.times, t.values, time) : undefined;
  };
  const world = (part: Part | undefined, p: Vec3): Vec3 => {
    if (!part) return p;
    const rotation = at(part.name, 'rotation');
    const scale = at(part.name, 'scale');
    const own = carry({ ...(rotation ? { rotation } : {}), ...(scale ? { scale } : {}) }, p);
    const moved = add(rotateZ(own, part.yaw), xyz(at(part.name, 'translation') ?? [0, 0, 0]));
    return world(part.parent ? parts.get(part.parent) : undefined, add(moved, part.at));
  };
  /** The group a part moves with: the first one above it, unless something of its own moves first. */
  const groupIn = ({ parts }: CompiledAsset, part: Part): string | undefined => {
    const up = (p: Part): Part | undefined => parts.find((q) => q.name === p.parent);
    let above = part.motion || !part.mesh ? undefined : up(part);
    while (above?.mesh && !above.motion) above = up(above);
    return above?.mesh === null ? above.name : undefined;
  };
  /** Its own keys, else its group's: one for every target that part, or that group, ever names. */
  const weightsOf = (part: Part): number[] => {
    const own = at(part.name, 'weights');
    const group = groupIn(asset, part);
    const keys = own ?? (group === undefined ? undefined : at(group, 'weights'));
    if (!keys) return [];
    const named = lods.flatMap((l) =>
      l.parts
        .filter((p) => (own ? p.name === part.name : groupIn(l, p) === group))
        .flatMap((p) => (p.mesh?.morphs ?? []).map((m) => m.name)),
    );
    const order = [...new Set(named)];
    return (part.mesh?.morphs ?? []).map((m) => keys[order.indexOf(m.name)] ?? 0);
  };
  return asset.parts.flatMap((part) => {
    const mesh = part.mesh;
    if (!mesh) return [];
    const deltas = (mesh.morphs ?? []).map((m) => m.positions);
    const weights = weightsOf(part);
    const points = Array.from({ length: mesh.positions.length / 3 }, (_, v) =>
      world(part, morphed(mesh.positions, deltas, weights, v)),
    );
    return faces(points, mesh.indices);
  });
}

/** Points within 10 µm of each other once: corners repeat for every face they are on. */
const distinct = (cloud: readonly Vec3[]): Vec3[] => [
  ...new Map(cloud.map((p) => [p.map((v) => Math.round(v * 1e5)).join(), p])).values(),
];

/** Largest distance (m) from a point of either cloud to the nearest one of the other. */
export function apart(a: readonly Vec3[], b: readonly Vec3[]): number {
  if (a.length === 0 || b.length === 0) return Infinity;
  const [here, there] = [distinct(a), distinct(b)];
  let worst = 0;
  for (const [from, to] of [
    [here, there],
    [there, here],
  ] as const)
    for (const p of from) {
      let least = Infinity;
      for (const q of to) {
        const [x, y, z] = [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
        least = Math.min(least, x * x + y * y + z * z);
      }
      worst = Math.max(worst, least);
    }
  return Math.sqrt(worst);
}
