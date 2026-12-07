// Mesh soundness for the parts kit: closed (every edge walked both ways), wound with its normals,
// outward (positive signed volume), finite, colours in [0, 1]. Returns problems in words.

import type { Mesh } from '../src/index.ts';
import { openEdges, windingFlips } from '../src/primitives/closed.ts';
import { signedVolume } from '../src/qa/index.ts';

/** What is wrong with one mesh, in words; [] = sound. */
export function meshProblems(m: Mesh): string[] {
  const out: string[] = [];
  if (![m.positions, m.normals, m.uvs, m.colors].every((a) => a.every(Number.isFinite)))
    out.push('NaN/Infinity in vertex data');
  if (m.colors.some((c) => c < 0 || c > 1)) out.push('vertex colour outside [0, 1]');
  const open = openEdges(m);
  if (open) out.push(`${open} open edges`);
  const flips = windingFlips(m);
  if (flips) out.push(`${flips} triangles wound against their normals`);
  if (!(signedVolume(m) > 0)) out.push(`inside-out (volume ${signedVolume(m).toExponential(2)})`);
  return out;
}
