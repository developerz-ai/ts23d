// Test fixture (not exported): a `cad` output as the job writes it, without a kernel. Per LOD a
// node `lodN` whose mesh has one primitive per strip (`extras.strips`, null = unpainted) in glTF's
// frame, plus the `t3d-cad-report/1` JSON; and a NeuralSource serving it for every `cad` ask.

import {
  type Mesh,
  type NeuralResult,
  type NeuralSource,
  provideNeuralSource,
} from '../core/index.ts';
import { GlbBin, type GltfJson, packGlb } from '../neural/index.ts';

/** glTF (x, y, z) = ts23d (y, z, x). */
const toGltf = (src: Float32Array): Float32Array => {
  const out = new Float32Array(src.length);
  for (let i = 0; i < src.length; i += 3) {
    out[i] = src[i + 1] ?? 0;
    out[i + 1] = src[i + 2] ?? 0;
    out[i + 2] = src[i] ?? 0;
  }
  return out;
};

/** The triangles of `m` that `pick` keeps (by triangle index), sharing m's vertex arrays. */
const subset = (m: Mesh, pick: (t: number) => boolean): Uint32Array => {
  const out: number[] = [];
  for (let t = 0; t < m.indices.length / 3; t++)
    if (pick(t)) out.push(...m.indices.subarray(t * 3, t * 3 + 3));
  return Uint32Array.from(out);
};

/** A `cad` GLB: the same `mesh` on lod0..2, triangles `painted(t)` in strip `strip`, rest null. */
export function cadGlb(mesh: Mesh, painted: (t: number) => boolean, strip: string): Uint8Array {
  const bin = new GlbBin();
  const meshes: GltfJson[] = [];
  for (let lod = 0; lod < 3; lod++) {
    const pos = bin.accessor(toGltf(mesh.positions), 'VEC3', true);
    const nrm = bin.accessor(toGltf(mesh.normals), 'VEC3');
    const groups = [subset(mesh, (t) => !painted(t)), subset(mesh, painted)];
    meshes.push({
      name: `lod${lod}`,
      extras: { strips: [null, strip] },
      primitives: groups.map((idx) => ({
        attributes: { POSITION: pos, NORMAL: nrm },
        indices: bin.accessor(idx, 'SCALAR'),
        mode: 4,
      })),
    });
  }
  const json: GltfJson = {
    asset: { version: '2.0', generator: 'cad-part fixture' },
    scene: 0,
    scenes: [{ nodes: [0, 1, 2] }],
    nodes: meshes.map((_, i) => ({ name: `lod${i}`, mesh: i })),
    meshes,
    accessors: bin.accessors,
    bufferViews: bin.views,
    buffers: [{ byteLength: bin.length }],
  };
  return packGlb(json, bin.bytes());
}

/** A `t3d-cad-report/1` with the given deviation (m) at every LOD. */
export function cadReport(deviation: number, chord = [0.0005, 0.002, 0.005]): Uint8Array {
  const lods = Object.fromEntries(
    [0, 1, 2].map((n) => [
      `lod${n}`,
      { triangles: 12, deviation, chord: chord[n] ?? 0, angle: 0.5 },
    ]),
  );
  return new TextEncoder().encode(
    JSON.stringify({ contract: 't3d-cad-report/1', ok: true, kernel: 'fixture', lods }),
  );
}

/** Serve `glb` + `report` to every `cad` ask of `asset`; returns the asks seen. */
export function serveCad(asset: string, glb: Uint8Array, report: Uint8Array): unknown[] {
  const asks: unknown[] = [];
  const source: NeuralSource = {
    get(task, request, ask) {
      asks.push({ task, request, ask });
      if (task !== 'cad') return null;
      const result: NeuralResult<'cad'> = {
        outputs: [
          { bytes: glb, mime: 'model/gltf-binary' },
          { bytes: report, mime: 'application/json' },
        ],
      };
      return result as NeuralResult<typeof task>;
    },
  };
  provideNeuralSource([asset], source);
  return asks;
}
