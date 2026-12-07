// Test fixtures for QA `cad`: a compiled asset whose parts carry CAD evidence, as plan 101 slice 05
// will set it on parts imported from a `cad` cache entry (core's Part has no `cad` field yet).

import type { CadEvidence, CompiledAsset } from '../core/index.ts';

/** Every part of `a` tagged with `e` (default: LOD0, 0.1 mm chord, deviation twice that). */
export const withCad = (
  a: CompiledAsset,
  e: CadEvidence = { lod: 0, chord: 1e-4, deviation: 2e-4 },
): CompiledAsset => ({ ...a, parts: a.parts.map((p) => ({ ...p, cad: e })) });
