# ts23d docs

**These docs are versioned with the package:** the copy in `node_modules/@developerz.ai/ts23d/docs/` always matches the installed code, and works offline.

**One owning doc per fact.** The idea docs say what and why; ADRs record decisions and the options they rejected; the architecture docs say where things go. The code wins on any conflict. Open an issue when you find one.

## Start here

| If you want to… | Read |
|---|---|
| Know what this is and isn't | [idea/01-vision.md](idea/01-vision.md) |
| Write a recipe | [idea/02-dsl.md](idea/02-dsl.md) → [idea/09-kinds.md](idea/09-kinds.md) |
| Drive it from an agent | [idea/05-agent-loop.md](idea/05-agent-loop.md) |
| Decide if your asset fits | [idea/07-what-fits.md](idea/07-what-fits.md) · [landscape.md](landscape.md) |
| Add code to the library | [architecture/README.md](architecture/README.md) · [../CONTRIBUTING.md](../CONTRIBUTING.md) |
| Decode an error | [architecture/errors.md](architecture/errors.md) |
| See what's built vs planned | [plans/roadmap.md](plans/roadmap.md) |
| Release a version | [../PUBLISHING.md](../PUBLISHING.md) |

## Idea: what and why

| Doc | Covers |
|---|---|
| [01-vision.md](idea/01-vision.md) | The pitch, origin, principles, non-goals |
| [02-dsl.md](idea/02-dsl.md) | `defineAsset`, the `ctx` API, composition with `ctx.use`, determinism rules |
| [03-ir.md](idea/03-ir.md) | Mesh IR, parts, units, axes, LODs |
| [04-materials.md](idea/04-materials.md) | Trim sheet, palettes, vertex colour, the procedural sheet painter, TSL / Godot shader sources |
| [05-agent-loop.md](idea/05-agent-loop.md) | The write → build → shot → read loop, contact sheet layout |
| [06-qa.md](idea/06-qa.md) | Gates: shipped vs planned |
| [07-what-fits.md](idea/07-what-fits.md) | Fit matrix by asset category |
| [08-neural-adapters.md](idea/08-neural-adapters.md) | Optional local-GPU models for organic shapes, image sources |
| [09-kinds.md](idea/09-kinds.md) | Domain builders: building, vehicle, vessel, vegetation, creature, scene |
| [10-sculpting.md](idea/10-sculpting.md) | How artists sculpt, mapped onto SDF edit lists; brushes, skin, FFD, forms |
| [11-materials-authoring.md](idea/11-materials-authoring.md) | Node-graph material authoring vs the trim-sheet painter; curvature and edge wear |
| [12-blender-bridge.md](idea/12-blender-bridge.md) | Optional headless Blender adapter: design, determinism, feasibility (planned) |
| [13-asset-pipeline-research.md](idea/13-asset-pipeline-research.md) | Pro asset pipeline, trim sheets, texel density, CC0 libraries and licences |
| [16-art-as-text.md](idea/16-art-as-text.md) | Art principles as measurable definitions, DSL words and checks |
| [20-tuning.md](idea/20-tuning.md) | `t3d tune`: offline CMA-ES fitting of recipe params to measurable objectives |
| [21-import.md](idea/21-import.md) | `importGlb`: scans and CC0 meshes in, cleaned, simplified, baked, licence-pinned |
| [22-ai-finish.md](idea/22-ai-finish.md) | `t3d finish`: optional AI texture layer over the code's structure |
| [23-real-data.md](idea/23-real-data.md) | Real data: Wikidata facts and DEM terrain, pinned by sha256 |
| [24-path-tracer.md](idea/24-path-tracer.md) | The path-traced hero: deterministic CPU path tracer for critique and gallery renders |
| [25-cad-tier.md](idea/25-cad-tier.md) | The CAD tier: exact B-rep solids (build123d, FreeCAD) as a typed step program, tessellated per LOD, `cadPart` with a code fallback |
| [playbooks/](playbooks/README.md) | Class-by-class guidance for modelling real-world objects |
| [research/skills-matrix.md](research/skills-matrix.md) | What 3D artists, architects and designers know, mapped onto ts23d tools and gaps; backs `.claude/skills/` |
| [research/blender-leverage.md](research/blender-leverage.md) | What else headless Blender can do for generated meshes: tested options, ranked |
| [research/cad-kernels.md](research/cad-kernels.md) | build123d vs FreeCAD on one flange: installs, triangles per tolerance, watertightness, cross-machine determinism, meshing rules |
| [research/swim-and-tentacle-animation.md](research/swim-and-tentacle-animation.md) | Swimming, snake, neck and tentacle motion as sourced numbers and checks |
| [research/](research/reading-list.md) | Free reading list and research notes (hair, surfaces, creatures, heads) |

## Decisions

Index with status: [decisions/README.md](decisions/README.md).

## Architecture: where things go

| Doc | Covers |
|---|---|
| [architecture/README.md](architecture/README.md) | Module tiers and the import rule |
| [architecture/adding-a-primitive.md](architecture/adding-a-primitive.md) | New geometry builder |
| [architecture/adding-a-kind.md](architecture/adding-a-kind.md) | New domain builder |
| [architecture/errors.md](architecture/errors.md) | Every `T3D_*` code: cause, fix |

## Other

| Doc | Covers |
|---|---|
| [plans/roadmap.md](plans/roadmap.md) | M0–M6 milestones |
| `plans/<YYYY>/<MM>/<DD>/<1NN>-<slug>/` | Execution plans written by `/planx` (overview, path-disjoint slices, `status.yml`); the roadmap still owns what ships |
| [landscape.md](landscape.md) | Neutral survey of AI 3D generators (as of 2026-10) |
