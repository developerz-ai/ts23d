// Ears as shells, not sculpt: a cupped blade a few millimetres thick at its rim is thinner than any
// head cell, and carved out of the sculpt it came out as a lumpy horn with a sawn edge. Each ear is
// a closed two-sided surface: a furred back, a concave inside, and a rim they share, rooted under
// the crown and rising along EAR_UP to the ear bone's tip. Outline, cup and thickness come from the
// ear shape (`erect`: a wolf's or a fox's pointed ear; `round`: a bear's or a cat's).

import { dmath, type Mesh, MeshBuilder, merge, place, type Vec3 } from '../core/index.ts';
import type { StripId } from '../material/index.ts';
import { stripRect } from '../material/index.ts';
import { v3 } from './creature-curve.ts';
import type { HeadLayout } from './creature-head.ts';
import { earFrame } from './creature-head-parts.ts';
import { type CreatureSpec, faceOf } from './creature-spec.ts';

/** Half-width ÷ ear height at height share `t` (0 root … 1 tip), how far round the cup wraps
 *  (half-angle, degrees) at the root and the tip, and the wall ÷ ear height at rim and middle. */
interface EarShapeOf {
  readonly outline: readonly (readonly [number, number])[];
  readonly wrap: readonly [number, number];
  readonly wall: readonly [number, number];
}

/** Read off front portraits (wolf, fox: 0.72 as wide as the ear stands tall; brown bear: 0.9). */
const SHAPES: Readonly<Record<'erect' | 'round', EarShapeOf>> = {
  erect: {
    outline: [
      [0, 0.16],
      [0.16, 0.235],
      [0.36, 0.285],
      [0.58, 0.24],
      [0.78, 0.15],
      [0.92, 0.07],
      [1, 0.025],
    ],
    wrap: [110, 48],
    wall: [0.022, 0.075],
  },
  round: {
    outline: [
      [0, 0.36],
      [0.22, 0.45],
      [0.48, 0.475],
      [0.7, 0.41],
      [0.86, 0.29],
      [0.96, 0.155],
      [1, 0.05],
    ],
    wrap: [78, 42],
    wall: [0.06, 0.16],
  },
};

/** Rows root → tip and columns front edge → back edge, per LOD. */
const GRID = [
  [14, 12],
  [8, 6],
  [5, 4],
] as const;

/** The outline's half-width at `t`: Catmull-Rom through its points, so the edge has no corners. */
function outlineAt(pts: readonly (readonly [number, number])[], t: number): number {
  const n = pts.length;
  const at = (i: number): readonly [number, number] =>
    pts[Math.max(0, Math.min(n - 1, i))] ?? [0, 0];
  let i = 0;
  while (i < n - 2 && t > at(i + 1)[0]) i++;
  const [[ta, a], [t0, p], [t1, q], [tb, b]] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
  const h = t1 - t0;
  const k = (t - t0) / h;
  const [k2, k3] = [k * k, k * k * k];
  const [m0, m1] = [((q - a) / (t1 - ta)) * h, ((b - p) / (tb - t0)) * h];
  return (
    (2 * k3 - 3 * k2 + 1) * p + (k3 - 2 * k2 + k) * m0 + (3 * k2 - 2 * k3) * q + (k3 - k2) * m1
  );
}

export interface EarColours {
  /** Colour of the furred back at a head-local point and height share `t` (0 root … 1 tip), and of
   *  the inside; `deep` 0 rim … 1 pit. */
  readonly back: (p: Vec3, t: number) => Vec3;
  readonly inside: (p: Vec3, deep: number) => Vec3;
}

/** Both ears, head-local, or null for a head without them. */
export function earMesh(
  l: HeadLayout,
  s: CreatureSpec,
  lod: 0 | 1 | 2,
  c: EarColours,
  strip: StripId = 'plain',
): Mesh | null {
  const shape = faceOf(s).ears;
  const root = l.ear;
  if (!root || shape === 'none') return null;
  const { outline, wrap, wall } = SHAPES[shape];
  const eh = l.earHeight;
  const wide = s.face?.earWidth ?? 1;
  const { up, face, side } = earFrame();
  const [rows, cols] = GRID[lod];
  const rect = stripRect(strip);
  const b = new MeshBuilder();
  /** A point of the ear at height t and across a (−1 back edge … 1 front edge), `out` metres
   *  behind the middle surface. */
  const at = (t: number, a: number, out: number): Vec3 => {
    const half = Math.max(0.01, outlineAt(outline, t)) * wide * eh;
    const phi = ((wrap[0] + (wrap[1] - wrap[0]) * dmath.pow(t, 0.7)) * Math.PI) / 180;
    // An arc of half-width `half`: past 90° the edges turn back in over the cup.
    const r = half / (phi > Math.PI / 2 ? 1 : dmath.sin(phi));
    const th = a * phi;
    // (A narrow blade bends tighter than its wall is thick: past the arc's centre the inside would
    // come out mirrored.)
    const lie = Math.max(r + out, 0.1 * r);
    // The arc's deepest line stays on the ear's axis at the root and leans onto its rim above.
    const back = -r * dmath.cos(th) * (lie / r) + r * (0.25 + 0.75 * t) * dmath.cos(phi * t);
    return v3.add(
      v3.add(root, v3.mul(up, t * eh)),
      v3.add(v3.mul(side, lie * dmath.sin(th)), v3.mul(face, back)),
    );
  };
  const thick = (t: number, a: number): number =>
    eh * (wall[0] + (wall[1] - wall[0]) * (1 - a * a) * (1 - 0.75 * t));
  /** One skin's vertices, root → tip; `foot`: its root row alone, facing down. */
  const layer = (outside: boolean, foot = false): number[][] => {
    const grid: number[][] = [];
    for (let i = 0; i <= (foot ? 0 : rows); i++) {
      const t = i / rows;
      const line: number[] = [];
      for (let j = 0; j <= cols; j++) {
        const a = -1 + (2 * j) / cols;
        const off = (outside ? 0.5 : -0.5) * thick(t, a);
        const p = at(t, a, off);
        const e = 1e-3;
        const du = v3.sub(at(Math.min(1, t + e), a, off), at(Math.max(0, t - e), a, off));
        const dv = v3.sub(at(t, a + e, off), at(t, a - e, off));
        // Out of the back: the cup opens along +face.
        const n = foot ? v3.mul(up, outside ? -1 : 1) : v3.norm(v3.cross(dv, du));
        const deep = (1 - a * a) * (1 - t);
        line.push(
          b.vertex({
            p,
            n: outside ? n : v3.mul(n, -1),
            uv: [
              rect.u0 + (rect.u1 - rect.u0) * (0.05 + 0.9 * (j / cols)),
              rect.v0 + (rect.v1 - rect.v0) * (0.05 + 0.9 * t),
            ],
            color: outside ? c.back(p, t) : c.inside(p, deep),
          }),
        );
      }
      grid.push(line);
    }
    return grid;
  };
  const [outer, inner] = [layer(true), layer(false)];
  // The root closes the shell on vertices of its own: on the skins' normals half of it opposed its
  // faces, over a hundredth of a head with big ears (QA normals-winding).
  const [behind, before] = [layer(true, true), layer(false, true)];
  const v = (g: number[][], i: number, j: number): number => g[i]?.[j] ?? 0;
  for (let i = 0; i < rows; i++)
    for (let j = 0; j < cols; j++) {
      b.quad(v(outer, i, j), v(outer, i, j + 1), v(outer, i + 1, j + 1), v(outer, i + 1, j));
      b.quad(v(inner, i, j), v(inner, i + 1, j), v(inner, i + 1, j + 1), v(inner, i, j + 1));
    }
  // The rim: outer to inner along both edges, over the tip and round the buried root.
  for (let i = 0; i < rows; i++) {
    b.quad(v(outer, i, 0), v(outer, i + 1, 0), v(inner, i + 1, 0), v(inner, i, 0));
    b.quad(v(outer, i, cols), v(inner, i, cols), v(inner, i + 1, cols), v(outer, i + 1, cols));
  }
  for (let j = 0; j < cols; j++) {
    b.quad(v(outer, rows, j), v(outer, rows, j + 1), v(inner, rows, j + 1), v(inner, rows, j));
    b.quad(v(behind, 0, j), v(before, 0, j), v(before, 0, j + 1), v(behind, 0, j + 1));
  }
  const left = b.build();
  return merge([left, place(left, { scale: [1, -1, 1] })]);
}
