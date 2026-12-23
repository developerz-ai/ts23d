// Determinism and snapshot helpers: the GLB an asset compiles to, hashed. Pin a hash in a test to
// catch any unintended geometry change; compile twice to prove the recipe has no ambient state.
// The determinism check exports with baked clips and an embedded trim sheet painted per build, so
// a motion (an rps from Math.random) or sheet pixels that differ fail it, not just geometry.

import { type Asset, type CompiledAsset, compile, type Lod, Ts23dError } from '../core/index.ts';
import { exportGlb, GLB_ANIMATIONS_DEFAULT, type GlbOptions, needsLod0 } from '../export/index.ts';
import {
  DEFAULT_SHEET,
  materialsOf,
  type PaintedSheet,
  paintTrimSheet,
} from '../material/index.ts';
import type { LodOptions } from './compiled.ts';
import { ALL_LODS } from './compiled.ts';
import { hashBytes } from './hash.ts';

export interface SnapshotOptions {
  readonly lod?: Lod;
  readonly seed?: number;
  /** Exporter options; default the plain optimised GLB (no textures, no clips). */
  readonly glb?: GlbOptions;
}

/** 16-hex-digit content hash of the asset's GLB at one LOD. */
export function snapshotHash(asset: Asset, o: SnapshotOptions = {}): string {
  const seed = o.seed !== undefined ? { seed: o.seed } : {};
  const a = compile(asset, { lod: o.lod ?? 0, ...seed });
  return hashBytes(exportGlb(a, withLods(a, asset, seed, o.glb)).glb);
}

/** `glb` with the LODs the clips of `a` are read by (`GlbOptions.lods`): compiled only for a file with
 *  clips that need them, and where the caller has none. */
const withLods = (
  a: CompiledAsset,
  asset: Asset,
  seed: { seed?: number },
  glb: GlbOptions = {},
): GlbOptions =>
  (glb.animations ?? GLB_ANIMATIONS_DEFAULT) && !glb.lods && needsLod0(a)
    ? {
        ...glb,
        lods: ALL_LODS.map((lod) => (lod === a.lod ? a : compile(asset, { lod, ...seed }))),
      }
    : glb;

/**
 * Compile + export (clips + embedded 512² trim sheet) twice per LOD; the bytes must match. Each
 * build paints the asset's own sheet (the built-ins plus the materials it maps onto: D299).
 */
export function assertDeterministic(asset: Asset, o: LodOptions = {}): void {
  const seed = o.seed !== undefined ? { seed: o.seed } : {};
  // One sheet per build and material set, like two separate `t3d build` runs; 512² is ~0.2 s.
  const sheets = [new Map<string, PaintedSheet>(), new Map<string, PaintedSheet>()];
  const bytes = (a: CompiledAsset, run: 0 | 1): string => {
    const ids = materialsOf(a);
    const key = ids.join(' ');
    const sheet = sheets[run]?.get(key) ?? paintTrimSheet({ ...DEFAULT_SHEET, size: 512 }, ids);
    sheets[run]?.set(key, sheet);
    return hashBytes(exportGlb(a, withLods(a, asset, seed, { animations: true, sheet })).glb);
  };
  for (const lod of o.lods ?? ALL_LODS) {
    // One right after the other: the LODs that an export asks for besides would lie between them.
    const [first, second] = [compile(asset, { lod, ...seed }), compile(asset, { lod, ...seed })];
    const [once, twice] = [bytes(first, 0), bytes(second, 1)];
    if (once !== twice)
      throw new Ts23dError('T3D_QA_FAILED', {
        cause: `${asset.name} LOD${lod} is not byte-deterministic (${once} vs ${twice}): geometry, motion clips or trim sheet differ between two builds`,
        fix: 'remove ambient state from build() and motion: read ctx.rng/ctx.seed only — no Math.random, Date, or module-level counters',
      });
  }
}
