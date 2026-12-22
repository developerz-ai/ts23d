// What stands in the ground, ended at it. A slab, a stone or a crystal is a solid that goes some way
// down: its corners under z = 0 come up to it, which lays the faces they are on a little flatter. Shaded
// as before, those faces were lit as if they still went down; and what was wholly under the ground lay on
// it as a dark skirt. (Cutting the faces at z = 0 instead takes a fifth more triangles at LOD2.)

import { add, cross, dmath, type Mesh, MeshBuilder, sub, type Vec3 } from '@developerz.ai/ts23d';

type Three = readonly [Vec3, Vec3, Vec3];

/** A face's own normal; undefined where it has no area. */
function facing([a, b, c]: Three): Vec3 | undefined {
  const n = cross(sub(b, a), sub(c, a));
  const l = dmath.norm(n);
  return l > 1e-9 ? [n[0] / l, n[1] / l, n[2] / l] : undefined;
}

/** `m` with nothing below z = 0, and every face lit as it lies now. */
export function grounded(m: Mesh): Mesh {
  const b = new MeshBuilder();
  const at = (a: Float32Array, v: number): Vec3 => [
    a[v * 3] ?? 0,
    a[v * 3 + 1] ?? 0,
    a[v * 3 + 2] ?? 0,
  ];
  const vertex = (v: number, p: Vec3, n: Vec3): number =>
    b.vertex({ p, n, uv: [m.uvs[v * 2] ?? 0, m.uvs[v * 2 + 1] ?? 0], color: at(m.colors, v) });
  const kept = new Map<number, number>();
  for (let t = 0; t < m.indices.length; t += 3) {
    const ids = [m.indices[t] ?? 0, m.indices[t + 1] ?? 0, m.indices[t + 2] ?? 0] as const;
    const was: Three = [at(m.positions, ids[0]), at(m.positions, ids[1]), at(m.positions, ids[2])];
    if (was.every((p) => p[2] <= 0)) continue;
    if (was.every((p) => p[2] >= 0)) {
      const [i, j, k] = ids.map((v, c) => {
        const id = kept.get(v) ?? vertex(v, was[c] ?? was[0], at(m.normals, v));
        kept.set(v, id);
        return id;
      });
      b.tri(i ?? 0, j ?? 0, k ?? 0);
      continue;
    }
    const up = (p: Vec3): Vec3 => [p[0], p[1], Math.max(0, p[2])];
    const now: Three = [up(was[0]), up(was[1]), up(was[2])];
    const [before, after] = [facing(was), facing(now)];
    if (!before || !after) continue;
    // A normal leans off its face over a worn arris: it turns with the face.
    const turned = (v: number): Vec3 => {
      const n = add(at(m.normals, v), sub(after, before));
      const l = dmath.norm(n) || 1;
      return [n[0] / l, n[1] / l, n[2] / l];
    };
    b.tri(
      vertex(ids[0], now[0], turned(ids[0])),
      vertex(ids[1], now[1], turned(ids[1])),
      vertex(ids[2], now[2], turned(ids[2])),
    );
  }
  return { ...m, ...b.build() };
}
