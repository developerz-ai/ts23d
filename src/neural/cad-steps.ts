// The CAD step program: a recipe says WHICH exact solid to build as an ordered, typed list
// (`CadStep[]`) of B-rep ops (primitives, revolve, extrude, loft, sweep, booleans, patterns,
// fillets, chamfers, shells, placement, STEP import, per-face paint); `cadProgram` checks it and
// returns the canonical `t3d-cad-steps/1` JSON bytes the `cad` task takes as its `program` input;
// `cadRequest` checks the request around it (output id, per-LOD tolerances, files). Both adapters
// (build123d, FreeCAD) read the same program, so selectors are data, never kernel strings.
// Frame: metres, Z up, +X front, +Y left; angles in radians. Fields: cad-step-fields.ts; order:
// cad-step-order.ts. Ops and an example: docs/idea/25-cad-tier.md.

import type { CadTessellation, NeuralInput, NeuralRequest, Vec2, Vec3 } from '../core/index.ts';
import { canonicalJson } from './adapter.ts';
import { jsonInput } from './blender-steps.ts';
import { cadInvalid, normaliseCadStep } from './cad-step-fields.ts';
import { checkCadLods, checkCadOrder } from './cad-step-order.ts';

export const CAD_STEPS_CONTRACT = 't3d-cad-steps/1';
/** The contract of the JSON report the task returns as its second output. */
export const CAD_REPORT_CONTRACT = 't3d-cad-report/1';

export type CadAxis = 'x' | 'y' | 'z';

/** Edges a fillet or chamfer takes. 'axis': straight edges parallel to it. 'circle': circular
 *  edges of `radius` in a plane normal to `axis` ('z'), centred at `at` along it (absent: any).
 *  'near': edges whose centre of mass lies within `radius` of `point`. Lengths match within 1e-5. */
export type CadEdgeSelector =
  | { readonly by: 'all' }
  | { readonly by: 'axis'; readonly axis: CadAxis }
  | {
      readonly by: 'circle';
      readonly radius: number;
      readonly axis?: CadAxis;
      readonly at?: number;
    }
  | { readonly by: 'near'; readonly point: Vec3; readonly radius: number };

/** Faces a shell opens or a paint colours. 'axis': planar faces whose normal is along it, on the
 *  `side` it points to (absent: both). 'near': faces whose centre of mass is within `radius`. */
export type CadFaceSelector =
  | { readonly by: 'all' }
  | { readonly by: 'axis'; readonly axis: CadAxis; readonly side?: '+' | '-' }
  | { readonly by: 'near'; readonly point: Vec3; readonly radius: number };

/** A LOD index: 0 is the finest. */
export type CadLod = 0 | 1 | 2;

/** Every step may carry `upTo`: it applies at LODs 0..upTo only (absent: every LOD). A dropped
 *  fillet, chamfer, shell or boolean passes its first solid (`of` / `a`) on under its own id, so a
 *  chain can lose a small fillet at LOD1 and its holes at LOD2; any other dropped step's id is
 *  gone at that LOD, and a step still applied there may not use it (cad-step-order.ts). */
export type CadStep = CadStepOp & { readonly upTo?: CadLod };

type CadStepOp =
  /** Primitives, centred on `at` ([0, 0, 0]); `axis` ('z') runs along h / through the hole. */
  | { readonly op: 'box'; readonly id: string; readonly size: Vec3; readonly at?: Vec3 }
  | {
      readonly op: 'cylinder';
      readonly id: string;
      readonly r: number;
      readonly h: number;
      readonly axis?: CadAxis;
      readonly at?: Vec3;
    }
  /** r0 at the −axis end, r1 at the +axis end; one may be 0. */
  | {
      readonly op: 'cone';
      readonly id: string;
      readonly r0: number;
      readonly r1: number;
      readonly h: number;
      readonly axis?: CadAxis;
      readonly at?: Vec3;
    }
  | { readonly op: 'sphere'; readonly id: string; readonly r: number; readonly at?: Vec3 }
  | {
      readonly op: 'torus';
      readonly id: string;
      readonly major: number;
      readonly minor: number;
      readonly axis?: CadAxis;
      readonly at?: Vec3;
    }
  /** A half-section of (distance from the axis ≥ 0, height along it) points turned about the
   *  world `axis` ('z') by `angle` (a full turn). */
  | {
      readonly op: 'revolve';
      readonly id: string;
      readonly profile: readonly Vec2[];
      readonly axis?: CadAxis;
      readonly angle?: number;
    }
  /** An XY outline (minus `holes`) at z = 0 pushed `depth` metres up +Z. */
  | {
      readonly op: 'extrude';
      readonly id: string;
      readonly profile: readonly Vec2[];
      readonly holes?: readonly (readonly Vec2[])[];
      readonly depth: number;
    }
  /** XY outlines at rising heights, skinned into one solid. */
  | {
      readonly op: 'loft';
      readonly id: string;
      readonly sections: readonly { readonly profile: readonly Vec2[]; readonly z: number }[];
    }
  /** An outline in the plane normal to the path's first segment, swept along the polyline. */
  | {
      readonly op: 'sweep';
      readonly id: string;
      readonly profile: readonly Vec2[];
      readonly path: readonly Vec3[];
    }
  | {
      readonly op: 'union' | 'subtract' | 'intersect';
      readonly id: string;
      readonly a: string;
      readonly b: string;
    }
  /** `count` (≥ 2) copies of `of` (the first included) about a world axis from `start` rad, or
   *  shifted by `step` each, fused: copies that overlap become one solid, copies that do not stay
   *  a compound of separate solids (eight bolt cutters are eight). Holes: pattern a cylinder, then
   *  subtract the pattern. One copy: use the solid itself (or `place` it). */
  | {
      readonly op: 'pattern';
      readonly id: string;
      readonly of: string;
      readonly polar?: { readonly count: number; readonly axis?: CadAxis; readonly start?: number };
      readonly linear?: { readonly count: number; readonly step: Vec3 };
    }
  | {
      readonly op: 'fillet' | 'chamfer';
      readonly id: string;
      readonly of: string;
      readonly edges: CadEdgeSelector;
      readonly size: number;
    }
  /** Hollow `of` to walls `thickness` metres inward, the selected faces left open. */
  | {
      readonly op: 'shell';
      readonly id: string;
      readonly of: string;
      readonly faces: CadFaceSelector;
      readonly thickness: number;
    }
  /** Turn `of` by `rotate` (x, then y, then z, about world axes through the origin), then move it
   *  by `at`. */
  | {
      readonly op: 'place';
      readonly id: string;
      readonly of: string;
      readonly at: Vec3;
      readonly rotate?: Vec3;
    }
  /** A STEP / IGES / FCStd solid named by the sha256 of one of the request's `files`. */
  | { readonly op: 'import'; readonly id: string; readonly file: string }
  /** Colour the selected faces of the output solid with a trim-sheet strip; makes no solid. */
  | {
      readonly op: 'paint';
      readonly of: string;
      readonly faces: CadFaceSelector;
      readonly strip: string;
    };

export type CadOp = CadStep['op'];
export type CadTolerance = Readonly<Record<'lod0' | 'lod1' | 'lod2', CadTessellation>>;

/** Hard-surface prop defaults (largest side 0.1-0.5 m; ADR 018, docs/research/cad-kernels.md):
 *  0.5 mm / 0.5 rad, 2 mm / 0.8 rad, 5 mm / 1.05 rad. Scale the chord with the largest side L
 *  (L/450, L/110, L/45); gate small features with `upTo` to reach a LOD2 budget. */
export const CAD_TOLERANCE: CadTolerance = {
  lod0: { chord: 0.0005, angle: 0.5 },
  lod1: { chord: 0.002, angle: 0.8 },
  lod2: { chord: 0.005, angle: 1.05 },
};

/** The steps checked and with every default filled in (what the kernel will read). The checks
 *  run again on the values as sent (canonicalJson rounds to 1e-6), so two loft heights or
 *  points that round together are refused here, not built degenerate by the kernel. */
export function checkCadSteps(steps: readonly CadStep[]): readonly CadStep[] {
  const first = steps.map((s, i) => normaliseCadStep(s, i));
  const sent = JSON.parse(canonicalJson(first)) as readonly unknown[];
  const out = sent.map((s, i) => normaliseCadStep(s, i));
  checkCadOrder(out);
  return out as unknown as readonly CadStep[];
}

const bytesOf = (checked: readonly CadStep[]): Uint8Array =>
  new TextEncoder().encode(
    canonicalJson({ contract: CAD_STEPS_CONTRACT, frame: 'asset', steps: checked }),
  );

/** Canonical `t3d-cad-steps/1` JSON bytes of a checked program: the `program` input. */
export const cadProgram = (steps: readonly CadStep[]): Uint8Array => bytesOf(checkCadSteps(steps));

export interface CadRequestOptions {
  readonly seed: number;
  readonly steps: readonly CadStep[];
  /** Id of the solid to tessellate. */
  readonly output: string;
  /** Per-LOD tessellation (CAD_TOLERANCE). */
  readonly tolerance?: CadTolerance;
  readonly maxTriangles: number;
  readonly files?: readonly NeuralInput[];
}

const LODS = ['lod0', 'lod1', 'lod2'] as const;

function checkTolerance(t: CadTolerance): void {
  LODS.forEach((lod, i) => {
    const { chord, angle } = t[lod];
    if (!(chord > 0 && chord <= 0.1))
      cadInvalid(`tolerance.${lod}.chord`, `${chord} is outside (0, 0.1]`, 'give metres: 0.0001');
    if (!(angle > 0 && angle <= Math.PI / 2))
      cadInvalid(`tolerance.${lod}.angle`, `${angle} is outside (0, π/2]`, 'give radians: 0.3');
    const prev = i > 0 ? t[LODS[i - 1] ?? 'lod0'] : undefined;
    if (prev && (chord < prev.chord || angle < prev.angle))
      cadInvalid(`tolerance.${lod}`, 'is finer than the LOD before it', 'coarsen down the chain');
  });
  if (t.lod2.chord === t.lod0.chord && t.lod2.angle === t.lod0.angle)
    cadInvalid('tolerance', 'lod2 is as fine as lod0', 'give lod2 a larger chord or angle');
}

/** Checks a whole `cad` ask: the program, the output solid (made, painted, and the only solid
 *  nothing uses), the tolerances, the files. Returns the request and the program bytes to send. */
export function cadRequest(o: CadRequestOptions): {
  readonly request: NeuralRequest<'cad'>;
  readonly program: Uint8Array;
} {
  const checked = checkCadSteps(o.steps);
  const steps = checked as unknown as readonly Readonly<Record<string, unknown>>[];
  const ids = steps.map((s) => s['id']).filter((x): x is string => typeof x === 'string');
  if (!ids.includes(o.output))
    cadInvalid(
      'output',
      `'${o.output}' is not made by the program`,
      `use one of: ${ids.join(', ')}`,
    );
  const makes = steps.filter((s) => s['op'] !== 'paint'); // a paint colours, it does not use
  const used = new Set(makes.flatMap((s) => [s['of'], s['a'], s['b']]));
  for (const id of ids)
    if (id !== o.output && !used.has(id))
      cadInvalid(`solid '${id}'`, 'is made but never used', `use it, or drop the step making it`);
  steps.forEach((s, i) => {
    if (s['op'] === 'paint' && s['of'] !== o.output)
      cadInvalid(`step ${i} (paint).of`, `paints '${String(s['of'])}'`, `paint '${o.output}'`);
    if (s['op'] === 'import' && !o.files?.some((f) => f.sha256 === s['file']))
      cadInvalid(`step ${i} (import).file`, 'is not in files', 'add the file to files');
  });
  checkCadLods(steps, o.output);
  const tolerance = o.tolerance ?? CAD_TOLERANCE;
  checkTolerance(tolerance);
  if (!(Number.isInteger(o.maxTriangles) && o.maxTriangles >= 4))
    cadInvalid('maxTriangles', `${o.maxTriangles} is not an integer ≥ 4`, 'give the LOD0 cap');
  const program = bytesOf(checked);
  const request: NeuralRequest<'cad'> = {
    seed: o.seed,
    program: jsonInput(program),
    output: o.output,
    tolerance,
    maxTriangles: o.maxTriangles,
    ...(o.files?.length ? { files: o.files } : {}),
  };
  return { request, program };
}
