# 25 — The CAD tier: exact solids beside Blender

**What.** A recipe asks for an exact B-rep solid (booleans, fillets, chamfers, lofts, sweeps,
patterns, shells, STEP import) as a typed step program, `CadStep[]`. A CAD kernel builds the solid
once and tessellates it once per LOD at a declared chord tolerance. The GLB comes back through the
`cad` neural task, is committed under `recipes/<name>/neural/<key>/` (ADR 014) and is imported as a
trim-sheet part. The program is the contract both adapters read: build123d (OpenCascade, primary)
and FreeCAD (`freecadcmd`, broadest importers).

**Why.** Code-built meshes cannot make crisp exact booleans or rolling-ball fillets: the only
booleans in ts23d are SDF booleans meshed by surface nets, which round every edge they cut. A
flange with eight bolt holes and a filleted hub, a cast mantlet with gun, coax and sight ports, or
a bracket from a supplier's STEP file are ordinary for a CAD kernel. The agent writes data, the
kernel does the geometry, and QA (the `cad` gate) checks the result is watertight, manifold,
consistently wound, and that the kernel's measured deviation (from `report.json`) is within the
declared chord × 1.05: the kernel samples the deviation, so the gate allows 5 % over the chord.

**LOD-gate, never decimate.** One solid, three tessellations: `tolerance: { lod0, lod1, lod2 }`,
each `{ chord (m), angle (rad) }`, coarser down the chain. A coarser tolerance is a recipe choice,
not a reduction pass. Default `CAD_TOLERANCE` (hard-surface props with a largest side of
0.1–0.5 m, from the build123d spike on the DN100 flange): 0.5 mm / 0.5 rad, 2 mm / 0.8 rad,
5 mm / 1.05 rad; scale the chord with the largest side L (about L/450, L/110, L/45). Past about
700 triangles a coarser tolerance stops paying off; **`upTo`** does the rest: any step may carry
`upTo: 0 | 1 | 2` and is built only for LODs up to it. A dropped fillet, chamfer, shell or boolean
passes its first solid on under its own id, so a chain loses its fillet at LOD1 and its holes at
LOD2 (the flange: 2 180 / 804 / 156 triangles).

## The program

Metres, Z up, +X front, +Y left; angles in radians. Every step but `paint` makes a new solid named
by a snake_case `id`; solids are values, so one may be used many times. The program starts with an
op that makes a solid; every `of`, `a`, `b` names a solid made by an earlier step.

| Op | Fields (default) | Makes |
|---|---|---|
| `box` | `size` Vec3, `at` ([0, 0, 0]) | a box centred on `at` |
| `cylinder` | `r`, `h`, `axis` ('z'), `at` | a cylinder centred on `at`, along `axis` |
| `cone` | `r0` (−axis end), `r1` (+axis end, one may be 0), `h`, `axis`, `at` | a cone or frustum centred on `at` |
| `sphere` | `r`, `at` | a sphere |
| `torus` | `major`, `minor` (< major), `axis`, `at` | a ring about `axis` |
| `revolve` | `profile` (radius ≥ 0, height) points, `axis` ('z'), `angle` (2π) | a half-section turned about the world axis |
| `extrude` | `profile` XY outline, `holes`, `depth` | the outline at z = 0 pushed up +Z |
| `loft` | `sections` [{ `profile`, `z` }], z rising | XY outlines skinned into one solid |
| `sweep` | `profile`, `path` Vec3[] | the outline swept along the polyline |
| `union` / `subtract` / `intersect` | `a`, `b` (different) | the boolean |
| `pattern` | `of`, one of `polar` { `count`, `axis` ('z'), `start` (0) } or `linear` { `count`, `step` } | `count` copies, the first included, as one solid |
| `fillet` / `chamfer` | `of`, `edges` (selector), `size` | rounded / bevelled edges |
| `shell` | `of`, `faces` (selector, left open), `thickness` | a hollow part, walls inward |
| `place` | `of`, `at`, `rotate` ([0, 0, 0]; x, then y, then z about world axes) | the solid turned, then moved |
| `import` | `file` (sha256 of one of the request's `files`) | a STEP / IGES / FCStd solid |
| `paint` | `of` (the output), `faces` (selector), `strip` | nothing: per-face trim-sheet strip |

Holes are a pattern of cylinders subtracted: there is no separate `hole` op. Threads are not in the
program yet: neither kernel has a portable thread op (build123d's lives in bd_warehouse).

**Selectors are data**, never kernel strings or callbacks, so both adapters select the same edges.
Lengths match within 1e-5 m.

| Selector | Edges | Faces |
|---|---|---|
| `{ by: 'all' }` | every edge | every face |
| `{ by: 'axis', axis }` | straight edges parallel to `axis` | planar faces whose normal is along `axis`; `side` '+' / '-' keeps one direction |
| `{ by: 'circle', radius, axis?, at? }` | circular edges of `radius` in a plane normal to `axis` ('z'), centred at `at` along it (absent: anywhere) | (edges only) |
| `{ by: 'near', point, radius }` | edges whose centre of mass is within `radius` of `point` | faces likewise |

## The request

`cadRequest({ seed, steps, output, tolerance?, maxTriangles, files? })` checks the program and the
ask around it and returns `{ request, program }`: the `NeuralRequest<'cad'>` and the canonical
`t3d-cad-steps/1` bytes it names by sha256 (`program` input). It refuses an `output` the program
does not make, a solid made but never used, a `paint` of another solid, an `import` whose file is
not in `files`, and tolerances that get finer down the chain. Every float is rounded to 1e-6 in the
key, so a fillet 10 µm larger is a new job. The task returns a GLB (nodes `lod0`, `lod1`, `lod2`)
and a `t3d-cad-report/1` JSON.

```ts
// DN100 PN16 weld-neck flange: revolve, eight bolt holes (up to LOD1), fillet at the hub and
// chamfered rim (LOD0 only), machined gasket face.
import { type CadStep, cadRequest } from '@developerz.ai/ts23d';
const rp = 0.057, ro = 0.11, t = 0.02, rn = rp + (ro - rp) * 0.3;
const steps: CadStep[] = [
  { op: 'revolve', id: 'body', profile: [[rp * 0.86, 0], [ro, 0], [ro, t], [rn, t], [rp, 3 * t], [rp * 0.86, 3 * t]] },
  { op: 'cylinder', id: 'bolt', r: 0.009, h: 0.1, at: [0.09, 0, t / 2] },
  { op: 'pattern', id: 'bolts', of: 'bolt', polar: { count: 8, start: Math.PI / 8 } },
  { op: 'subtract', id: 'drilled', a: 'body', b: 'bolts', upTo: 1 },
  { op: 'fillet', id: 'hub', of: 'drilled', edges: { by: 'circle', radius: rn, at: t }, size: 0.003, upTo: 0 },
  { op: 'chamfer', id: 'flange', of: 'hub', edges: { by: 'circle', radius: ro }, size: 0.001, upTo: 0 },
  { op: 'paint', of: 'flange', faces: { by: 'axis', axis: 'z', side: '-' }, strip: 'machined' },
];
const { request, program } = cadRequest({ seed: 1, output: 'flange', maxTriangles: 20_000, steps });
```

## In a recipe: `cadPart`

```ts
import { cadPart, hex } from '@developerz.ai/ts23d';
cadPart(ctx, {
  name: 'flange',
  steps, // the array above: holes upTo 1, fillet and chamfer upTo 0
  output: 'flange',
  maxTriangles: 20_000,
  base: { color: hex('#3f5a3a'), strip: 'steel_painted' }, // faces no paint step names
  paint: { machined: { color: hex('#b8bcc0'), strip: 'steel_galvanised' } }, // the paint step's strip
  fallback: (c) => flangeBody(params, c.lod), // the code mesh: same bounds within 2 %
  part: { at: [0, 0, 1] },
});
```

One call asks the `cad` task (the committed cache), takes node `lod<ctx.lod>` of the GLB, gives each
paint strip its colour and trim-sheet strip (vertex colour, `onSheet` UVs), runs `dress` (a paint
pass that keeps the shell closed), and adds the part with `cad` evidence: this LOD's chord and the
kernel's measured deviation, which the `cad` gate checks. On a miss it builds `fallback` and the
build prints T3D_NEURAL_MISSING; with no fallback the miss is T3D_NEURAL_MISSING with the fix
"run `bun run t3d neural run <recipe>` with build123d installed (`t3d setup tools`), or pass
`fallback`". A recipe test holds the fallback to the solid with `checkCadFallback` (2 % of the
largest side). `t3d neural run` fills every `cad` ask, including a part with no fallback.

**Chaining.** A `cad` output is an ordinary model output: its GLB, named by sha256, can be the
`mesh` input of a `blender` program (weld, `script`, `uv`, `bake`), see
`examples/cad-then-blender.ts`. Blender loads node `lod0` of a LOD-chain GLB (D624); its `lods`
gate is built for organic meshes and refuses large flat machined faces, so the example ships
Blender's textured mesh at LOD0 and the CAD tessellations at LOD1 and LOD2.

## Errors

`T3D_CAD_PROGRAM`: a field or order check failed; the message names the step index and field.
`T3D_CAD_KERNEL`: the kernel raised (fillet too large, boolean failed); the report names the step.
Tool and output failures reuse `T3D_NEURAL_FAILED` / `T3D_NEURAL_OUTPUT_INVALID`. QA findings of
the `cad` gate: `T3D_CAD_OPEN`, `T3D_CAD_SELF_INTERSECT`, `T3D_CAD_DEVIATION`, `T3D_CAD_WINDING`
([errors](../architecture/errors.md)).

## Status (As of 2026-12)

Shipped ([plan 101 CAD tier](../plans/2026/12/07/101-cad-tier/overview.md)): the program, its
checks, the `cad` request and task (`src/neural/cad-steps.ts`, `cad-step-fields.ts`,
`cad-step-order.ts`); the build123d and FreeCAD adapters (`cad-adapter.ts`, `freecad-adapter.ts`,
`examples/cad/`); the `cad` QA gate (`src/qa/cad.ts`); `cadPart` (`src/kinds/cad-part.ts`); the
parts catalogue's DN100 flange as its first consumer (`cadFlange`, cache in
`recipes/parts_catalogue/neural/`); the CAD → Blender example. Tried and not shipped: a CAD Tiger I
mantlet (cast fillets, sight pockets cut in): its LOD0 Zimmerit coat covers the cast edges and the
pockets, so it read worse than the code mantlet. Not in the program yet: threads.
