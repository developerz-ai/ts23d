// Gates: vertex data that is finite and complete, and still wrong in an engine. Normals that are not
// unit length light too bright, too dark or black (glTF demands unit length), a V off the trim sheet
// smears the sheet's edge row over the part, a triangle across two strips smears every material in
// between, and triangles drawn twice cost twice and show nothing.

import { type CompiledAsset, dmath, type Mesh, type Part } from '../core/index.ts';
import { STRIP_H, STRIP_ROWS } from '../material/index.ts';
import { weld } from './connections-shells.ts';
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
/** Cells the corners are sorted into, as a share of how far the part reaches, 0.1 mm at most:
 *  corners in one cell may be one point. */
const CELL = 1e-5;
/** Points this near are one, as a share of how far the part reaches: some 16 steps of a 32-bit
 *  coordinate there, more than a moved copy is rounded by and less than any sheet is thick (1 µm
 *  at 1 m, 10 µm at 10 m). */
const SAME = 1e-6;

/** The corner after `at` in its triangle. */
const after = (at: number): number => (at % 3 === 2 ? at - 2 : at + 1);

/** How many triangles lie on one before them, corner on corner to within `most`, facing the same
 *  way. `ids` names the cell of each vertex. */
function repeats({ indices: I, positions: P }: Mesh, ids: Int32Array, most: number): number {
  let size = 16;
  while (size < I.length) size *= 2;
  /** The triangles seen, each by 1 + its corner in the lowest cell: open addressing. */
  const seen = new Int32Array(size);
  const cell = (at: number): number => ids[I[at] ?? 0] ?? 0;
  const onePoint = (i: number, j: number): boolean => {
    const [p, q] = [(I[i] ?? 0) * 3, (I[j] ?? 0) * 3];
    for (let k = 0; k < 3; k++)
      if (Math.abs((P[p + k] ?? 0) - (P[q + k] ?? 0)) > most) return false;
    return true;
  };
  let twice = 0;
  for (let t = 0; t < I.length; t += 3) {
    const [x, y, z] = [cell(t), cell(t + 1), cell(t + 2)];
    if (x === y || y === z || z === x) continue;
    // From its lowest corner on, in order: the back of a two-sided card is not a repeat.
    const a0 = x < y && x < z ? t : y < z ? t + 1 : t + 2;
    const b0 = after(a0);
    const c0 = after(b0);
    const [a, b, c] = [cell(a0), cell(b0), cell(c0)];
    const h = (a * 73856093) ^ (b * 19349663) ^ (c * 83492791);
    let slot = (h ^ (h >>> 15)) & (size - 1);
    for (; seen[slot]; slot = (slot + 1) & (size - 1)) {
      const a1 = (seen[slot] ?? 0) - 1;
      const b1 = after(a1);
      const c1 = after(b1);
      if (cell(a1) !== a || cell(b1) !== b || cell(c1) !== c) continue;
      if (onePoint(a0, a1) && onePoint(b0, b1) && onePoint(c0, c1)) break;
    }
    if (seen[slot]) twice++;
    else seen[slot] = a0 + 1;
  }
  return twice;
}

/** Triangles drawn on the same three points, facing the same way, as one before them. */
export const duplicateTriangles: Gate = (asset) =>
  parts(asset).flatMap(([p, m]): Finding[] => {
    // Compared, not Math.max: one NaN vertex would make it NaN, and every point one of its own.
    let reach = 1e-3;
    for (const v of m.positions) if (Math.abs(v) > reach) reach = Math.abs(v);
    const ids = weld(m, Math.max(1e4, 1 / (reach * CELL)));
    const total = m.indices.length / 3;
    const twice = repeats(m, ids, reach * SAME);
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
