# Roadmap

**Open work only. What shipped is in the [changelog](../../CHANGELOG.md); what fits today is in [07-what-fits](../idea/07-what-fits.md).** Scope ends at the GLB, textures and manifest: engines and
game code are out. Pick an item, plan it with `/planx`, and delete its line in the PR that ships it. No dates are promised. Reviewed against the code 2026-12-22.

## Next: quality of what exists

- [ ] What six sweeps left open: faces an engine does not draw, heads, animals, far LODs, creature defaults, package links ([plan](2026/12/22/101-after-the-sweeps/overview.md))
- [ ] Flagships (wolf, amur_tiger, dragon, four heads) at a blind-panel score of 8.5, then enforce the floor (`FLOOR_ENFORCED` in `scripts/lib/critique.ts`). The heads sit at 5.8–6.5, the others at 6.5–6.6
- [ ] The criteria under 8 that the `recipes` step prints: 92 of the 93 committed assets have at least one. Fix the asset, then judge again; the score itself never fails the gate
- [ ] Critique calibration: leave-one-asset-out Spearman 0.584 (floor 0.55, target 0.7); golden rows with reference photos and with `wearBroad` / `wearPlaced`
- [ ] Clips that loop in Godot without renaming them (the exporter only warns about names Godot acts on)
- [ ] Every pivot in every LOD (`lodPivots` as a default gate)
- [ ] Identical geometry shares one `meshes[]` entry
- [ ] Opt-out for parts that really float (aircraft in flight, hanging signs)

## M2: Materials and render

- [ ] Texel-density gate in px/m along U and V; true-scale V mapping on `box`
- [ ] `worn_edge` strip mapped onto `box({ bevel })` chamfers; a `decal()` offset quad; `_WEAR` vertex attribute for the shader sources
- [ ] Flat-roughness test on every material; emissive layer on the trim sheet (lava cracks, screens; needs an ADR); vertex-colour alpha
- [ ] Export profiles with `KHR_texture_basisu` and `KHR_mesh_quantization` + meshopt (opt-in: Godot refuses required extensions)
- [ ] HDRI light for `hero`; glow parts as lights in the path tracer
- [ ] Zebra and curvature renders, section cuts, a G1/G2 continuity check

## M3: Builders

- [ ] Lofted vehicle bodies, fuselages, wings; stairs, gutters, balconies; mirrors, light clusters, number plates as parts
- [ ] Per-vertex wind weights; branch-area rule, phyllotaxis and tropism in `tree`
- [ ] City kit: road networks, kerbs and markings, facade kits, enterable interiors; layout helpers (street grid, scatter on a footprint)
- [ ] Architecture checks: stair rule, headroom, door clearance, room areas, daylight
- [ ] Product checks: draft angle, uniform wall; STL, 3MF and USDZ export
- [ ] Subdivision-surface primitive; `variations(n)` for seeded copies in one build; `ornament` from SVG on a face

## M4: Creatures

- [ ] Model tier: finger bones, jaw and blink, hair cards on a model head, gallop, a wing that folds, a normal map per LOD
- [ ] Hybrid skeletons joined at a fitted joint (humanoid + serpent, quadruped, bird, fish); arthropods; ethereal bodies
- [ ] More species and full bodies: dogs, chicken, eagle, trout, orc, goblin, dwarf, wyvern, golem, ogre. Original designs only
- [ ] Sculpt: group `pose` and `warp`, a cage deformer, form tags as an LOD filter, a `revolve` shape
- [ ] Equipment that swaps: body zones, gear fitted to a body at a declared thickness, no skin through armour, one GLB per item

## M5: Data, models and tools

- [ ] Rivers carved into elevation tiles; land cover instead of slope colouring; Copernicus GLO-30 and lidar sources
- [ ] The build refuses an asset `license` that contradicts its inputs'
- [ ] AI critics as tuning objectives; parallel trials and restarts in `bun run t3d tune`
- [ ] Reverse direction: propose recipe parameters from photos, scored by silhouette IoU
- [ ] One Python process for all `cad` jobs of a run (saves 1.45 s per job); threads in the CAD program
- [ ] GPU evaluation of sculpt fields

## M6: Reach

- [ ] Import checked in Unity and Unreal, not only Godot (`engine-check`)
- [ ] Playground: edit a recipe in the browser and see GLB and sheet live
- [ ] Strategy-game kit: era and civilisation parameters, walls and gates, projectiles, impostor LOD3
- [ ] Effects: flipbook textures, size and colour over life on emitters; OGG or Opus sound
