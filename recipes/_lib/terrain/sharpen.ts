// Edges for a rock meshed from a distance field. Surface nets put every vertex at the middle of its
// cell, so a crease between two flat breaks is planed off over a whole cell and shades as a soft bend:
// clay. Here each vertex looks at the skin around it and moves to where the planes it finds there meet
// (what dual contouring does): on a face it stays, by an edge it goes onto the edge. No triangle is
// added; hard-edged normals (`weightedNormals`) then break exactly on the creases.

import { dmath, type Field, type Mesh, type Vec3 } from '@developerz.ai/ts23d';

/** Planes looked at round a vertex. */
const LOOKS = 6;
/** Pull towards the vertex's own place: keeps it put where all the planes are nearly one. */
const HOLD = 0.06;
/** Furthest a vertex may go, in cells: at twice this the skin of a craggy rock folded over itself. */
const REACH = 0.35;

/** `m`, meshed from `field` in cells of `cell` metres, with its vertices moved onto the creases. */
export function sharpened(m: Mesh, field: Field, cell: number): Mesh {
  const positions = new Float32Array(m.positions);
  const e = 0.12 * cell;
  // The field's plane at the skin under q: a point on it and its unit normal.
  const plane = (start: Vec3): readonly [Vec3, Vec3] => {
    let q = start;
    let n: Vec3 = [0, 0, 1];
    for (let k = 0; k < 2; k++) {
      const d = field(q);
      const g: Vec3 = [
        (field([q[0] + e, q[1], q[2]]) - d) / e,
        (field([q[0], q[1] + e, q[2]]) - d) / e,
        (field([q[0], q[1], q[2] + e]) - d) / e,
      ];
      const l = dmath.norm(g) || 1;
      n = [g[0] / l, g[1] / l, g[2] / l];
      // Never further than a cell: a step in the field would throw it.
      const s = Math.max(-cell, Math.min(cell, d / l));
      q = [q[0] - n[0] * s, q[1] - n[1] * s, q[2] - n[2] * s];
    }
    return [q, n];
  };
  for (let v = 0; v < positions.length; v += 3) {
    const p: Vec3 = [m.positions[v] ?? 0, m.positions[v + 1] ?? 0, m.positions[v + 2] ?? 0];
    const n: Vec3 = [m.normals[v] ?? 0, m.normals[v + 1] ?? 0, m.normals[v + 2] ?? 1];
    const ref: Vec3 = Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    const a = cross(n, ref);
    const la = dmath.norm(a) || 1;
    const x: Vec3 = [a[0] / la, a[1] / la, a[2] / la];
    const y = cross(n, x);
    // Least squares over the planes, about p: (Σ n nᵀ + hold) · move = Σ n (n · (q − p)).
    const A = [HOLD * LOOKS, 0, 0, HOLD * LOOKS, 0, HOLD * LOOKS];
    const b = [0, 0, 0];
    for (let k = 0; k < LOOKS; k++) {
      const [c, s] = [
        0.7 * cell * dmath.cos((k * 2 * Math.PI) / LOOKS),
        0.7 * cell * dmath.sin((k * 2 * Math.PI) / LOOKS),
      ];
      const [q, u] = plane([
        p[0] + x[0] * c + y[0] * s,
        p[1] + x[1] * c + y[1] * s,
        p[2] + x[2] * c + y[2] * s,
      ]);
      const h = u[0] * (q[0] - p[0]) + u[1] * (q[1] - p[1]) + u[2] * (q[2] - p[2]);
      const add = [u[0] * u[0], u[0] * u[1], u[0] * u[2], u[1] * u[1], u[1] * u[2], u[2] * u[2]];
      add.forEach((w, i) => {
        A[i] = (A[i] ?? 0) + w;
      });
      for (let i = 0; i < 3; i++) b[i] = (b[i] ?? 0) + (u[i] ?? 0) * h;
    }
    const move = solve(A, b);
    const far = dmath.norm(move);
    const k = far > REACH * cell ? (REACH * cell) / far : 1;
    for (let i = 0; i < 3; i++) positions[v + i] = (p[i] ?? 0) + (move[i] ?? 0) * k;
  }
  return { ...m, positions };
}

const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** Symmetric 3 × 3 system (xx, xy, xz, yy, yz, zz) by cofactors; `HOLD` keeps it regular. */
function solve(A: readonly number[], b: readonly number[]): Vec3 {
  const [xx = 1, xy = 0, xz = 0, yy = 1, yz = 0, zz = 1] = A;
  const [b0 = 0, b1 = 0, b2 = 0] = b;
  const c = [yy * zz - yz * yz, xz * yz - xy * zz, xy * yz - xz * yy] as const;
  const det = xx * c[0] + xy * c[1] + xz * c[2];
  const d = xx * zz - xz * xz;
  const f = xy * xz - xx * yz;
  const g = xx * yy - xy * xy;
  return [
    (c[0] * b0 + c[1] * b1 + c[2] * b2) / det,
    (c[1] * b0 + d * b1 + f * b2) / det,
    (c[2] * b0 + f * b1 + g * b2) / det,
  ];
}
