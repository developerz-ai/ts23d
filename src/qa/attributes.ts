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
            fix: 'divide each normal by its length after averaging, scaling or bending the mesh by hand (place() and weightedNormals() do); a zero one comes from a zero-area face: drop the face, or copy the normal of its neighbour',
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

/** A triangle's V stays in one row of the sheet: between two, the texture runs through every
 *  material that lies between them. Cells (decals, leaves) are cut by hand and not judged. */
export const stripCrossing: Gate = (asset) =>
  parts(asset).flatMap(([p, m]): Finding[] => {
    if (p.textures || p.atlas) return [];
    let across = 0;
    let first: readonly [number, number] = [0, 0];
    for (let t = 0; t < m.indices.length; t += 3) {
      const a = m.uvs[(m.indices[t] ?? 0) * 2 + 1] ?? 0;
      const b = m.uvs[(m.indices[t + 1] ?? 0) * 2 + 1] ?? 0;
      const c = m.uvs[(m.indices[t + 2] ?? 0) * 2 + 1] ?? 0;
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
/** Points this near are one, as a share of how far the part reaches: well above the rounding of a
 *  moved copy, well below the thickness of a sheet in a stack or a roll. */
const SAME = 1e-5;

/** Triangles drawn on the same three points, facing the same way, as one before them. */
export const duplicateTriangles: Gate = (asset) =>
  parts(asset).flatMap(([p, m]): Finding[] => {
    // Compared, not Math.max: one NaN vertex would make it NaN, and every point one of its own.
    let reach = 1e-3;
    for (const v of m.positions) if (Math.abs(v) > reach) reach = Math.abs(v);
    const ids = weld(m, Math.max(1e4, 1 / (reach * SAME)));
    const seen = new Set<string>();
    const total = m.indices.length / 3;
    let twice = 0;
    for (let t = 0; t < m.indices.length; t += 3) {
      const a = ids[m.indices[t] ?? 0] ?? 0;
      const b = ids[m.indices[t + 1] ?? 0] ?? 0;
      const c = ids[m.indices[t + 2] ?? 0] ?? 0;
      if (a === b || b === c || c === a) continue;
      // From its lowest corner on, in order: the back of a two-sided card is not a repeat.
      const key = a < b && a < c ? `${a},${b},${c}` : b < c ? `${b},${c},${a}` : `${c},${a},${b}`;
      if (seen.has(key)) twice++;
      seen.add(key);
    }
    return twice > total * REPEATS
      ? [
          {
            gate: 'duplicate-triangles',
            code: 'T3D_QA_DUPLICATE_TRIANGLES',
            part: p.name,
            message: `'${p.name}': ${twice} of ${total} triangles lie exactly on another of the same part, facing the same way`,
            fix: 'the same mesh went into merge() twice, or a mirrored or repeated copy landed on the original: merge it once, or move the copy',
          },
        ]
      : [];
  });
