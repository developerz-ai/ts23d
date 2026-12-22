# 07 — What fits

**Code wins where parts line up, repeat, or match real dimensions. Stylised organic forms work as sculpts. Realistic animals and people need the optional
[model tier](../guides/model-tier.md).** Pick the tool by the asset; many teams use both. As of 2026-12.

| Category | Fit | Build with | Weak spot |
|---|---|---|---|
| Hard-surface props, machinery | **Strong** | `box({ bevel })`, `lathe`, `prism`, `beam`, `sweep`, `loft`, `weightedNormals`; [`_parts`](../../recipes/_parts/README.md); exact solids with `cadPart` ([25](25-cad-tier.md)) | |
| Architecture | **Strong** | `facade({ kit })`, `setbacks`, `roof`, `opening`, `mass`, `tiled` | interiors are up to you |
| Tanks, trucks, carts | **Strong** | `trackRun`, `axle`, sloped `prism` armour | |
| Rail | **Strong** | `whyteAxles`, `lathe` boilers, `crank` / `piston` rods | |
| Cars | **Good** | `loft`, `sweep`, clearcoat finishes; `roadster_v10` | continuous bodywork takes the most passes |
| Aircraft, ships | **Good** | `loft`, `propeller`; `hull` from length, beam, draft, sheer | no wing or fuselage builder, few examples |
| Modular kits, streets | **Strong** | a metre grid, `ctx.use`, `cityBlock` | |
| Trees and shrubs | **Good** | `tree` (oak, pine, palm, birch, willow) | wind is one crown sway |
| Rocks, terrain | **Good** | `sculpt` + noise, `heightfield` + erosion, real heights ([23](23-real-data.md)) | |
| Stylised busts and creatures | **Fair** | `head`, `creature()`, `defineBodyPlan` | readable, not realistic |
| Realistic animals and people | **Fair**, model tier only | `modelChain`, `riggedChain` | fused fingers and hair, no jaw or blink; needs a GPU or a paid service |
| Cloth, hair, soft goods | **Weak** in code | hair cards, garment folds on busts; Blender `cloth` and `groom` tasks ([12](12-blender-bridge.md)) | no cloth simulation in code |
| Photoreal close-up heroes | **Out of scope** | photogrammetry or a sculptor, then [`importGlb`](21-import.md) | |

## Recipes and generators, side by side

| | Code recipes | Image-to-3D generators |
|---|---|---|
| Organic forms, concept art to mesh | stylised only | strong |
| Repeated parts, real dimensions | strong | weak |
| Named, pivoted, animatable nodes | built in | usually one fused mesh |
| Deterministic, diffable | yes | no |
| Material | one shared sheet | textures per asset |
| Cost and output terms | free, yours | credits; terms vary ([landscape](../landscape.md)) |

Mix them: a recipe-built cart, a model-built horse in front, one scene. A generated or scanned mesh enters through the [model tier](../guides/model-tier.md)
or [`importGlb`](21-import.md), cached and committed, so the build stays deterministic.
