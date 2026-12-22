# Production GLB

**A ts23d GLB passes the Khronos glTF-Validator with 0 errors, and 0 warnings unless it is skinned, faces glTF +Z, requires no extension, and keeps engine-bound node names stable.** Compression
is never the default: Godot 4 refuses a file whose `extensionsRequired` lists something it does not implement, and that includes `KHR_mesh_quantization`, `EXT_meshopt_compression`
and `KHR_draco_mesh_compression` ([source](https://github.com/godotengine/godot/blob/master/modules/gltf/gltf_document.cpp)).

What each engine imports and which rules the exporter holds, as of 2026-10. Every glTF feature the DSL reaches: [gltf-capabilities](gltf-capabilities.md). Exporter: `src/export/`.

## Rules the exporter holds

| Rule | How |
|---|---|
| 0 validator errors and warnings | the validator runs in `src/export/validator.test.ts`; a skinned mesh draws two by design, `NODE_SKINNED_MESH_NON_ROOT` and `NODE_SKINNED_MESH_LOCAL_TRANSFORMS` |
| Y up, metres, front +Z, left +X | one root quaternion `[-0.5, -0.5, -0.5, 0.5]`; rotation only, no scale ([ADR 009](../decisions/009-gltf-front-axis.md)) |
| Small buffers from core glTF | u16 indices up to 65 534 vertices, `COLOR_0` as normalised u16, shared animation time accessors |
| `COLOR_0` is linear and multiplies base colour | hex colours convert at the source |
| `TANGENT` only with a normal map bound | otherwise the importer runs MikkTSpace |
| Loops have no seam | a 4 s `run` clip, every motion rounded to whole cycles; keys under 180° apart; last key = first key |
| Viewers that autoplay clip 0 stay still | `rest` comes before `run` |
| Provenance in the file | `asset.generator` with the version, `asset.copyright`, an XMP packet (`KHR_xmp_json_ld`, never required) |
| Colliders render only where you ask | none by default; `--physics` shapes are invisible everywhere; `--profile unreal\|godot` adds meshes under the engine's own names, which other viewers draw: hide nodes with `extras.ts23d.collider` |

## Rules a recipe must hold

- **Pivots at every LOD.** Game code binds to `wheel_l_0` at any distance: keep the group at LOD2 even when its mesh is gone (`lodPivots` checks it, not a default gate).
- **No accidental Godot hints.** A name ending in `_col`, `_colonly`, `_convcol`, `_convcolonly`, `_noimp`, `_occ`, `_occonly`, `_navmesh`, `_vehicle`, `_wheel` or `_rigid` is
  acted on and stripped ([docs](https://docs.godotengine.org/en/stable/tutorials/assets_pipeline/importing_3d_scenes/node_type_customization.html)). `wheel_l_0` is safe, `spare_wheel` is not. No gate checks this.
- **Godot loops a clip only when its name starts or ends with `loop` or `cycle`.** `run` imports as non-looping: set the loop flag on import, or name your own clips `walk_loop`.

<a id="c-per-engine-import-table"></a>

## Per-engine import table

"glTF" below means the engine's default glTF importer, as of 2026-10.

| | **Unity (glTFast 6.x)** | **Unreal 5 (Interchange glTF)** | **Godot 4** | **three.js (GLTFLoader)** | **Babylon.js** |
|---|---|---|---|---|---|
| Importer | glTFast is Unity's glTF package. Unity has no built-in glTF importer ([glTFast manual](https://docs.unity3d.com/Packages/com.unity.cloud.gltfast@6.14/manual/index.html)) | Interchange is the default for glTF static meshes ([format support](https://dev.epicgames.com/documentation/en-us/unreal-engine/gltf-file-format-support-in-unreal-engine)) | Built-in `GLTFDocument` | `GLTFLoader` | `@babylonjs/loaders` |
| Naming | Node names become GameObject names. Mesh name becomes the asset name | Mesh name becomes the Static Mesh asset name. Interchange has renamed collision meshes in the past ([UE-248981](https://issues.unrealengine.com/issue/UE-248981), fixed May 2025) | Node names are kept. Suffix hints are stripped and acted on (`-col`, `-noimp`, …), with `-`, `$` or `_` and case-insensitive ([docs](https://docs.godotengine.org/en/stable/tutorials/assets_pipeline/importing_3d_scenes/node_type_customization.html)) | `Object3D.name` = node name (sanitised) | `TransformNode.name` = node name |
| Collision | None imported. Add colliders in-engine | Prefixes `UBX_` box, `UCP_` capsule, `USP_` sphere, `UCX_` convex, matched to the unprefixed mesh name (`UCX_body`, `UCX_body_01`) ([Interchange Generic Mesh Pipeline](https://api.unrealengine.com/INT/PythonAPI/class/InterchangeGenericMeshPipeline.html), [FBX pipeline](https://dev.epicgames.com/documentation/en-us/unreal-engine/fbx-static-mesh-pipeline-in-unreal-engine)). **glTF path unverified:** test-import a fixture | `-col` adds a trimesh body, `-convcol` a convex one; `-colonly` and `-convcolonly` replace the mesh with a collider; `-rigid` makes a RigidBody3D. `OMI_physics_body`/`OMI_physics_shape` are the import extensions it declares. `KHR_physics_rigid_bodies` / `KHR_collision_shapes` appear only in its JSON-pointer mapping so far ([physics ext source](https://github.com/godotengine/godot/blob/master/modules/gltf/extensions/physics/gltf_document_extension_physics.cpp)) | None | None (no physics import) |
| LOD | MSFT_lod is listed "not investigated", so only LOD0 loads ([features](https://github.com/Unity-Technologies/com.unity.cloud.gltfast/blob/main/Packages/com.unity.cloud.gltfast/Documentation~/features.md)). Unity's `_LOD0` naming applies to the model importer (FBX), not glTFast ([manual](https://docs.unity3d.com/Manual/importing-lod-meshes.html)) | No glTF LOD import found. Import LOD1/2 files into LOD slots, or auto-generate them | Ignores MSFT_lod (not in the supported set). Generates its own LODs on import ("Generate LODs", [import configuration](https://docs.godotengine.org/en/stable/tutorials/assets_pipeline/importing_3d_scenes/import_configuration.html)). Use [visibility ranges](https://docs.godotengine.org/en/stable/tutorials/3d/visibility_ranges.html) for hand LODs | MSFT_lod not supported ([GLTFLoader docs](https://threejs.org/docs/pages/GLTFLoader.html)). Build `THREE.LOD` from the per-LOD files | **MSFT_lod supported** with progressive loading and `maxLODsToLoad` ([source](https://github.com/BabylonJS/Babylon.js/blob/master/packages/dev/loaders/src/glTF/2.0/Extensions/MSFT_lod.pure.ts)) |
| Animation | Legacy Animation ✅, Mecanim partial (clips not assigned), Playables ⛔ ([features](https://github.com/Unity-Technologies/com.unity.cloud.gltfast/blob/main/Packages/com.unity.cloud.gltfast/Documentation~/features.md)) | Imports node animation as Level Sequence or anim assets (verify on fixture) | AnimationPlayer. A clip loops only if its name starts or ends with `loop`/`cycle` ([source](https://github.com/godotengine/godot/blob/master/modules/gltf/gltf_document.cpp)) | `gltf.animations` holds `AnimationClip`s; no autoplay | Autoplays the **first** clip by default (`animationStartMode = FIRST`) |
| Quantization / meshopt / Draco | ✅ / ✅ (needs package) / ✅ (needs package) | Exporter supports quantization; import support for the three is undocumented | ⛔ / ⛔ / ⛔: the file **fails to import** if they are required | ✅ / ✅ (`setMeshoptDecoder`; `KHR_meshopt_compression` also built in) / ✅ (`setDRACOLoader`) | ✅ / ✅ / ✅ |
| KTX2 basisu | ✅ (KTX package) | Undocumented | ✅ (`gltf_document_extension_texture_ktx`) | ✅ (`setKTX2Loader`) | ✅ |
| GPU instancing | ✅ (no custom `_ID` attrs) | Undocumented | ⛔ (not in supported set) | ✅ (`InstancedMesh`) | ✅ |
| Emissive strength | ⛔ (blank in features table) | Undocumented | ✅ | ✅ | ✅ |
| `extras` | Kept in the glTFast API; not on components | Interchange metadata (verify) | `GLTFNode` metadata (opt-in) | `userData` | `metadata` (`ExtrasAsMetadata`) |

**Consequence:** the GLB lists no required extension, so every row can open it. Where the table says "undocumented" or "verify", import a test file before relying on it.

## Hierarchy

The GLB node of a part sits where QA and the renderer measured it (`worldTransforms` of the compiled asset).

| Rule | Where |
|---|---|
| Pivots (groups, moving parts, emitters, sockets) become nodes; static meshed parts merge into their nearest pivot ancestor, or into the root mesh `body` (`ROOT_PART`) | `merge-pivots.ts` |
| A pivot whose parent is a static part that merged away is re-parented to its nearest surviving pivot ancestor (or the root), with `at` / `yaw` re-expressed from world transforms. Example: `wheel` at `[1,0,0]` under a static `hull` at `[0,0,1]` yawed 90° exports at `[0,1,1]` with yaw 90° under the root | `merge-pivots.ts` |
| The rest yaw of a moving node survives its clip: rotation keys are yaw ∘ motion and translation offsets turn by the yaw, because `axis` and `offset` are in the part's own frame (as QA's `clashes` reads them) | `motion.ts` |
| Every channel samples core `motionPose`, the function QA and `assertFollows` read: a crank writes translation + rotation channels, orbit / piston translation; 48 LINEAR keys per cycle keep a 0.3 m crank circle within 0.7 mm between keys, and rates round to whole cycles so a rod and its wheel stay locked | `motion.ts`, `core/motion-pose.ts` |
| A `parent` name with no node is `T3D_PART_UNKNOWN` (an internal merge bug), never a node hung off the root | `hierarchy.ts` |
| Every exported pivot of `sound_demo`, `joint_demo`, `t34` matches `worldTransforms` | `pivots-glb.test.ts` |

## Compression and instancing: when to use

| Extension | Use when | Do not use when |
|---|---|---|
| `KHR_mesh_quantization`, `EXT_meshopt_compression` | web, Unity, Babylon: run the optional `meshopt` tool task (gltfpack) on the built GLB | Godot: it must be required, so the import fails |
| `KHR_draco_mesh_compression` | a target has no meshopt | otherwise: geometry only, slower to decode |
| `KHR_texture_basisu` (KTX2) | GPU memory matters: UASTC for normal and ORM, ETC1S for albedo ([guide](https://github.com/KhronosGroup/3D-Formats-Guidelines/blob/main/KTXArtistGuide.md)), through the `ktx2` tool task | as the only texture source in a file for every engine |
| `EXT_mesh_gpu_instancing` | about 16 or more copies of one mesh: `toInstancedGlb` | Godot: it has no support, and there is no fallback |
| `MSFT_lod` | loaders without it show LOD0. `bun run t3d build` writes `<asset>.glb` this way | Godot 4.0 to 4.4: it shows all three LODs at once, so import `lod0.glb` there ([details](gltf-capabilities.md)) |

Not built: sharing one `meshes[]` entry between identical parts (each moving part writes its own), a compressed export profile.
