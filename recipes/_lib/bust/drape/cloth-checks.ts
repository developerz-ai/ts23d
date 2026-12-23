// What the outfit tests measure on made garments (not exported): stitches of real thread, folds
// that fall, a far LOD's colour and its checkers. outfits.test.ts reads them.

import type { Mesh } from '@developerz.ai/ts23d';
import { add, cross, len, mul, norm, sub, type V } from '../kit.ts';
import { openEdge } from './creases.ts';
import { point, reach } from './dressed.ts';
import type { Form } from './form.ts';

const lum = (c: readonly number[]): number =>
  0.2126 * (c[0] ?? 0) + 0.7152 * (c[1] ?? 0) + 0.0722 * (c[2] ?? 0);
const colour = (m: Mesh, i: number): V => [
  m.colors[i * 3] ?? 0,
  m.colors[i * 3 + 1] ?? 0,
  m.colors[i * 3 + 2] ?? 0,
];

/** The mesh's separate shells, each as its vertices. */
function shells(m: Mesh): number[][] {
  const up: number[] = [];
  const seen = new Map<string, number>();
  const id = Array.from({ length: m.positions.length / 3 }, (_, i) => {
    const key = point(m, i)
      .map((v) => v.toFixed(6))
      .join();
    const at = seen.get(key) ?? up.push(up.length) - 1;
    seen.set(key, at);
    return at;
  });
  const root = (i: number): number => {
    let r = i;
    while (up[r] !== r) r = up[r] ?? r;
    return r;
  };
  for (let t = 0; t < m.indices.length; t += 3)
    for (const k of [1, 2])
      up[root(id[m.indices[t] ?? 0] ?? 0)] = root(id[m.indices[t + k] ?? 0] ?? 0);
  const by = new Map<number, number[]>();
  id.forEach((r, i) => {
    const shell = by.get(root(r));
    if (shell) shell.push(i);
    else by.set(root(r), [i]);
  });
  return [...by.values()];
}

/** How far the vertices `v` reach along axis `k`, metres. */
function span(m: Mesh, v: readonly number[], k: number): number {
  let [lo, hi] = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
  for (const i of v) {
    const x = m.positions[i * 3 + k] ?? 0;
    lo = Math.min(lo, x);
    hi = Math.max(hi, x);
  }
  return hi - lo;
}

/** Stitches in a piece: the middles of its separate shells 3 to 10 mm long and four times as long as
 *  they are wide, in the order they were sewn. */
export function threads(m: Mesh): V[] {
  const sewn = shells(m).filter((v) => {
    // Over a centimetre along one axis: a garment, and no need to measure it corner to corner.
    if ([0, 1, 2].some((k) => span(m, v, k) > 0.01)) return false;
    let [long, a, b]: [number, V, V] = [0, [0, 0, 0], [0, 0, 0]];
    for (const i of v)
      for (const j of v) {
        const d = len(sub(point(m, i), point(m, j)));
        if (d > long) [long, a, b] = [d, point(m, i), point(m, j)];
      }
    if (long < 0.003 || long > 0.01) return false;
    const u = mul(sub(b, a), 1 / long);
    const wide = Math.max(
      ...v.map((i) => {
        const w = sub(point(m, i), a);
        const h = w[0] * u[0] + w[1] * u[1] + w[2] * u[2];
        return len(sub(w, mul(u, h)));
      }),
    );
    return long > 4 * wide;
  });
  return sewn.map((v) =>
    mul(
      v.reduce((s, i): V => add(s, point(m, i)), [0, 0, 0] as V),
      1 / v.length,
    ),
  );
}

/** The shortest edge an outfit sews, metres: a vest's, ten stitches down one side of its opening. */
const SEAM = 0.07;

/** The seams of an outfit: pieces that are a row of ten stitches or more down an edge's length, each
 *  a stitch's length from the last and lying on some other piece. (A clump of slivers is no seam.) */
export function seams(pieces: readonly { readonly mesh: Mesh }[], form: Form): number {
  return pieces.filter(({ mesh }) => {
    const row = threads(mesh);
    const [first] = row;
    // (To the farthest one: a hem that runs all round ends where it began.)
    if (row.length < 10 || !first || row.every((p) => len(sub(p, first)) < SEAM)) return false;
    const rest = pieces.filter((p) => p.mesh !== mesh && p.mesh.indices.length > 3000);
    const near = row.every((p, i) => i === 0 || len(sub(p, row[i - 1] ?? p)) < 0.02);
    return (
      near &&
      row.every((p) => {
        const { a, t } = form.locate(p);
        const n = form.normal(a, t);
        const over = Math.min(...rest.map((r) => reach(r.mesh, add(p, mul(n, 0.004)), mul(n, -1))));
        return over < 0.007;
      })
    );
  }).length;
}

/** Share of a mesh's inner edges where the two triangles differ in value by more than a third. */
export function checkers(m: Mesh): number {
  const by = new Map<string, number[]>();
  for (let t = 0; t < m.indices.length; t += 3) {
    const v = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
    const c = v.reduce((s, i) => s + lum(colour(m, i)) / 3, 0);
    for (let k = 0; k < 3; k++) {
      const key = [v[k] ?? 0, v[(k + 1) % 3] ?? 0].sort((x, y) => x - y).join('|');
      by.set(key, [...(by.get(key) ?? []), c]);
    }
  }
  const pairs = [...by.values()].filter((c) => c.length === 2);
  const steps = pairs.filter((c) => Math.max(...c) > 1.35 * Math.max(1e-6, Math.min(...c)));
  return steps.length / Math.max(1, pairs.length);
}

/** Mean value of a mesh, by area. */
export function value(m: Mesh): number {
  let [sum, total] = [0, 0];
  for (let t = 0; t < m.indices.length; t += 3) {
    const v = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
    const [a, b, c] = v.map((i) => point(m, i));
    if (!a || !b || !c) continue;
    const [p, q] = [sub(b, a), sub(c, a)];
    const area = len([
      p[1] * q[2] - p[2] * q[1],
      p[2] * q[0] - p[0] * q[2],
      p[0] * q[1] - p[1] * q[0],
    ]);
    sum += area * v.reduce((s, i) => s + lum(colour(m, i)) / 3, 0);
    total += area;
  }
  return sum / total;
}

/** Fold lines that fall: they drop by half their own length or more. */
export function falling(lines: readonly (readonly V[])[]): (readonly V[])[] {
  return lines.filter((l) => {
    const [a, b] = [l[0], l[l.length - 1]];
    if (!a || !b) return false;
    const long = l.reduce((s, p, i) => s + (i > 0 ? len(sub(p, l[i - 1] ?? p)) : 0), 0);
    return Math.abs(a[2] - b[2]) > 0.5 * long;
  });
}

/** How far the cloth along a fold line stands over (or lies under) the cloth beside it, metres: the
 *  middle of what it measures at the line's points. The line runs just off the form. */
export function relief(m: Mesh, form: Form, line: readonly V[], width: number): number {
  const found = line.slice(1, -1).flatMap((p, i) => {
    // (Every third point says enough: a ray here meets a whole outfit.)
    if (i % 3 !== 1) return [];
    const { a, t } = form.locate(p);
    const n = form.normal(a, t);
    const side = norm(cross(n, sub(line[i + 2] ?? p, line[i] ?? p)));
    const [on, l, r] = [0, 1, -1].map((k) =>
      reach(m, add(add(p, mul(side, 1.2 * k * width)), mul(n, 0.03)), mul(n, -1)),
    );
    const h = ((l ?? 0) + (r ?? 0)) / 2 - (on ?? 0);
    return Number.isFinite(h) ? [Math.abs(h)] : [];
  });
  found.sort((x, y) => x - y);
  return found[Math.floor(found.length / 2)] ?? 0;
}

/** The middle and the size of a mesh, by its bounds. */
function bounds(m: Mesh): { mid: V; size: V } {
  const all = Array.from({ length: m.positions.length / 3 }, (_, i) => i);
  const size: V = [span(m, all, 0), span(m, all, 1), span(m, all, 2)];
  const low = [0, 1, 2].map((k) => Math.min(...all.map((i) => point(m, i)[k as 0 | 1 | 2])));
  return { mid: [0, 1, 2].map((k) => (low[k] ?? 0) + (size[k] ?? 0) / 2) as unknown as V, size };
}

/** The piece of `near` that is `far` at another LOD: on the same strip, in the same place and as
 *  large, whatever its number among the pieces. */
export function twin<P extends { readonly mesh: Mesh; readonly strip: string }>(
  far: P,
  near: readonly P[],
): P | undefined {
  const b = bounds(far.mesh);
  const off = (p: P): number => {
    const q = bounds(p.mesh);
    return len(sub(q.mid, b.mid)) + len(sub(q.size, b.size));
  };
  return near
    .filter((p) => p.strip === far.strip)
    .map((p) => ({ p, d: off(p) }))
    .sort((x, y) => x.d - y.d)[0]?.p;
}

/** A garment's open cloth: the values of the vertices with no cause to be paler or darker, a finger
 *  or more from its hems and from every fold line, not facing up (dust) nor at the foot (soil),
 *  each over the middle one. */
export function openCloth(
  m: Mesh,
  form: Form,
  folds: readonly { readonly line: readonly V[]; readonly width: number }[],
): number[] {
  const hem = openEdge(m, 0.008);
  const open: number[] = [];
  for (let i = 0; i < m.positions.length / 3; i++) {
    const p = point(m, i);
    const { t } = form.locate(p);
    if (t > 0.7 || (m.normals[i * 3 + 2] ?? 0) > 0.35) continue;
    if (hem.some((q) => len(sub(p, q)) < 0.022)) continue;
    // (A line runs 12 mm off the form, over the cloth.)
    if (folds.some((f) => f.line.some((q) => len(sub(p, q)) < 1.3 * f.width + 0.014))) continue;
    open.push(lum(colour(m, i)));
  }
  open.sort((x, y) => x - y);
  const mid = open[Math.floor(open.length / 2)] ?? 1;
  return open.map((v) => v / mid);
}
