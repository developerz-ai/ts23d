# ts23d docs

**Find your task, open one page.** These docs ship with the package, so the copy in `node_modules/@developerz.ai/ts23d/docs/` matches your installed code. Each fact has one owning page;
when a page and the code disagree, the code is right and the page is a defect.

## Make an asset

| I want to… | Open |
|---|---|
| Build any asset, step by step | [author-recipe skill](../.claude/skills/author-recipe/SKILL.md) |
| Know whether my asset fits | [07-what-fits](idea/07-what-fits.md) |
| Look up a field, a `ctx` method, a primitive, a check | [02-dsl](idea/02-dsl.md) |
| Know what to research for a forklift, a house, a tree… | [playbooks](playbooks/README.md) |
| Use a builder for buildings, vehicles, hulls, trees, heads, creatures | [09-kinds](idea/09-kinds.md) |
| Reuse a bolt, hinge, wheel, door | [parts kit](../recipes/_parts/README.md) · define one: [14-parts](idea/14-parts.md) |
| Sculpt a rock, a bust, scales | [10-sculpting](idea/10-sculpting.md) |
| Make a realistic animal or person | [model tier](guides/model-tier.md) |
| Make an exact machined solid, or use a STEP file | [25-cad-tier](idea/25-cad-tier.md) |
| Bring in a scan, a CC0 mesh or a rigged GLB | [21-import](idea/21-import.md) |
| Use real dimensions, terrain or city footprints | [23-real-data](idea/23-real-data.md) |

## Make it look right

| I want to… | Open |
|---|---|
| Pick or make a material, texture graph, photo set | [materials](architecture/materials.md) · the idea behind it: [04-materials](idea/04-materials.md) |
| Add rust, dirt, chips, dents | [18-weathering](idea/18-weathering.md) |
| Judge silhouette, focal point, rest areas; understand a critique score | [16-art-as-text](idea/16-art-as-text.md) |
| Read a contact sheet, use `inspect`, match a photo | [05-agent-loop](idea/05-agent-loop.md) |
| Understand the path-traced hero | [24-path-tracer](idea/24-path-tracer.md) |
| Paint a surface with an image model, bake hero textures | [22-ai-finish](idea/22-ai-finish.md) |
| Fit recipe numbers to a drawing by search | [20-tuning](idea/20-tuning.md) |
| Give it a sound | [17-sound](idea/17-sound.md) |
| Know how studios do it, and which CC0 libraries are safe | [13-asset-pipeline](idea/13-asset-pipeline-research.md) |

## Fix a problem

| I have… | Open |
|---|---|
| A `T3D_*` code | `bun run t3d explain <code>`, or [errors](architecture/errors.md) |
| A QA finding I do not understand | [06-qa](idea/06-qa.md) |
| A test to write | [15-testing](idea/15-testing.md) |
| An engine that imports it wrong | [glb-production](architecture/glb-production.md) |
| A question about what glTF can carry | [gltf-capabilities](architecture/gltf-capabilities.md) |
| A slow build | [performance](architecture/performance-audit.md) |

## Use it in a project

| I want to… | Open |
|---|---|
| Supply a whole game with assets | [game-project guide](guides/game-project.md) |
| Build a strategy-game set: team colours, build and damage states, icons | [19-rts-kit](idea/19-rts-kit.md) |
| Plug in a model or service, understand the cache | [08-neural-adapters](idea/08-neural-adapters.md) |
| Install or run Blender, a local model server or another tool | [12-blender-bridge](idea/12-blender-bridge.md) |
| Drive it from JSON or MCP | [05-agent-loop](idea/05-agent-loop.md#machine-readable-output) |

## Change ts23d itself

| I want to… | Open |
|---|---|
| Set up, run the gate, open a PR | [CONTRIBUTING](../CONTRIBUTING.md) |
| Know where code goes | [architecture](architecture/README.md) · [mesh and parts IR](idea/03-ir.md) |
| Add a primitive or a kind | [adding-a-primitive](architecture/adding-a-primitive.md) · [adding-a-kind](architecture/adding-a-kind.md) |
| Record a defect | [defect-catalogue](architecture/defect-catalogue.md) |
| Know why something is the way it is | [decisions](decisions/README.md) · [01-vision](idea/01-vision.md) |
| Pick the next piece of work | [roadmap](plans/roadmap.md); finished and running plans are under `plans/<YYYY>/<MM>/<DD>/` |
| Release, or keep the repository healthy | [PUBLISHING](../PUBLISHING.md) · [maintenance](maintenance.md) · [changelog by version](changelog/README.md) |

Background: [research](research/README.md) (sourced anatomy, motion, hair, Blender and CAD facts) · [landscape](landscape.md) (neutral survey of AI 3D generators).
