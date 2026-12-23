// Vertex colours for the sheet that goes into files (material/raised-sheet.ts): its dark and coloured
// rows are stored brighter, and here every vertex on one takes the difference, so texel × COLOR_0 is
// the recipe's colour close up and stays so where an engine has averaged the whole sheet. Which row
// a triangle shows is its own fact, not its vertices': UVs lie on the edge two rows share. A vertex
// between two raises is therefore written twice. Glow, glass, paint slots and finishes need no rule of
// their own: glTF multiplies texture, COLOR_0 and factor before any of them looks at the colour.
// Parts with textures of their own (ADR 016; a finish's or hero's `atlas`) do not show the sheet.
// It comes last, on the parts as written: a paint slot's tone and what wear laid bare are told by
// colours nobody has raised yet.

import type { CompiledAsset, Mesh, Part } from '../core/index.ts';
import {
  type PaintedSheet,
  type Raise,
  type Raises,
  raisesFor,
  raisesOf,
  regionAt,
} from '../material/index.ts';
import type { SheetBinding } from './textures.ts';
import type { Written } from './written-as.ts';

/**
 * What the vertex colours of `asset` are raised by, for the sheet it is bound to, or will be. Without
 * one its compile's own record says what it maps onto: whether that is told beyond doubt is asked
 * where the sheet is painted (`materialsOf`), and no reason to refuse a GLB without textures.
 */
export function raisesIn(asset: CompiledAsset, sheet: SheetBinding | undefined): Raises {
  const painted: PaintedSheet | undefined = sheet && 'external' in sheet ? sheet.painted : sheet;
  return painted ? raisesOf(painted) : raisesFor((asset.materials ?? []).map((u) => u.id));
}

/** `values`, `width` numbers a vertex, with those of the vertices `twins` once more at the end. */
function grown<T extends Float32Array | Uint16Array>(values: T, width: number, twins: number[]): T {
  const out = new (values.constructor as new (n: number) => T)(
    values.length + twins.length * width,
  );
  out.set(values);
  twins.forEach((v, i) => {
    out.set(values.subarray(v * width, (v + 1) * width), values.length + i * width);
  });
  return out;
}

/** `m` with those vertices written twice. */
function twinned(m: Mesh, twins: number[], indices: Uint32Array): Mesh {
  if (twins.length === 0) return m;
  return {
    ...m,
    positions: grown(m.positions, 3, twins),
    normals: grown(m.normals, 3, twins),
    uvs: grown(m.uvs, 2, twins),
    colors: grown(m.colors, 3, twins),
    ...(m.joints ? { joints: grown(m.joints, 4, twins) } : {}),
    ...(m.weights ? { weights: grown(m.weights, 4, twins) } : {}),
    ...(m.morphs
      ? { morphs: m.morphs.map((t) => ({ ...t, positions: grown(t.positions, 3, twins) })) }
      : {}),
    indices,
  };
}

/** `m` in the colours that go with the raised sheet; the same object when it shows no raised row. */
export function raisedMesh(m: Mesh, by: Raises): Mesh {
  const { uvs, indices } = m;
  const before = m.positions.length / 3;
  /** Of each vertex, the raise of the triangles met so far; undefined: of none. */
  const of: (Raise | null | undefined)[] = new Array(before);
  const twins: number[] = [];
  const twinOf = new Map<Raise | null, Map<number, number>>();
  const out = indices.slice();
  let any = false;
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const at = (axis: 0 | 1): number =>
      ((uvs[(indices[t] ?? 0) * 2 + axis] ?? 0) +
        (uvs[(indices[t + 1] ?? 0) * 2 + axis] ?? 0) +
        (uvs[(indices[t + 2] ?? 0) * 2 + axis] ?? 0)) /
      3;
    const raise = by.at(regionAt(at(0), at(1))) ?? null;
    if (raise) any = true;
    for (let k = t; k < t + 3; k++) {
      const v = indices[k] ?? 0;
      if (of[v] === undefined) of[v] = raise;
      if (of[v] === raise) continue;
      const known = twinOf.get(raise) ?? new Map<number, number>();
      twinOf.set(raise, known);
      const twin = known.get(v) ?? before + twins.push(v) - 1;
      known.set(v, twin);
      of[twin] = raise;
      out[k] = twin;
    }
  }
  if (!any) return m;
  const made = twinned(m, twins, out);
  const colors = made.colors.map((c, i) => {
    const raise = of[Math.floor(i / 3)];
    // What a file holds of it is 0 to 1 (primitive.ts): cut first, or a raise would let more through.
    return raise ? Math.min(1, Math.max(0, c)) * (raise[(i % 3) as 0 | 1 | 2] ?? 1) : c;
  });
  return { ...made, colors };
}

/** Every part of `written` that shows the sheet, in raised colours. `recipe`: what it was merged from. */
export function raiseColours(
  written: CompiledAsset,
  recipe: CompiledAsset,
  { into }: Written,
  by: Raises,
): CompiledAsset {
  const elsewhere = new Set(
    recipe.parts.flatMap((p) => (p.textures || p.atlas ? [into.get(p.name) ?? p.name] : [])),
  );
  const parts = written.parts.map((p): Part => {
    if (!p.mesh || p.textures || elsewhere.has(p.name)) return p;
    const mesh = raisedMesh(p.mesh, by);
    return mesh === p.mesh ? p : { ...p, mesh };
  });
  return { ...written, parts };
}
