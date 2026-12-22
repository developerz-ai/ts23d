# Architecture

**Imports only go down a tier,** never sideways, never up, and only through the other module's `index.ts`. `bun run boundaries` enforces it from `scripts/lib/tiers.ts`; change that table and
this one together.

## Tiers

| Tier | Module | Job |
|---|---|---|
| 0 | `core` | errors, seeded RNG, `dmath`, vector maths, the Mesh IR, `defineAsset`, `defineFamily`, `definePart`, `compile`, transforms, the neural task shapes |
| 1 | `grammar` | string mini-languages: split grammar, Whyte notation |
| 1 | `material` | trim sheet, painters, `tex` graphs, palettes, shader sources |
| 2 | `primitives` | geometry builders → `Mesh`: boxes, lathes, sweeps, lofts, SVG, SDF `sculpt`, terrain |
| 2 | `passes` | whole-mesh passes: `grime`, `weather`, `bakeAo`, `weightedNormals`, `optimize`, `simplify` (imports only), skin weights |
| 2 | `physics` | collision shapes per part, mass and centre of mass, friction |
| 2 | `audio` | sound synthesis: impacts, engines, mechanisms, UI |
| 2 | `neural` | optional model and tool adapters, their cache, `importGlb`, `importModel` |
| 3 | `kinds` | domain builders: building, vehicle, vessel, tree, head, creature, body plan, model tier, CAD part |
| 3 | `qa` | gates over a `CompiledAsset`, critique, reference match |
| 3 | `export` | `CompiledAsset` → GLB, engine profiles |
| 3 | `render` | CPU rasteriser, path tracer, contact sheet, blueprint, icons, `photoMatch` |
| 3 | `data` | pinned real-world inputs: Wikidata, elevation, OpenStreetMap |
| 4 | `testing` | assertions for recipe tests (`/testing`) |
| 4 | `tune` | offline parameter search → committed `tune.json` |
| 4 | `finish` | optional AI texture layer, hero textures |
| 5 | `cli` | the `t3d` binary and MCP server |
| 6 | `src/index.ts` | re-exports the public modules |

| Violation | Fix |
|---|---|
| Import from the same or a higher tier | move the shared code lower, or invert the dependency |
| Deep import (`../core/mesh.ts`) | import from `../core/index.ts`; export what you need there |
| Module missing from the table | add it to `scripts/lib/tiers.ts` and here |

## Data flow

```
recipe.ts ─► defineAsset ─► compile(asset, { lod }) ─► CompiledAsset { parts[] }
                                                         ├─► runQa ─► Finding[]
                                                         ├─► toGlb ─► .glb
                                                         └─► contactSheet, beauty ─► .png
```

`Mesh` is the only geometry type that crosses modules ([IR](../idea/03-ir.md)).

## Module conventions

- One `index.ts` per module: a header comment with the module's job, named re-exports only.
- An API that is declared but not built throws `notImplemented(what, plan)`; nothing in `src/` does today.
- One public subpath per module: `@developerz.ai/ts23d/<module>` ([ADR 006](../decisions/006-single-package-subpath-exports.md)).

## Pages

| Page | Read it when |
|---|---|
| [adding-a-primitive.md](adding-a-primitive.md) | a shape is missing |
| [adding-a-kind.md](adding-a-kind.md) | a domain builder is missing |
| [materials.md](materials.md) | you need a strip, a texture graph, a CC0 set, wetness or wear in the texture |
| [gltf-capabilities.md](gltf-capabilities.md) | you ask whether glTF, and ts23d, can carry something |
| [glb-production.md](glb-production.md) | an engine imports it wrong |
| [errors.md](errors.md) | you have a `T3D_*` code (`bun run t3d explain <code>` prints its row) |
| [performance-audit.md](performance-audit.md) | a build is slow |
| [defect-catalogue.md](defect-catalogue.md) | you found a defect: every one gets a row and a check |
