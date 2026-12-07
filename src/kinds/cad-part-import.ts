// One LOD of a `cad` output as a trim-sheet mesh: the GLB's node `lod<n>` (never another LOD's,
// never decimated), one primitive per paint strip (the mesh's `extras.strips[k]` names primitive
// k's program strip, null where no `paint` step reached), each given its colour and trim-sheet
// strip by the recipe's paint map (vertex colour, triplanar UVs: `onSheet`), merged into one mesh.
// The GLB is in glTF's frame (Y up, +Z front); ts23d (x, y, z) = glTF (z, x, y), a rotation, so
// the closed, consistently wound B-rep tessellation stays closed and wound the same way.

import { type Lod, type Mesh, merge, Ts23dError, type Vec3 } from '../core/index.ts';
import type { StripId } from '../material/index.ts';
import { cadLodNode, type GltfJson, onSheet, readGlb, scenePrimitives } from '../neural/index.ts';

/** How one program strip (a `paint` step's `strip`) looks on the trim sheet. */
export interface CadPaint {
  /** Linear vertex colour (`hex('#…')`). */
  readonly color: Vec3;
  readonly strip: StripId;
}

/** The look of every face: `base` where no `paint` step reached, `paint[strip]` where one did. */
export interface CadLook {
  readonly base: CadPaint;
  readonly paint?: Readonly<Record<string, CadPaint>>;
}

const invalid = (cause: string, fix: string): never => {
  throw new Ts23dError('T3D_NEURAL_OUTPUT_INVALID', { cause: `cad output ${cause}`, fix });
};

/** ts23d (x, y, z) = glTF (z, x, y). */
function toAsset(src: Float32Array): Float32Array {
  const out = new Float32Array(src.length);
  for (let i = 0; i < src.length; i += 3) {
    out[i] = src[i + 2] ?? 0;
    out[i + 1] = src[i] ?? 0;
    out[i + 2] = src[i + 1] ?? 0;
  }
  return out;
}

function lookOf(look: CadLook, strip: unknown): CadPaint {
  if (strip === null || strip === undefined) return look.base;
  // Own keys only: a strip named `constructor` must not find Object's.
  const p =
    typeof strip === 'string' && look.paint && Object.hasOwn(look.paint, strip)
      ? look.paint[strip]
      : undefined;
  return (
    p ??
    invalid(
      `paints faces '${String(strip)}', which the recipe's paint map does not name`,
      `add paint: { ${String(strip)}: { color: hex('#…'), strip: 'steel' } } to cadPart`,
    )
  );
}

/** Node `lod<n>` of a `cad` GLB as one mesh in the asset frame, painted by `look`. */
export function cadLodMesh(glb: Uint8Array, lod: Lod, look: CadLook): Mesh {
  const doc = readGlb(glb);
  const want = `lod${lod}`;
  const nodes = (doc.json['nodes'] ?? []) as GltfJson[];
  const node = cadLodNode(doc.json, lod);
  const mesh = node < 0 ? undefined : nodes[node]?.['mesh'];
  if (typeof mesh !== 'number')
    return invalid(`has no node '${want}' with a mesh`, 're-run `t3d neural run` on the recipe');
  const gltfMesh = ((doc.json['meshes'] ?? []) as GltfJson[])[mesh];
  const extras = gltfMesh?.['extras'] as { strips?: unknown } | undefined;
  const strips = Array.isArray(extras?.strips) ? (extras.strips as unknown[]) : [];
  const parts = scenePrimitives(doc, { node })
    .filter((p) => p.mesh.indices.length > 0)
    .map((p) => {
      // scenePrimitives names primitive k of node `lodN` as `lodN` (k = 0) or `lodN_<k>`.
      const k = p.name === want ? 0 : Number(p.name.slice(want.length + 1));
      const { color, strip } = lookOf(look, strips[k]);
      const verts = p.mesh.positions.length / 3;
      const colors = new Float32Array(verts * 3);
      for (let i = 0; i < verts; i++) colors.set(color, i * 3);
      const m: Mesh = {
        positions: toAsset(p.mesh.positions),
        normals: toAsset(p.mesh.normals),
        uvs: new Float32Array(verts * 2),
        colors,
        indices: p.mesh.indices,
      };
      return onSheet(m, strip);
    });
  if (parts.length === 0)
    return invalid(`node '${want}' has no triangles`, 're-run `t3d neural run` on the recipe');
  return merge(parts);
}
