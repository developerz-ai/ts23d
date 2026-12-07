// Test fixtures for QA `cad`: attach CAD evidence (the `cad` field the gate selects parts by) to
// every part of a compiled asset, as `cadPart` does from a `cad` cache entry, without running a
// kernel or reading the cache.

import type { CadEvidence, CompiledAsset } from '../core/index.ts';

/** Every part of `a` tagged with `e` (default: LOD0, 0.1 mm chord, deviation twice that). */
export const withCad = (
  a: CompiledAsset,
  e: CadEvidence = { lod: 0, chord: 1e-4, deviation: 2e-4 },
): CompiledAsset => ({ ...a, parts: a.parts.map((p) => ({ ...p, cad: e })) });
