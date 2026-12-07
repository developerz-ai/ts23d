# 02 — The CAD step program

## Files
| Path | New/changed | Why |
|---|---|---|
| `src/core/neural-task.ts` | changed | `CadRequest` type and `'cad'` task beside the `blender` request (:170-178) |
| `src/core/errors.ts` | changed | New codes (below) |
| `docs/architecture/errors.md` | changed | Rows for the new codes |
| `src/neural/cad-steps.ts` | new | `CadStep` union, `cadProgram()` canonical JSON bytes, `jsonInput()` hash |
| `src/neural/cad-step-fields.ts` | new | Per-op field checks (units, ranges) |
| `src/neural/cad-step-order.ts` | new | Order rules: the program starts with a solid-making op; `faces` names unique |
| `src/neural/cad-steps.test.ts`, `cad-step-fields.test.ts`, `cad-step-order.test.ts` | new | Beside source |
| `src/neural/adapter.ts` | changed | Add the `cad` input field names to the input list (:130-141) |

## Depends on
01 (the op list is trimmed to what both kernels did in the spike).

## Change
Pattern: src/neural/blender-steps.ts:58-283, blender-step-fields.ts and blender-step-order.ts.

```ts
export type CadStep =
  | { op: 'box' | 'cylinder' | 'cone' | 'sphere' | 'torus'; id: string; /* metres */ … }
  | { op: 'revolve'; id: string; profile: readonly Vec2[]; axis: 'x' | 'y' | 'z'; angle?: number }
  | { op: 'extrude'; id: string; profile: readonly Vec2[]; holes?: readonly (readonly Vec2[])[]; depth: number }
  | { op: 'loft'; id: string; sections: readonly { profile: readonly Vec2[]; z: number }[] }
  | { op: 'sweep'; id: string; profile: readonly Vec2[]; path: readonly Vec3[] }
  | { op: 'union' | 'subtract' | 'intersect'; id: string; a: string; b: string }
  | { op: 'pattern'; id: string; of: string; polar?: { count: number; axis: 'x' | 'y' | 'z' }; linear?: { count: number; step: Vec3 } }
  | { op: 'fillet' | 'chamfer'; id: string; of: string; edges: EdgeSelector; size: number }
  | { op: 'shell'; id: string; of: string; faces: FaceSelector; thickness: number }
  | { op: 'thread'; id: string; of: string; pitch: number; depth: number; length: number }
  | { op: 'place'; id: string; of: string; at: Vec3; rotate?: Vec3 }
  | { op: 'import'; id: string; file: string /* input hash name: STEP/IGES/FCStd */ }
  | { op: 'paint'; of: string; faces: FaceSelector; strip: string };   // trim-sheet strip per face set
export interface CadRequest {
  readonly seed: number;
  readonly program: readonly CadStep[];
  readonly output: string;                       // id of the solid to tessellate
  readonly tolerance: Readonly<Record<'lod0' | 'lod1' | 'lod2', { chord: number; angle: number }>>;
  readonly maxTriangles: number;                 // LOD0 cap, checked by validate.ts
  readonly inputs?: readonly string[];           // STEP/IGES files, hashed like blender meshes
}
```

`EdgeSelector` / `FaceSelector` are data, not callbacks: `{ by: 'all' } | { by: 'axis'; axis; } | { by: 'named'; names } | { by: 'near'; point: Vec3; radius }`. Kernel-specific selector strings are never allowed, because the program must mean the same thing to both adapters.

Units: metres, Z up, +X front (CLAUDE.md). Angles in radians. Every float is rounded to 1e-6 by `jobKey` already.

New codes, each with its `fix:` text:
| Code | Raised when | fix |
|---|---|---|
| `T3D_CAD_PROGRAM` | Field or order check fails (unknown id, op before any solid, duplicate id, negative size) | "the message names the step index and field; see docs/idea/24-cad-tier.md for each op" |
| `T3D_CAD_KERNEL` | The kernel raises (fillet too large, boolean failed) and `report.json` carries the OCCT message | "reduce the fillet/chamfer size below the adjacent edge length, or split the boolean; the report names the step" |

Other failures reuse `T3D_NEURAL_FAILED` / `T3D_NEURAL_OUTPUT_INVALID`.

## Tests
Failure first: a fillet referencing an unknown id → `T3D_CAD_PROGRAM` naming the step. Then: a program starting with `union` is refused; duplicate ids are refused; `cadProgram` bytes are identical for key-reordered input; `jobKey` changes when a fillet size changes by 1e-5 m.

## Checks
`bun test src/neural/cad-step*.test.ts src/core`, `bun run verify --only typecheck,boundaries,conventions,filesize,lint`.

## Docs
`docs/architecture/errors.md` rows. `docs/idea/24-cad-tier.md` (new: what and why, the op table, one example program). The idea doc belongs to this slice.

## Done when
A recipe-shaped test can build a `CadRequest` for the flange and get a stable key. The checks refuse each malformed program with the right code.
