// Whether the parts of one trunk meet: the checks that would have caught the slit between the roots and
// the bole of every tree, each a tube of its own whose end ring tilted its own way, and the ledge where a
// far bole ended under a leader half its width.

import { dmath, type Mesh, type Vec3 } from '@developerz.ai/ts23d';

const points = (m: Mesh): Vec3[] =>
  Array.from(
    { length: m.positions.length / 3 },
    (_, i): Vec3 => [
      m.positions[i * 3] ?? 0,
      m.positions[i * 3 + 1] ?? 0,
      m.positions[i * 3 + 2] ?? 0,
    ],
  );

/** Edges with a face on one side only, as pairs of corners: a tube's open ends, a patch's outline. */
export function openEdges(m: Mesh): [number, number][] {
  const p = points(m);
  // Corners at one point are one corner, whatever their normals and bark.
  const key = (v: number): string => (p[v] ?? []).map((c) => Math.round(c * 1e5)).join();
  const seen = new Map<string, [number, number] | null>();
  for (let t = 0; t < m.indices.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const [a, b] = [m.indices[t + k] ?? 0, m.indices[t + ((k + 1) % 3)] ?? 0];
      const id = [key(a), key(b)].sort().join('|');
      seen.set(id, seen.has(id) ? null : [a, b]);
    }
  return [...seen.values()].filter((e) => e !== null);
}

/**
 * Widest gap (metres) between the open edges at the foot of `upper`, its lowest 12 cm, and the nearest open
 * edges of `lower`. Only edges of faces count: corners nobody draws would close a slit on paper. Infinity
 * where either has no open edge there: nothing meets nothing.
 */
export function openJoint(lower: Mesh, upper: Mesh): number {
  const rim = (m: Mesh): (readonly [Vec3, Vec3])[] => {
    const p = points(m);
    return openEdges(m).map(([a, b]) => [p[a] ?? [0, 0, 0], p[b] ?? [0, 0, 0]]);
  };
  const [below, above] = [rim(lower), rim(upper)];
  const foot = Math.min(...above.flatMap((e) => e.map((p) => p[2])));
  const apart = (p: Vec3, q: Vec3): number => dmath.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  const low = above.filter((e) => e.every((p) => p[2] < foot + 0.12));
  if (low.length === 0) return Infinity;
  return Math.max(
    ...low.map(([a, b]) =>
      Math.min(
        ...below.map(([c, d]) =>
          Math.min(Math.max(apart(a, c), apart(b, d)), Math.max(apart(a, d), apart(b, c))),
        ),
      ),
    ),
  );
}

/** The first tube of `branches`, which is the leader, moved by `at` into the frame of the bole. */
export function leaderOf(branches: Mesh, at: Vec3): Mesh {
  const mine = new Set(branches.indices.slice(0, 3));
  const indices: number[] = [];
  // Rings are laid in order, so each face of the tube holds a corner of one before it.
  for (let t = 0; t < branches.indices.length; t += 3) {
    const face = branches.indices.slice(t, t + 3);
    if (!face.some((v) => mine.has(v))) break;
    for (const v of face) mine.add(v);
    indices.push(...face);
  }
  const positions = branches.positions.map((v, i) => v + (at[i % 3] ?? 0));
  return { ...branches, positions, indices: Uint32Array.from(indices) };
}

/** From where to where (metres, to the left) a mesh reaches seen from the compass bearing `yaw`, in the
 * slice from `z0` to `z1`; upside down where it has nothing there. */
export function spanAt(m: Mesh, yaw: number, z0: number, z1: number): [number, number] {
  const [x, y] = [-dmath.sin(yaw), dmath.cos(yaw)];
  const p = points(m);
  let [lo, hi] = [Infinity, -Infinity];
  const see = (q: Vec3): void => {
    if (q[2] < z0 - 1e-9 || q[2] > z1 + 1e-9) return;
    const s = q[0] * x + q[1] * y;
    [lo, hi] = [Math.min(lo, s), Math.max(hi, s)];
  };
  for (let t = 0; t < m.indices.length; t += 3) {
    const c = [0, 1, 2].map((k) => p[m.indices[t + k] ?? 0] ?? ([0, 0, 0] as const));
    c.forEach((a, k) => {
      const b = c[(k + 1) % 3] ?? a;
      see(a);
      for (const z of [z0, z1]) {
        const f = (z - a[2]) / (b[2] - a[2] || 1);
        if (f > 0 && f < 1) see([a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1]), z]);
      }
    });
  }
  return [lo, hi];
}

/**
 * Share (0..1) of the end of a bole that its leader stands over, seen from the worst of eight bearings:
 * under 1 the bole ends in a ledge. (By its width alone, a leader beside the bole was as good as one on
 * it.) `leader` is the leader alone, in the bole's frame.
 */
export function overLedge(bole: Mesh, leader: Mesh): number {
  const top = Math.max(...points(bole).map((p) => p[2]));
  return Math.min(
    ...Array.from({ length: 8 }, (_, k) => {
      const yaw = (k / 8) * Math.PI;
      const [left, right] = spanAt(bole, yaw, top - 0.02, top + 0.01);
      const [from, to] = spanAt(leader, yaw, top + 0.05, top + 0.06);
      return Math.max(0, Math.min(right, to) - Math.max(left, from)) / (right - left);
    }),
  );
}
