# Research — Surfaces and volumes: scales, fur, particles, porous, jelly, liquids, clouds, ice, mist, melting, lava

**Real-time and film techniques per surface, with sources, and for each one what you can do in ts23d today.** Research as of 2026-11; claims
without a fetched source are marked *(unverified)*. Hair and fur: [hair.md](hair.md). A line that starts "Not built" names an API that does not
exist: build the shape in your recipe.

## What glTF can carry (2026-11)

| Extension | What it adds | Status | three.js r186 `GLTFLoader` |
|---|---|---|---|
| `KHR_materials_transmission` | light through the surface (glass, liquids) | Ratified | yes |
| `KHR_materials_ior` | index of refraction; default 1.5; spec examples: water **1.33**, eyes 1.38, window glass 1.52, diamond 2.42 | Ratified | yes |
| `KHR_materials_volume` | `thicknessFactor` (0 = thin-walled; > 0 = volume, mesh **must be manifold**), `attenuationDistance` (world m, default ∞), `attenuationColor`; homogeneous, not texturable except thickness; needs a transmission extension | Ratified | yes |
| `KHR_materials_dispersion` | `dispersion` = 20 / Abbe number (0 = none); builds on volume | Ratified | yes |
| `KHR_materials_diffuse_transmission` | thin translucency (leaves, paper) and dense media (candle wax with volume); transmission overrides it | **Release Candidate** | **no** |
| `KHR_materials_volume_scatter` | scattering inside the volume (`multiscatterColor`, `scatterAnisotropy`) | draft (Babylon: experimental; luma.gl: approximate) | no |
| `KHR_materials_subsurface` | SSS | Initial draft | no |
| `KHR_materials_sheen` | velvet / short fur rim | Ratified | yes |
| `KHR_materials_emissive_strength` | emission > 1 | Ratified (ts23d ships it) | yes |
| `KHR_texture_transform` | UV offset/scale/rotation per texture | Ratified | yes |
| `KHR_animation_pointer` | animate any property (UV offset → flipbook / flow scroll, emissive pulse) | Ratified | **no** (not in r186's list) |
| `EXT_mesh_gpu_instancing` | one mesh, N transforms | multi-vendor EXT | yes |
| Morph targets (`targets` + `weights`) | per-vertex deltas, animatable | core | yes |
| Volumetric grids (VDB) | — | **no glTF extension**; film uses OpenVDB files | — |

Sources: [Khronos registry](https://github.com/KhronosGroup/glTF/blob/main/extensions/README.md),
specs for [ior](https://github.com/KhronosGroup/glTF/tree/main/extensions/2.0/Khronos/KHR_materials_ior),
[volume](https://github.com/KhronosGroup/glTF/tree/main/extensions/2.0/Khronos/KHR_materials_volume),
[dispersion](https://github.com/KhronosGroup/glTF/tree/main/extensions/2.0/Khronos/KHR_materials_dispersion),
[diffuse_transmission](https://github.com/KhronosGroup/glTF/tree/main/extensions/2.0/Khronos/KHR_materials_diffuse_transmission);
volume_scatter status via [Babylon](https://doc.babylonjs.com/typedoc/classes/_babylonjs_loaders.GLTF2.KHR_materials_volume_scatter)
and [luma.gl](https://luma.gl/docs/api-reference/gltf/gltf-materials); three.js column read from
`node_modules/three@0.186.1/.../GLTFLoader.js`. Unity glTFast 6.8 lists transmission, IOR, sheen as
planned or partial ([features](https://docs.unity3d.com/Packages/com.unity.cloud.gltfast@6.8/manual/features.html)).

**In ts23d:** surfaces `glass`, `translucent`, `ice`, `liquid`, `jelly` write transmission, IOR and volume, with an alpha-blend fallback; change IOR, thickness
and attenuation per asset with `optics` ([02-dsl](../idea/02-dsl.md#finishes-and-optics)). A volume needs a closed mesh. `glow` rules make whole parts emissive:
there is no emissive texture. `ctx.emitter` writes particle hints (`smoke`, `steam`, `dust`, `muzzle`, `fire`, `sparks`). Morph targets and skins export
([gltf-capabilities](../architecture/gltf-capabilities.md)).

## 1. Scales

| Technique | How | Source |
|---|---|---|
| Normal/height texture | tiling scale pattern; cheapest; what most game creatures ship | ts23d `CREATURE_MATERIALS.dragon_scales` / `reptile_scales` |
| Displacement on sculpt | cellular (Worley) pattern stretched along the body flow → domed shingled scales as geometry | ts23d `recipes/dragon/scales.ts`; Houdini "scales" VOP returns displaced P/N ([Polycount](https://polycount.com/discussion/comment/2651259)) |
| Instanced scale geometry | scatter a scale mesh over the surface, orient by a tangent frame (Houdini *PolyFrame*) | [Polycount](https://polycount.com/discussion/comment/2651248), [80.lv dragon in Houdini](https://80.lv/articles/comprehensive-tutorial-on-modeling-texturing-a-dragon-in-houdini) |
| Rows / phyllotaxis | overlapping rows along a flow (fish, pangolin, pine cone); golden-angle spirals for cones | common practice *(no single source)* |

Overlap order matters: each row tucks under the previous one toward the tail. Instancing via
`EXT_mesh_gpu_instancing` needs identical rigid copies, so it suits armour plates, not scales that
conform to a curved body.

**In ts23d:** `scalePatch` placed with `scatterStamps` ([10-sculpting](../idea/10-sculpting.md)): real geometry at LOD0, the big ones at LOD1, a scale strip
(`dragon_scales`, `reptile_scales`) at LOD2.

## 2. Fur
See [hair.md §8](hair.md#8-fur). **In ts23d:** `creatureFur` cards on a flow field. Not built: shell fur.

## 3. Particles and flipbooks

| Technique | How | Source |
|---|---|---|
| Flipbook (SubUV) | an atlas of N×M frames played on camera-facing quads | standard; Unreal SubUV |
| Frame blending | cross-fade adjacent frames | Unreal built-in |
| Motion-vector blending | a second texture of per-pixel flow warps frame *n* toward *n+1*; a 16-frame sheet can look like 36 frames, at more runtime cost | [realtimevfx 1](https://realtimevfx.com/t/vfx-for-aaa-shooter/536), [2](https://realtimevfx.com/t/motion-vectors-for-animated-textures-how-do-you-generate-them/575?page=2), [SideFX GameDev shader](https://github.com/sideeffects/GameDevelopmentToolset/blob/Development/unity/shaders/ShaderFunctionsExamples.shader) |
| Soft particles | fade alpha by (scene depth − particle depth) to hide intersections | T. Lorach, NVIDIA, "Soft Particles", 2007 ([PDF](https://developer.download.nvidia.com/whitepapers/2007/SDK10/SoftParticles_hi.pdf)) |
| Film | simulated volumes (Houdini Pyro) rendered to images or VDB | — |

Motion vectors only exist inside each frame's silhouette, so blending works where consecutive
silhouettes overlap (forum report). glTF has **no particle system**; engines own spawning.
`KHR_animation_pointer` + `KHR_texture_transform` could step a flipbook's UV offset inside the GLB,
but three.js r186 does not read the pointer extension.

**In ts23d:** `ctx.emitter` marks the place and kind; your engine spawns and draws the particles. Not built: flipbook rendering, size and colour over life.

## 4. Sponge and porous solids

| Technique | How | Source |
|---|---|---|
| TPMS (gyroid) | `sin x cos y + sin y cos z + sin z cos x = c`, thicken `|g| < t`; not a true SDF, normalise by gradient | [csgrs tpms](https://docs.rs/crate/csgrs/latest/source/src/mesh/tpms.rs), [arXiv 2406.16215](https://arxiv.org/pdf/2406.16215), [triply periodic surfaces](https://samuelpmish.github.io/math/triply_periodic_surfaces) |
| Boolean pores | subtract seeded spheres/ellipsoids (cheese, bread, pumice, foam) | common SDF practice |
| Displaced noise | `max(shape, −(noise − threshold))` for coral/sponge erosion | common SDF practice |
| Textures | porous normal/AO strip only | games at distance |

**In ts23d:** subtract seeded spheres in `sculpt`, or pass your own `{ field, bounds }` edit. Pores under 2 cells alias: gate them with `ctx.pick` and use a porous
strip at LOD2. A gyroid's slope bound is about `√3·2π/period`: scale the field and check it with `probeLipschitz`, or the grid culls real surface. Interior faces
balloon the triangle count.

## 5. Jelly and slime

| Technique | How | Source |
|---|---|---|
| Transmission + volume | clear/tinted body; attenuation colour gives depth-dependent tint (thicker = deeper colour) | KHR_materials_volume spec |
| Translucency | diffuse transmission / SSS for cloudy slime | RC / draft extensions (above) |
| Wobble | soft-body sim in film; in games a vertex shader or a squash/stretch scale animation | common practice *(unverified)* |

**In ts23d:** `surface: 'jelly'` on a closed mesh, with `optics: { jelly: { attenuationColour, attenuationDistance } }`. Not built: a squash-and-stretch motion
(motions move and turn, they do not scale); use a morph-target clip.

## 6. Liquids

| Topic | Real-time | Film | Source |
|---|---|---|---|
| Open water | sum of sine/Gerstner waves displacing a grid + dynamic normals | FFT ocean spectrum (statistical) | M. Finch, GPU Gems ch. 1 ([NVIDIA](https://developer.nvidia.com/gpugems/gpugems/part-i-natural-effects/chapter-1-effective-water-simulation-physical-models)); J. Tessendorf, "Simulating Ocean Water", SIGGRAPH 2001 course |
| Containers | liquid = a separate closed mesh slightly inside the glass; meniscus curves up the wall (water on glass) | same + caustics | common practice; capillary length of water ≈ 2.7 mm *(unverified)* |
| Puddles | darken + smooth the ground (wet), a flat transmissive/mirror surface | — | [Lagarde, wet surfaces](https://seblagarde.wordpress.com/2013/04/14/water-drop-3b-physically-based-wet-surfaces/) (cited in `nature-ground.ts`) |
| Drips, splashes | sculpted teardrops, crowns; flipbooks for motion | FLIP sims | — |

Statistical FFT water does not interact with objects ([Tessendorf, Interactive Water Surfaces](https://jtessen.people.clemson.edu/reports/papers_files/Interactive_Water_Surfaces.pdf)).
An asset ships the **shape at rest**; the engine animates oceans.

**In ts23d:** `heightfield` with a wave function for water, `surface: 'liquid'` on a closed mesh. In a container, model the liquid as its own closed body slightly inside
the glass, with the surface curved up at the wall. Drips are `roundCone` + `sphere` edits in a `sculpt`.

## 7. Clouds

| Technique | How | Source |
|---|---|---|
| Ray-marched volumetric skies | noise-shaped density, ray-marched per frame; Horizon's Nubis renders in < 2 ms on PS4 | A. Schneider, N. Vos, "The Real-time Volumetric Cloudscapes of Horizon: Zero Dawn", SIGGRAPH 2015 ([slides](https://www.advances.realtimerendering.com/s2015/The%20Real-time%20Volumetric%20Cloudscapes%20of%20Horizon%20-%20Zero%20Dawn%20-%20ARTR.pdf)); [Nubis Cubed 2023](https://advances.realtimerendering.com/s2023/Nubis%20Cubed%20(Advances%202023).pdf) |
| Impostor cards | painted/rendered cloud billboards, alpha blended, far sky | common practice |
| Stylised mesh clouds | metaball/SDF blobs, soft gradient shading, opaque | common in stylised games *(unverified)* |
| Film | VDB density volumes; Disney released a production-complexity cloud dataset under a Creative Commons licence | [fxguide](https://www.fxguide.com/?p=235006), [CGChannel](https://www.cgchannel.com/?p=95173) (licence detail per secondary sources) |

Ray-marched skies are engine systems, not assets. What ts23d can make: hero cloud meshes and
billboard sets.

**In ts23d:** a stylised cloud is a `sculpt` of blended spheres with a flat base and a white-to-blue-grey vertex gradient. Not built: impostor cards, OpenVDB export.

## 8. Ice

| Look | Technique | glTF |
|---|---|---|
| Clear ice | transmission + IOR ≈ 1.31 + slight cyan attenuation | transmission, ior, volume |
| Frosted | rough transmission (roughness 0.3–0.5), or opaque white strip | transmission roughness |
| Internal cracks, bubbles | internal surfaces inside the closed volume (path tracers show them; raster transmission in three.js renders opaque objects behind a transmissive one, so internal transmissive faces may not read *(unverified)*) | geometry |
| Icicles | tapered cones with ring ripples and a drip bulb | geometry |
| Frost rim, snow cap | opaque `ice`/`snow` strips on top faces | trim sheet (ts23d has `ice`, `snow`) |

**In ts23d:** `surface: 'ice'` (IOR 1.31) on a closed mesh, or the opaque `ice` and `snow` strips. Icicle: a `cone` edit with ring ripples. Crystal cluster: hexagonal
`prism`s with pointed caps fanned from one base. Leave bubbles and cracks out at LOD2.

## 9. Mist, fog, smoke wisps

| Technique | How | Source |
|---|---|---|
| Height/exponential fog | engine post/volumetric fog | engine-side |
| Soft cards | large BLEND cards with depth fade (soft particles) | Lorach 2007 |
| Particles | emitter with slow drift, big size, long life | engine |

glTF can carry soft-edged BLEND cards but not depth fade. **In ts23d:** an emitter (`steam`, `smoke`) for the engine. Not built: mist cards, a fog hint.

## 10. Melting and state change

| Technique | How | Source |
|---|---|---|
| Film | simulate as a fluid whose viscosity varies with temperature: solids as very high viscosity; melting candles, lava | Carlson, Mucha, Van Horn, Turk, "Melting and Flowing", SCA 2002 ([record](https://scilit.com/publications/75dea8aea33d574ca5c4d9b096728daf); DOI 10.1145/545261.545289) |
| Games | blend shapes (morph targets) between solid and melted, or a vertex-shader sag | common practice *(unverified)* |

**In ts23d:** sculpt the half-melted state: sag the mass, blend a puddle disc at the floor, add drips at the lowest overhangs. To animate it, move every vertex of the
solid mesh onto the melted field by a few Newton steps (`p -= f(p)·∇f/|∇f|²`) and export it as a morph target: same topology, one key per stage. Large melts fold.

## 11. Lava

| Feature | Technique | Source |
|---|---|---|
| Glow | emissive drives the look, bloom does the rest; flow maps need periodic resets that are visible on emissive | [80.lv: making lava for games](https://80.lv/articles/making-lava-for-games/) |
| Crust plates over cracks | Voronoi plates, seam width = crack, temperature tints the seams | [shader example](https://www.shadcn.io/shaders/magma-shader) (stylised web shader) |
| Colour | blackbody: dull red at the lowest visible glow (~800 K, the Draper point) through orange to yellow as temperature rises *(unverified here)* | physics |
| Forms | pāhoehoe: smooth, ropy folded skin; ʻaʻā: rough rubble of clinker (USGS volcano glossary *(not fetched)*) | geology |

**In ts23d:** the `lava` strip shows hot-looking cracks but does not emit. For real light, split the crack floors into 2 or 3 parts by temperature and give each a
`glow` rule with its colour and strength; raise the crust plates over them. Rubble (ʻaʻā) is scattered rock over a dark core; ropy flows (pāhoehoe) are `sweep`s with a
folded section.

---

## Sources

- Khronos: [extension registry](https://github.com/KhronosGroup/glTF/blob/main/extensions/README.md) · [KHR_materials_ior](https://github.com/KhronosGroup/glTF/tree/main/extensions/2.0/Khronos/KHR_materials_ior) · [KHR_materials_volume](https://github.com/KhronosGroup/glTF/tree/main/extensions/2.0/Khronos/KHR_materials_volume) · [KHR_materials_dispersion](https://github.com/KhronosGroup/glTF/tree/main/extensions/2.0/Khronos/KHR_materials_dispersion) · [KHR_materials_diffuse_transmission](https://github.com/KhronosGroup/glTF/tree/main/extensions/2.0/Khronos/KHR_materials_diffuse_transmission)
- Draft scatter: [Babylon KHR_materials_volume_scatter](https://doc.babylonjs.com/typedoc/classes/_babylonjs_loaders.GLTF2.KHR_materials_volume_scatter) · [luma.gl glTF materials](https://luma.gl/docs/api-reference/gltf/gltf-materials)
- Unity glTFast [features 6.8](https://docs.unity3d.com/Packages/com.unity.cloud.gltfast@6.8/manual/features.html); three.js r186 `GLTFLoader.js` (local)
- Water: M. Finch, "Effective Water Simulation from Physical Models", GPU Gems ch. 1 ([NVIDIA](https://developer.nvidia.com/gpugems/gpugems/part-i-natural-effects/chapter-1-effective-water-simulation-physical-models)) · J. Tessendorf, "Simulating Ocean Water", SIGGRAPH 2001 course notes · [Tessendorf, Interactive Water Surfaces](https://jtessen.people.clemson.edu/reports/papers_files/Interactive_Water_Surfaces.pdf) · [NVIDIA OceanCS slides](https://developer.download.nvidia.com/assets/gamedev/files/sdk/11/OceanCS_Slides.pdf) · [Lagarde, wet surfaces](https://seblagarde.wordpress.com/2013/04/14/water-drop-3b-physically-based-wet-surfaces/)
- Clouds: Schneider & Vos, SIGGRAPH 2015 [slides](https://www.advances.realtimerendering.com/s2015/The%20Real-time%20Volumetric%20Cloudscapes%20of%20Horizon%20-%20Zero%20Dawn%20-%20ARTR.pdf) · [Nubis Cubed 2023](https://advances.realtimerendering.com/s2023/Nubis%20Cubed%20(Advances%202023).pdf) · [Guerrilla: Nubis evolved](https://www.guerrilla-games.com/read/nubis-evolved) · Disney cloud dataset: [fxguide](https://www.fxguide.com/?p=235006), [CGChannel](https://www.cgchannel.com/?p=95173)
- Particles: T. Lorach, "Soft Particles", NVIDIA 2007 [PDF](https://developer.download.nvidia.com/whitepapers/2007/SDK10/SoftParticles_hi.pdf) · realtimevfx [1](https://realtimevfx.com/t/vfx-for-aaa-shooter/536) [2](https://realtimevfx.com/t/motion-vectors-for-animated-textures-how-do-you-generate-them/575?page=2) [TFlow](https://realtimevfx.com/t/tflow-motion-vector-generator/18214) · [SideFX GameDev toolset shader](https://github.com/sideeffects/GameDevelopmentToolset/blob/Development/unity/shaders/ShaderFunctionsExamples.shader)
- Porous: [csgrs TPMS](https://docs.rs/crate/csgrs/latest/source/src/mesh/tpms.rs) · [arXiv 2406.16215](https://arxiv.org/pdf/2406.16215) · [Triply periodic surfaces](https://samuelpmish.github.io/math/triply_periodic_surfaces)
- Scales: Polycount [1](https://polycount.com/discussion/comment/2651259) [2](https://polycount.com/discussion/comment/2651248) · [80.lv dragon in Houdini](https://80.lv/articles/comprehensive-tutorial-on-modeling-texturing-a-dragon-in-houdini)
- Melting: M. Carlson, P. Mucha, R. Van Horn, G. Turk, "Melting and Flowing", SCA 2002 ([record](https://scilit.com/publications/75dea8aea33d574ca5c4d9b096728daf))
- Lava: [80.lv: making lava for games](https://80.lv/articles/making-lava-for-games/) · [magma shader example](https://www.shadcn.io/shaders/magma-shader)
- Fur: see [hair.md](hair.md#sources)
