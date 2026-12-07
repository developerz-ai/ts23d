// Two tools in one asset: a CAD kernel builds an exact solid, then Blender finishes it. A machined
// pillow-block boss (plate + boss fused, bored through, filleted where they meet, the boss rim
// chamfered) comes from the `cad` task as a GLB (nodes lod0..2); that GLB, named by its sha256, is
// the `mesh` input of a `blender` program that welds it, unwraps it and bakes a normal + AO map
// from the solid: LOD0 ships Blender's textured mesh, LOD1 and LOD2 the CAD solid's own coarser
// tessellations on the trim sheet (cadPart). Blender's `lods` is not used: its decimation gate is
// built for organic meshes and refuses a flat machined face as "one face is 6 % of the surface",
// and the CAD tolerances already are the LODs. Each step falls back to the one before it: no
// Blender output → the CAD solid on the trim sheet; no CAD output either → code. Fill both with
//   t3d neural run examples/cad-then-blender.ts   (t3d.config.ts: { cad: cadAdapter(), blender: blenderAdapter() })
// Two rounds of one run: the Blender request only exists once the CAD output does.

import {
  type BlenderStep,
  type BuildContext,
  blenderProgram,
  box,
  type CadStep,
  cadPart,
  cadRequest,
  defineAsset,
  hex,
  importModel,
  jsonInput,
  lathe,
  merge,
  type NeuralInput,
  type NeuralRequest,
  sha256Hex,
} from '@developerz.ai/ts23d';

const STEEL = hex('#6f7377');
const PLATE = 0.012;
const BOSS_R = 0.025;
const BORE_R = 0.012;
const BOSS_TOP = 0.04;

/** The solid: everything in metres, Z up; fillet and chamfer at LOD0 only (`upTo`). */
export const BLOCK_STEPS: readonly CadStep[] = [
  { op: 'box', id: 'plate', size: [0.12, 0.08, PLATE], at: [0, 0, PLATE / 2] },
  { op: 'cylinder', id: 'boss', r: BOSS_R, h: BOSS_TOP, at: [0, 0, BOSS_TOP / 2] },
  { op: 'union', id: 'body', a: 'plate', b: 'boss' },
  { op: 'cylinder', id: 'bore', r: BORE_R, h: 0.1, at: [0, 0, 0.02] },
  { op: 'subtract', id: 'bored', a: 'body', b: 'bore' },
  {
    op: 'fillet',
    id: 'filleted',
    of: 'bored',
    edges: { by: 'circle', radius: BOSS_R, at: PLATE },
    size: 0.004,
    upTo: 0,
  },
  {
    op: 'chamfer',
    id: 'block',
    of: 'filleted',
    edges: { by: 'circle', radius: BOSS_R, at: BOSS_TOP },
    size: 0.002,
    upTo: 0,
  },
];

/** Faces that face up or down (the plate and boss tops, the base) are machined bright; the cast
 *  sides stay dark. Blender bakes it into the albedo. */
const MACHINED_FACES = `me = obj.data
layer = me.color_attributes.new("Color", "FLOAT_COLOR", "CORNER")
for poly in me.polygons:
    c = (0.55, 0.57, 0.6, 1.0) if abs(poly.normal.z) > 0.9 else (0.16, 0.17, 0.18, 1.0)
    for li in poly.loop_indices:
        layer.data[li].color = c
me.color_attributes.active_color = layer`;

/** Blender's part (LOD0): weld the per-face CAD vertices into one shell, colour machined and cast
 *  faces, own UVs, an albedo + normal + AO bake from the solid, into its own texture set (ADR 016). */
export const FINISH_STEPS: readonly BlenderStep[] = [
  { op: 'clean', weld: 0.00001 },
  { op: 'script', python: MACHINED_FACES, why: 'machined faces bright, cast faces dark' },
  { op: 'uv' },
  { op: 'bake', size: 512, maps: ['albedo', 'normal', 'ao'] },
  { op: 'export' },
];

const block = { steps: BLOCK_STEPS, output: 'block', maxTriangles: 4000, seed: 1 } as const;

/** The `blender` request on a CAD output: its `mesh` is the CAD GLB's sha256. */
export function finishRequest(cadGlb: NeuralInput): {
  readonly request: NeuralRequest<'blender'>;
  readonly program: Uint8Array;
} {
  const program = blenderProgram(FINISH_STEPS);
  return {
    request: { seed: 1, mesh: cadGlb, program: jsonInput(program), maxTriangles: 4000 },
    program,
  };
}

/** The code-built stand-in: the plate as a box, the bored boss as a lathe on it (no fillet). */
const fallback = (ctx: BuildContext) =>
  merge([
    box({ size: [0.12, 0.08, PLATE], color: STEEL, strip: 'steel_galvanised' }),
    lathe({
      profile: [
        [BORE_R, PLATE],
        [BOSS_R, PLATE],
        [BOSS_R, BOSS_TOP],
        [BORE_R, BOSS_TOP],
        [BORE_R, PLATE],
      ],
      segments: ctx.pick([32, 16, 8]),
      color: STEEL,
      strip: 'steel_galvanised',
    }),
  ]);

export const cad_then_blender = defineAsset({
  name: 'cad_then_blender',
  kind: 'prop',
  description: 'a machined boss: exact CAD solid, finished in Blender',
  budget: { triangles: [4000, 1500, 600], textureSets: { count: 1, size: 1024 } },
  build(ctx) {
    const { request, program } = cadRequest(block);
    const inputs = new Map([[request.program.sha256, program]]);
    const glb = ctx.neural('cad', request, { inputs })?.outputs[0];
    if (ctx.lod === 0 && glb && !glb.absent) {
      const mesh = { sha256: glb.sha256 ?? sha256Hex(glb.bytes), mime: 'model/gltf-binary' };
      const finish = finishRequest(mesh);
      const done = ctx.neural('blender', finish.request, {
        inputs: new Map([
          [mesh.sha256, glb.bytes],
          [finish.request.program.sha256, finish.program],
        ]),
      })?.outputs[0];
      if (done && !done.absent) {
        const model = importModel(
          { bytes: done.bytes, license: 'MIT', author: 'ts23d example' },
          { place: 'origin' },
        );
        const lod0 = model.lods[0];
        if (lod0 && model.textures) {
          ctx.part('block', lod0, { textures: model.textures });
          return;
        }
      }
    }
    cadPart(ctx, {
      name: 'block',
      ...block,
      base: { color: STEEL, strip: 'steel_galvanised' },
      fallback,
    });
  },
});
