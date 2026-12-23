// Options and results of the GLB writer (glb.ts): what goes into the file and what comes back.

import type { CompiledAsset } from '../core/index.ts';
import type { OptimizeOptions } from '../passes/index.ts';
import type { LodCoverage } from './lod-coverage.ts';
import type { GlowRule } from './materials.ts';
import type { GlbMeta } from './metadata.ts';
import type { ExportReport } from './optimize-parts.ts';
import type { PhysicsOptions, PhysicsReport } from './physics.ts';
import type { ExportProfile } from './profile.ts';
import type { SheetBinding } from './textures.ts';

/**
 * `GlbOptions.animations` when the caller leaves it out. The one default: the writer (glb.ts) and
 * the manifest (`manifestOf`) both read it, so a manifest lists the clips a default export holds.
 */
export const GLB_ANIMATIONS_DEFAULT = false;

export interface GlbOptions {
  /** Keep every part as its own node (debugging, per-part picking). Default merges to pivots. */
  readonly keepParts?: boolean;
  /**
   * Bake each part's `motion` into a looping `run` clip. Off by default
   * (`GLB_ANIMATIONS_DEFAULT`): glTF has no autoplay
   * flag and most viewers play the first clip, while engines usually drive the named pivots
   * from game code. Turn it on for previews, cutscenes and ambient props.
   */
  readonly animations?: boolean;
  /**
   * Bind the painted trim sheet to every material: a `PaintedSheet` embeds the three PNGs (one
   * self-contained file); `{ external: true, prefix? }` references shared `trim_sheet_even_*.png` by
   * URI. Omitted: no textures, byte-identical to the untextured output.
   */
  readonly sheet?: SheetBinding;
  /**
   * Weld + vertex-cache + vertex-fetch optimisation per primitive (passes/optimize). On by
   * default; `false` writes the meshes exactly as compiled (debugging the IR).
   */
  readonly optimize?: boolean | OptimizeOptions;
  /** Parts that emit light (lamp lenses, lit windows): one emissive material per rule. */
  readonly glow?: readonly GlowRule[];
  /** Provenance: asset.copyright + an XMP packet (title, creators, licence, sources). */
  readonly meta?: GlbMeta;
  /**
   * Single-file LODs only: [LOD0→LOD1, LOD1→LOD2, cull] screen-height fractions written as
   * `MSFT_screencoverage`. Default: the asset's `lodCoverage`, else derived (lod-coverage.ts).
   */
  readonly lodCoverage?: LodCoverage;
  /**
   * The asset's LODs, for a file that holds fewer: where a clip does not name its morph targets, their
   * weights are in the order the LODs name them, LOD0 first. They add nothing to the file; its own
   * count first, and one passed along for the same level may not contradict them. A file that needs
   * them (`needsLod0`) is refused without.
   */
  readonly lods?: readonly CompiledAsset[];
  /**
   * Rigid body + colliders (KHR_physics_rigid_bodies, KHR_implicit_shapes) on the LOD0 tree, from
   * the asset's `physics` and parts' `collider` options. Off by default (Khronos drafts).
   */
  readonly physics?: boolean | PhysicsOptions;
  /**
   * Engine defaults (profile.ts): `rt` drops the baked occlusion texture, `unreal`/`godot` add
   * their collider naming when `physics` is on. Recorded in `extras.profile`. Default none.
   */
  readonly profile?: ExportProfile;
  /**
   * Sound emitters (KHR_audio_emitter, Khronos draft) for the asset's sound sources, referencing
   * `<clip>.wav` beside the GLB (write them with `soundFiles`). On when the asset has sounds.
   */
  readonly sounds?: boolean;
}

/** Something the writer exported but a human or agent should fix (same shape as a QA finding). */
export interface ExportWarning {
  readonly code: string;
  readonly message: string;
  readonly fix: string;
}

/** The GLB bytes plus what the optimiser did (vertex counts, ACMR before/after, per part). */
export interface GlbResult {
  readonly glb: Uint8Array;
  readonly report: ExportReport;
  /** Mass, body and colliders written (only with `physics`). */
  readonly physics?: PhysicsReport;
  /** Present only when there is one (e.g. a textured part's UVs leave its atlas). */
  readonly warnings?: readonly ExportWarning[];
}

/** One GLB holding several LODs, plus one optimiser report per LOD (same order as the input). */
export interface LodGlbResult {
  readonly glb: Uint8Array;
  readonly reports: readonly ExportReport[];
  /** The `MSFT_screencoverage` written (empty for a single LOD). */
  readonly coverage: readonly number[];
  readonly physics?: PhysicsReport;
  readonly warnings?: readonly ExportWarning[];
}
