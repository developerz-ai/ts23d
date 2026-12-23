// Gates: vertex data that is finite and complete, and still wrong in an engine. Normals that are not
// unit length light too bright, too dark or black (glTF demands unit length), a V off the trim sheet
// smears the sheet's edge row over the part, a triangle across two strips smears every material in
// between, and triangles drawn twice cost twice and show nothing.

import {
  type CompiledAsset,
  cross,
  dmath,
  dot,
  type Mesh,
  type Part,
  type Vec3,
} from '../core/index.ts';
import { STRIP_H, STRIP_ROWS } from '../material/index.ts';
import type { Finding, Gate } from './types.ts';

const parts = (asset: CompiledAsset): Array<[Part, Mesh]> =>
  asset.parts.flatMap((p): Array<[Part, Mesh]> => (p.mesh ? [[p, p.mesh]] : []));

/** Largest |length − 1| of a normal: rounding stays far below it, a scaled normal far above. */
const UNIT = 5e-3;

/** Every normal a triangle uses has unit length. A NaN one is `non-finite`'s to report. */
export const unitNormals: Gate = (asset) =>
  parts(asset).flatMap(([p, m]): Finding[] => {
    const N = m.normals;
    const checked = new Uint8Array(N.length / 3);
    let used = 0;
    let off = 0;
    let worst = 1;
    for (const v of m.indices) {
      if (checked[v]) continue;
      checked[v] = 1;
      used++;
      const len = dmath.hypot(N[v * 3] ?? 0, N[v * 3 + 1] ?? 0, N[v * 3 + 2] ?? 0);
      if (Math.abs(len - 1) <= UNIT || Number.isNaN(len)) continue;
      off++;
      if (Math.abs(len - 1) > Math.abs(worst - 1)) worst = len;
    }
    return off > 0
      ? [
          {
            gate: 'normal-length',
            code: 'T3D_QA_NORMAL_LENGTH',
            part: p.name,
            message: `'${p.name}': ${off} of ${used} vertex normals are not unit length (the worst is ${worst.toFixed(3)} long)`,
            fix: 'divide each normal by its length after averaging, scaling or bending the mesh by hand (place() and weightedNormals() do); rebuild a zero one from its faces (weightedNormals(mesh)), and drop a face only when it has no area',
          },
        ]
      : [];
  });

/** How far V may stand off the sheet: rounding of a strip that ends at its edge. */
const V_ROOM = 1e-3;

/** V stays on the trim sheet: it is clamped there, only U tiles. A part's own texture set tiles. */
export const uvRange: Gate = (asset) =>
  parts(asset).flatMap(([p, m]): Finding[] => {
    if (p.textures) return [];
    let lo = Infinity;
    let hi = -Infinity;
    for (const v of m.indices) {
      const t = m.uvs[v * 2 + 1] ?? 0;
      if (t < lo) lo = t;
      if (t > hi) hi = t;
    }
    return lo < -V_ROOM || hi > 1 + V_ROOM
      ? [
          {
            gate: 'uv-range',
            code: 'T3D_QA_UV_RANGE',
            part: p.name,
            message: `'${p.name}' has V from ${lo.toFixed(3)} to ${hi.toFixed(3)}, off the trim sheet (0 to 1): the sheet's edge row smears over it`,
            fix: 'keep V inside one strip (the `strip` option of a primitive, or between v0 and v1 of stripRect(id)) and tile along U only',
          },
        ]
      : [];
  });

/** How far into a neighbouring row a triangle may reach, in rows: rounding at a shared edge. */
const INTO = 0.02;

/** V as the sheet is read: clamped to its edge rows. How far off it may stand is `uvRange`'s. */
const onSheet = (v: number): number => Math.min(1, Math.max(0, v));

/** A triangle's V stays in one row of the sheet: between two, the texture runs through every
 *  material that lies between them. Cells (decals, leaves) are cut by hand and not judged. */
export const stripCrossing: Gate = (asset) =>
  parts(asset).flatMap(([p, m]): Finding[] => {
    if (p.textures || p.atlas) return [];
    let across = 0;
    let first: readonly [number, number] = [0, 0];
    for (let t = 0; t < m.indices.length; t += 3) {
      const a = onSheet(m.uvs[(m.indices[t] ?? 0) * 2 + 1] ?? 0);
      const b = onSheet(m.uvs[(m.indices[t + 1] ?? 0) * 2 + 1] ?? 0);
      const c = onSheet(m.uvs[(m.indices[t + 2] ?? 0) * 2 + 1] ?? 0);
      const lo = Math.min(a, b, c);
      const hi = Math.max(a, b, c);
      const from = Math.floor(lo / STRIP_H + INTO);
      if (from >= STRIP_ROWS || Math.floor(hi / STRIP_H - INTO) <= from) continue;
      if (across === 0) first = [lo, hi];
      across++;
    }
    if (across === 0) return [];
    return [
      {
        gate: 'strip-crossing',
        code: 'T3D_QA_STRIP_CROSSING',
        part: p.name,
        message: `'${p.name}': ${across} of ${m.indices.length / 3} triangles have corners on different strips of the trim sheet (the first from V ${first[0].toFixed(3)} to ${first[1].toFixed(3)}, a strip is ${STRIP_H.toFixed(3)} high): the materials between them are smeared over it`,
        fix: 'move all three corners of a triangle to a strip together: when remapping UVs by hand, tell the strip from the triangle, stripAtV(v0, v1, v2), not from each vertex (a V on a shared edge reads as the next strip)',
      },
    ];
  });

/** Share of a part's triangles that may repeat another. A line of text reaches 1.6 %: two strokes
 *  that end on one point each draw the cap there. A body drawn twice was 6 % and up. */
const REPEATS = 0.02;
/** Points this near are one, as a share of how far the part reaches: some 16 steps of a 32-bit
 *  coordinate there, more than a moved copy is rounded by and less than any sheet is thick (1 µm
 *  at 1 m, 10 µm at 10 m). */
const SAME = 1e-6;
/** Side of the cells the triangles' middles are sorted into, in lengths of SAME. */
const CELL = 8;
/** Two ways square to no face anyone builds: how far a triangle's corners reach along them from its
 *  middle, summed, tells triangles round one middle apart, whichever corner they start at. Two, for
 *  in a plane square to one of them nothing reaches along that one. */
const ASIDE = [
  [0.42, 0.71, 0.565],
  [0.61, -0.36, 0.706],
] as const;
/** Steps of that sum, in lengths of SAME, and how far a copy's may be off: three corners and the
 *  middle, each by one length on every axis. */
const STEP = 128;
const OFF = (6 * ASIDE.flat().reduce((sum, v) => sum + Math.abs(v), 0)) / STEP;

/** How many triangles lie on one before them, corner on corner to within `most`, facing the same
 *  way. */
function repeats({ indices: I, positions: P }: Mesh, most: number): number {
  const n = I.length / 3;
  let size = 16;
  while (size < n) size *= 2;
  /** The triangles seen, by the cell their middle lies in: 1 + the last one, and before each the
   *  one it follows. */
  const last = new Int32Array(size);
  const before = new Int32Array(n);
  const slot = (x: number, y: number, z: number, w: number): number => {
    const h =
      Math.imul(x, 73856093) ^
      Math.imul(y, 19349663) ^
      Math.imul(z, 83492791) ^
      Math.imul(w, 50331653);
    return (h ^ (h >>> 15)) & (size - 1);
  };
  const onePoint = (i: number, j: number): boolean => {
    const p = (I[i] ?? 0) * 3;
    const q = (I[j] ?? 0) * 3;
    return (
      Math.abs((P[p] ?? 0) - (P[q] ?? 0)) <= most &&
      Math.abs((P[p + 1] ?? 0) - (P[q + 1] ?? 0)) <= most &&
      Math.abs((P[p + 2] ?? 0) - (P[q + 2] ?? 0)) <= most
    );
  };
  /** The way a triangle faces, as long as twice its area. */
  const facing = (t: number): Vec3 => {
    const [a = 0, b = 0, c = 0] = [0, 1, 2].map((k) => (I[t + k] ?? 0) * 3);
    const edge = (to: number): Vec3 => [
      (P[to] ?? 0) - (P[a] ?? 0),
      (P[to + 1] ?? 0) - (P[a + 1] ?? 0),
      (P[to + 2] ?? 0) - (P[a + 2] ?? 0),
    ];
    return cross(edge(b), edge(c));
  };
  /** A sliver thinner than `most` matches one on the far side of its long edge, corner on corner. */
  const opposed = (s: number, t: number): boolean => dot(facing(s), facing(t)) < 0;
  // From any corner on, in order: the back of a two-sided card is not a repeat.
  const sameFace = (s: number, t: number): boolean => {
    for (let r = 0; r < 3; r++)
      if (
        onePoint(s, t + r) &&
        onePoint(s + 1, t + ((r + 1) % 3)) &&
        onePoint(s + 2, t + ((r + 2) % 3))
      )
        return !opposed(s, t);
    return false;
  };
  /** The middles, in cells, and how near a copy's lies: the cell next door is asked where it can
   *  be there. */
  const mid = new Float64Array(n * 3);
  const near = 1 / CELL;
  const scale = 1 / (3 * CELL * most);
  const twin = (s: number, t: number): boolean =>
    Math.abs((mid[s] ?? 0) - (mid[t] ?? 0)) <= near &&
    Math.abs((mid[s + 1] ?? 0) - (mid[t + 1] ?? 0)) <= near &&
    Math.abs((mid[s + 2] ?? 0) - (mid[t + 2] ?? 0)) <= near &&
    sameFace(s, t);
  const seen = (t: number, x: number, y: number, z: number, w: number): boolean => {
    const x1 = Math.floor(x + near);
    const y1 = Math.floor(y + near);
    const z1 = Math.floor(z + near);
    const w1 = Math.floor(w + OFF);
    // Never more than two a side, whatever is not a number.
    for (let a = Math.floor(x - near), i = 0; i < 2 && a <= x1; a++, i++)
      for (let b = Math.floor(y - near), j = 0; j < 2 && b <= y1; b++, j++)
        for (let c = Math.floor(z - near), k = 0; k < 2 && c <= z1; c++, k++)
          for (let d = Math.floor(w - OFF), l = 0; l < 2 && d <= w1; d++, l++)
            for (let s = last[slot(a, b, c, d)] ?? 0; s > 0; s = before[s - 1] ?? 0)
              if (twin((s - 1) * 3, t)) return true;
    return false;
  };
  /** How far three corners reach from their middle along a way, summed. */
  const reach = ([i, j, k]: (typeof ASIDE)[number], p: number, q: number, r: number): number => {
    const a = i * (P[p] ?? 0) + j * (P[p + 1] ?? 0) + k * (P[p + 2] ?? 0);
    const b = i * (P[q] ?? 0) + j * (P[q + 1] ?? 0) + k * (P[q + 2] ?? 0);
    const c = i * (P[r] ?? 0) + j * (P[r + 1] ?? 0) + k * (P[r + 2] ?? 0);
    const m = (a + b + c) / 3;
    return Math.abs(a - m) + Math.abs(b - m) + Math.abs(c - m);
  };
  let twice = 0;
  for (let t = 0; t < n * 3; t += 3) {
    // Two corners on one point: no face to repeat.
    if (onePoint(t, t + 1) || onePoint(t + 1, t + 2) || onePoint(t + 2, t)) continue;
    const p = (I[t] ?? 0) * 3;
    const q = (I[t + 1] ?? 0) * 3;
    const r = (I[t + 2] ?? 0) * 3;
    const x = ((P[p] ?? 0) + (P[q] ?? 0) + (P[r] ?? 0)) * scale;
    const y = ((P[p + 1] ?? 0) + (P[q + 1] ?? 0) + (P[r + 1] ?? 0)) * scale;
    const z = ((P[p + 2] ?? 0) + (P[q + 2] ?? 0) + (P[r + 2] ?? 0)) * scale;
    mid[t] = x;
    mid[t + 1] = y;
    mid[t + 2] = z;
    const w = (reach(ASIDE[0], p, q, r) + reach(ASIDE[1], p, q, r)) / (STEP * most);
    if (seen(t, x, y, z, w)) twice++;
    // A copy too: the next one may lie near it and not near the first.
    const at = slot(Math.floor(x), Math.floor(y), Math.floor(z), Math.floor(w));
    before[t / 3] = last[at] ?? 0;
    last[at] = t / 3 + 1;
  }
  return twice;
}

/** Triangles drawn on the same three points, facing the same way, as one before them. */
export const duplicateTriangles: Gate = (asset) =>
  parts(asset).flatMap(([p, m]): Finding[] => {
    // Compared, not Math.max: one NaN vertex would make it NaN, and every point one of its own.
    let reach = 1e-3;
    for (const v of m.positions) if (Math.abs(v) > reach) reach = Math.abs(v);
    const total = m.indices.length / 3;
    const twice = repeats(m, reach * SAME);
    return twice > total * REPEATS
      ? [
          {
            gate: 'duplicate-triangles',
            code: 'T3D_QA_DUPLICATE_TRIANGLES',
            part: p.name,
            message: `'${p.name}': ${twice} of ${total} triangles lie on another of the same part (to ${(reach * SAME * 1e6).toPrecision(2)} µm), facing the same way`,
            fix: 'the same mesh went into merge() twice, or a mirrored or repeated copy landed on the original: merge it once, or move the copy',
          },
        ]
      : [];
  });
