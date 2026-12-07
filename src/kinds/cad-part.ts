// cadPart: an exact CAD solid as one part, in one call (plan 101 CAD tier, ADR 018). The recipe
// gives a `CadStep[]` program; cadPart asks the `cad` task for it (`ctx.neural`, the committed
// cache), takes node `lod<ctx.lod>` of the GLB (the tolerances and `upTo` gates chose its
// triangles: never decimated), paints it onto the trim sheet (cad-part-import.ts) and adds the part
// with `cad` evidence (this LOD's chord tolerance and the kernel's measured deviation), which the
// `cad` QA gate checks. On a miss it builds `fallback(ctx)`, the code-built mesh, and the cache
// reports T3D_NEURAL_MISSING; with no fallback a miss is T3D_NEURAL_MISSING. `cadFallbackGap`
// lets a recipe test hold the fallback to the solid's bounds (2 %).

import {
  type BuildContext,
  boundsOf,
  type Mesh,
  type NeuralInput,
  type PartOptions,
  Ts23dError,
} from '../core/index.ts';
import {
  type CadStep,
  type CadTolerance,
  cadOfReport,
  cadRequest,
  sha256Hex,
} from '../neural/index.ts';
import { type CadLook, cadLodMesh } from './cad-part-import.ts';

export type { CadLook, CadPaint } from './cad-part-import.ts';

/** A STEP / IGES / FCStd file an `import` step names by its sha256. */
export interface CadFile {
  readonly bytes: Uint8Array;
  /** 'model/step', 'model/iges' or 'application/x-fcstd'. */
  readonly mime: string;
}

export interface CadPartOptions extends CadLook {
  /** Part name (snake_case). */
  readonly name: string;
  readonly steps: readonly CadStep[];
  /** Id of the solid to tessellate. */
  readonly output: string;
  /** Per-LOD chord and angle (CAD_TOLERANCE). */
  readonly tolerance?: CadTolerance;
  /** LOD0 triangle cap of the job. */
  readonly maxTriangles: number;
  /** Request seed (in the cache key). Default 1. */
  readonly seed?: number;
  readonly files?: readonly CadFile[];
  /** The code-built mesh for a machine without the cache entry; same bounds within 2 %. */
  readonly fallback?: (ctx: BuildContext) => Mesh;
  /** Passes on either mesh after import (paint, wear, grime): the shell must stay closed (colours,
   *  UVs, midpoint splits), or the `cad` gate fails it; moving the bounds more than the chord
   *  tolerance is T3D_RECIPE_INVALID (the kernel's deviation would describe other geometry). */
  readonly dress?: (mesh: Mesh) => Mesh;
  /** Placement and the rest of the part's options. */
  readonly part?: Omit<PartOptions, 'cad'>;
}

export interface CadPartResult {
  /** 'cad': the cached solid's LOD; 'fallback': the code-built mesh. */
  readonly from: 'cad' | 'fallback';
  readonly mesh: Mesh;
}

/** The run that fills a miss, for every fix. */
const RUN_FIX =
  'run `bun run t3d neural run <recipe>` with build123d installed (`t3d setup tools`), or pass `fallback`';

/** Add `o.name` from the cached CAD solid at this LOD, else from the fallback. */
export function cadPart(ctx: BuildContext, o: CadPartOptions): CadPartResult {
  const files = (o.files ?? []).map((f) => ({ ...f, sha256: sha256Hex(f.bytes) }));
  const { request, program } = cadRequest({
    seed: o.seed ?? 1,
    steps: o.steps,
    output: o.output,
    maxTriangles: o.maxTriangles,
    ...(o.tolerance ? { tolerance: o.tolerance } : {}),
    ...(files.length
      ? { files: files.map((f): NeuralInput => ({ sha256: f.sha256, mime: f.mime })) }
      : {}),
  });
  const inputs = new Map([[request.program.sha256, program]]);
  for (const f of files) inputs.set(f.sha256, f.bytes);
  // Not `required`: a miss without a fallback throws below, with the same fix in a build, in a
  // test and in `t3d neural run` (which lists the ask first, then fills it).
  const hit = ctx.neural('cad', request, { inputs });
  const dress = o.dress ?? ((m: Mesh) => m);
  if (!hit) {
    if (!o.fallback)
      throw new Ts23dError('T3D_NEURAL_MISSING', {
        cause: `cadPart '${o.name}': no cached cad output for solid '${o.output}' at LOD${ctx.lod}, and no fallback`,
        fix: RUN_FIX,
      });
    const mesh = dress(o.fallback(ctx));
    ctx.part(o.name, mesh, o.part);
    return { from: 'fallback', mesh };
  }
  const [glb, report] = hit.outputs;
  if (!glb || glb.absent || !report || report.absent)
    throw new Ts23dError('T3D_NEURAL_OUTPUT_INVALID', {
      cause: `cadPart '${o.name}': the cached cad entry lacks its GLB or report bytes`,
      fix: RUN_FIX,
    });
  const lod = `lod${ctx.lod}` as const;
  const chord = request.tolerance[lod].chord;
  const solid = cadLodMesh(glb.bytes, ctx.lod, o);
  const mesh = dress(solid);
  checkDressKeepsShape(o.name, solid, mesh, chord);
  // No cache key in the evidence: one request can have several entries (one per model), and the
  // gate's message must not name a directory that may not be the one read.
  const cad = { lod: ctx.lod, chord, deviation: cadOfReport(report.bytes).lods[lod].deviation };
  ctx.part(o.name, mesh, { ...o.part, cad });
  return { from: 'cad', mesh };
}

/** The kernel's deviation is evidence for the mesh it measured: a `dress` that moves the shell
 *  (a scale, an offset, a dent) more than the chord tolerance would carry it onto other geometry. */
function checkDressKeepsShape(name: string, solid: Mesh, dressed: Mesh, chord: number): void {
  const a = boundsOf(solid);
  const b = boundsOf(dressed);
  for (let k = 0; k < 3; k++) {
    const off = Math.max(
      Math.abs((a.min[k] ?? 0) - (b.min[k] ?? 0)),
      Math.abs((a.max[k] ?? 0) - (b.max[k] ?? 0)),
    );
    if (off > chord)
      throw new Ts23dError('T3D_RECIPE_INVALID', {
        cause: `cadPart '${name}': dress moved the solid's bounds ${(off * 1000).toFixed(3)} mm (chord tolerance ${(chord * 1000).toFixed(3)} mm), so the kernel's deviation no longer describes it`,
        fix: 'dress only surface attributes (colours, UVs, midpoint splits); change the shape in the CAD steps, or place it with `part.at`',
      });
  }
}

/** Worst bounds mismatch of `fallback` against `solid`: corner offset / solid's largest side. */
export function cadFallbackGap(solid: Mesh, fallback: Mesh): number {
  const a = boundsOf(solid);
  const b = boundsOf(fallback);
  const side = Math.max(...[0, 1, 2].map((k) => (a.max[k] ?? 0) - (a.min[k] ?? 0)), 1e-9);
  let worst = 0;
  for (let k = 0; k < 3; k++)
    worst = Math.max(
      worst,
      Math.abs((a.min[k] ?? 0) - (b.min[k] ?? 0)),
      Math.abs((a.max[k] ?? 0) - (b.max[k] ?? 0)),
    );
  return worst / side;
}

/** How far a fallback's bounds may stray from the solid's (share of its largest side). */
export const CAD_FALLBACK_TOLERANCE = 0.02;

/** Throws T3D_RECIPE_INVALID when the fallback's bounds stray from the solid's (recipe tests). */
export function checkCadFallback(
  name: string,
  solid: Mesh,
  fallback: Mesh,
  tolerance = CAD_FALLBACK_TOLERANCE,
): void {
  const gap = cadFallbackGap(solid, fallback);
  if (gap > tolerance)
    throw new Ts23dError('T3D_RECIPE_INVALID', {
      cause: `cadPart '${name}': the fallback's bounds are ${(gap * 100).toFixed(1)} % off the solid's (limit ${tolerance * 100} %)`,
      fix: 'build the fallback from the same dimensions as the CAD program, so a machine without the cache gets the same asset',
    });
}
