// The import, declared like a vendored input: where the file is, its sha256, licence, author and
// source — then the import → clean → simplify chain, once per process for all three LODs (LOD1
// simplifies LOD0's result, LOD2 LOD1's: the same chain whichever LOD compiles first).
// To use a real CC0 head (MakeHuman/MPFB export), see ./README.md › Swap in a real scan.

import {
  type ImportedMesh,
  type ImportSource,
  importGlb,
  type Mesh,
  simplify,
} from '@developerz.ai/ts23d';
import { faceFirst } from '../_lib/face/far-face.ts';
import { scanGlb } from './scan.ts';

export const SCAN: ImportSource = {
  // Written by `bun scripts/import.ts fixture`; the build reads the same bytes from scanGlb().
  path: 'tmp/import/scan.glb',
  sha256: 'ded8faf4a1567b8e02e741eca51223a7e74f009be2d07aba6597164bd5c3dfcc',
  license: 'CC0-1.0',
  author: 'ts23d contributors (procedural stand-in scan, recipes/import_demo/scan.ts)',
  url: 'https://github.com/developerz-ai/ts23d/tree/main/recipes/import_demo',
};

/** Triangle budget of the imported head per LOD. */
export const HEAD_TRIS = [12000, 4000, 730] as const;

let imported: ImportedMesh | null = null;
const lods: Mesh[] = [];

/** The cleaned import (bytes: the stand-in generator; a real file comes from the import cache). */
export function scan(): ImportedMesh {
  imported ??= importGlb(
    { ...SCAN, bytes: scanGlb() },
    // The scan is registered to the bust already (metres, glTF frame): keep its placement.
    { place: 'origin', clean: { minShellTris: 32, maxHoleEdges: 8 } },
  );
  return imported;
}

/** In front of the ears, bust frame: the face the far head keeps its triangles for. */
const FACE_X = 0.03;

/** The head at LOD `lod`: QEM-simplified to HEAD_TRIS, seams and the neck cut preserved. */
export function headLod(lod: 0 | 1 | 2): Mesh {
  for (let l = lods.length; l <= lod; l++) {
    const from = l === 0 ? scan().mesh : (lods[l - 1] ?? scan().mesh);
    const tris = HEAD_TRIS[l] ?? 1200;
    const thin = (m: Mesh): Mesh => simplify(m, { targetTris: tris }).mesh;
    lods.push(l < 2 ? thin(from) : faceFirst(from, FACE_X, thin));
  }
  return lods[lod] ?? scan().mesh;
}
