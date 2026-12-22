// The machine frozen at one moment of a clip, read back from the exported GLB: what an engine would
// show between two keys. The tests measure feet, pins, clearances and balance on it. Compiled tracks
// would not do: they are offsets from rest, and only the file says where a node really goes.

import {
  add,
  type CompiledAsset,
  dmath,
  type Mesh,
  type Quat,
  quatRotate,
  readGlbChunks,
  toGlb,
  type Vec3,
} from '@developerz.ai/ts23d';

interface World {
  readonly at: Vec3;
  readonly turn: Quat;
}

const times = (a: Quat, b: Quat): Quat => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];

interface Channel {
  readonly node: string;
  readonly path: string;
  readonly interpolation: string;
  readonly times: Float32Array;
  readonly values: Float32Array;
}
interface Exported {
  /** Rest place of every node against the node that has it as a child; null under the scene's root,
   *  which only turns the file Y up. */
  readonly nodes: ReadonlyMap<string, World & { readonly parent: string | null }>;
  readonly clips: ReadonlyMap<string, readonly Channel[]>;
}

/** What of a glTF file is read here. */
interface Gltf {
  readonly scenes: readonly { readonly nodes: readonly number[] }[];
  readonly nodes: readonly {
    readonly name?: string;
    readonly children?: readonly number[];
    readonly translation?: readonly number[];
    readonly rotation?: readonly number[];
  }[];
  readonly animations: readonly {
    readonly name: string;
    readonly channels: readonly {
      readonly sampler: number;
      readonly target: { readonly node: number; readonly path: string };
    }[];
    readonly samplers: readonly {
      readonly input: number;
      readonly output: number;
      readonly interpolation?: string;
    }[];
  }[];
  readonly accessors: readonly { bufferView: number; byteOffset?: number; count: number }[];
  readonly bufferViews: readonly { byteOffset?: number }[];
}

const files = new WeakMap<CompiledAsset, Exported>();

/** The asset's own GLB, written once and read back. */
function exported(asset: CompiledAsset): Exported {
  const hit = files.get(asset);
  if (hit) return hit;
  const { json, bin } = readGlbChunks(toGlb(asset, { animations: true }));
  const doc = json as unknown as Gltf;
  const floats = (accessor: number, stride: number): Float32Array => {
    const a = doc.accessors[accessor];
    const from = (doc.bufferViews[a?.bufferView ?? 0]?.byteOffset ?? 0) + (a?.byteOffset ?? 0);
    const start = bin.byteOffset + from;
    return new Float32Array(bin.buffer.slice(start, start + 4 * stride * (a?.count ?? 0)));
  };
  const roots = new Set(doc.scenes[0]?.nodes);
  const parents = new Map(
    doc.nodes.flatMap(({ name = '', children = [] }, i) =>
      children.map((child) => [child, roots.has(i) ? null : name] as const),
    ),
  );
  const nodes = new Map(
    doc.nodes.map(({ name = '', translation: t = [], rotation: r = [0, 0, 0, 1] }, i) => [
      name,
      {
        parent: parents.get(i) ?? null,
        at: [t[0] ?? 0, t[1] ?? 0, t[2] ?? 0] as Vec3,
        turn: [r[0] ?? 0, r[1] ?? 0, r[2] ?? 0, r[3] ?? 1] as Quat,
      },
    ]),
  );
  const clips = new Map(
    doc.animations.map((clip) => [
      clip.name,
      clip.channels.map(({ sampler, target }): Channel => {
        const keys = clip.samplers[sampler];
        return {
          node: doc.nodes[target.node]?.name ?? '',
          path: target.path,
          interpolation: keys?.interpolation ?? 'LINEAR',
          times: floats(keys?.input ?? 0, 1),
          values: floats(keys?.output ?? 0, target.path === 'rotation' ? 4 : 3),
        };
      }),
    ]),
  );
  const out = { nodes, clips };
  files.set(asset, out);
  return out;
}

/** Every node's place at `time` seconds into clip `name`, by node name. */
export function posed(asset: CompiledAsset, name: string, time: number): Map<string, World> {
  const { nodes, clips } = exported(asset);
  const clip = clips.get(name);
  if (!clip) throw new Error(`no clip '${name}' in the GLB`);
  const local = new Map<string, { at?: Vec3; turn?: Quat }>();
  for (const t of clip) {
    if (t.interpolation !== 'LINEAR')
      throw new Error(`clip '${name}' keys ${t.node} as ${t.interpolation}: it would jump`);
    const next = t.times.findIndex((k) => k > time);
    const j = next === -1 ? t.times.length - 1 : next;
    const i = next === -1 ? j : Math.max(0, j - 1);
    const [t0, t1] = [t.times[i] ?? 0, t.times[j] ?? 0];
    const f = t1 > t0 ? (time - t0) / (t1 - t0) : 0;
    const size = t.path === 'rotation' ? 4 : 3;
    // Keys are a few degrees apart: a straight blend is what a slerp gives.
    const v = Array.from({ length: size }, (_, k) => {
      const [a, b] = [t.values[i * size + k] ?? 0, t.values[j * size + k] ?? 0];
      return a + (b - a) * f;
    });
    const [x = 0, y = 0, z = 0, w = 0] = v;
    const had = local.get(t.node) ?? {};
    if (t.path === 'rotation') {
      const l = dmath.hypot(x, y, z, w);
      local.set(t.node, { ...had, turn: [x / l, y / l, z / l, w / l] });
    } else local.set(t.node, { ...had, at: [x, y, z] });
  }
  const world = new Map<string, World>();
  const parts = new Map(asset.parts.map((p) => [p.name, p]));
  const place = (part: string): World => {
    const hit = world.get(part);
    if (hit) return hit;
    const p = parts.get(part);
    const own = local.get(part);
    // A part that does not move by itself is merged into the node above it: no node, no turn.
    const rest = nodes.get(part);
    const parent = rest ? rest.parent : p?.parent;
    const above: World = parent ? place(parent) : { at: [0, 0, 0], turn: [0, 0, 0, 1] };
    const out: World = {
      at: add(above.at, quatRotate(above.turn, own?.at ?? rest?.at ?? p?.at ?? [0, 0, 0])),
      turn: times(above.turn, own?.turn ?? rest?.turn ?? [0, 0, 0, 1]),
    };
    world.set(part, out);
    return out;
  };
  for (const p of asset.parts) place(p.name);
  return world;
}

/** A part's mesh where the pose puts it. */
export function moved(mesh: Mesh, w: World): Mesh {
  const turned = (a: Float32Array, by: Vec3): Float32Array => {
    const out = new Float32Array(a.length);
    for (let i = 0; i < a.length; i += 3)
      out.set(add(by, quatRotate(w.turn, [a[i] ?? 0, a[i + 1] ?? 0, a[i + 2] ?? 0])), i);
    return out;
  };
  return {
    ...mesh,
    positions: turned(mesh.positions, w.at),
    normals: turned(mesh.normals, [0, 0, 0]),
  };
}

/** A part's own mesh; a name that has none is a mistake in the test, never a pass. */
export const meshOf = (asset: CompiledAsset, name: string): Mesh => {
  const m = asset.parts.find((p) => p.name === name)?.mesh;
  if (!m || m.indices.length === 0) throw new Error(`no mesh '${name}'`);
  return m;
};
export const corners = (m: Mesh): Vec3[] =>
  Array.from({ length: m.positions.length / 3 }, (_, i) => [
    m.positions[i * 3] ?? 0,
    m.positions[i * 3 + 1] ?? 0,
    m.positions[i * 3 + 2] ?? 0,
  ]);
