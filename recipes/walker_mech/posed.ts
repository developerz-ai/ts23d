// The machine frozen at one moment of a clip, from the exported tracks and nothing else: what an engine
// would show between two keys. The tests measure feet, pins, clearances and balance on it.

import {
  add,
  type CompiledAsset,
  dmath,
  type Mesh,
  type Quat,
  quatRotate,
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

/** Every node's place at `time` seconds into clip `name`, by node name. */
export function posed(asset: CompiledAsset, name: string, time: number): Map<string, World> {
  const clip = (asset.clips ?? []).find((c) => c.name === name);
  if (!clip) throw new Error(`no clip '${name}'`);
  const local = new Map<string, { at?: Vec3; turn?: Quat }>();
  for (const t of clip.tracks) {
    if (!('part' in t)) continue;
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
    const had = local.get(t.part) ?? {};
    if (t.path === 'rotation') {
      const l = dmath.hypot(x, y, z, w);
      local.set(t.part, { ...had, turn: [x / l, y / l, z / l, w / l] });
    } else local.set(t.part, { ...had, at: [x, y, z] });
  }
  const world = new Map<string, World>();
  const parts = new Map(asset.parts.map((p) => [p.name, p]));
  const place = (part: string): World => {
    const hit = world.get(part);
    if (hit) return hit;
    const p = parts.get(part);
    const above: World = p?.parent ? place(p.parent) : { at: [0, 0, 0], turn: [0, 0, 0, 1] };
    const own = local.get(part);
    const out: World = {
      at: add(above.at, quatRotate(above.turn, own?.at ?? p?.at ?? [0, 0, 0])),
      turn: times(above.turn, own?.turn ?? [0, 0, 0, 1]),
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
