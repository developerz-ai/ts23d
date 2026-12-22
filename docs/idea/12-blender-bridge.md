# 12 — Blender and other tools, as cached inputs

**ts23d never needs Blender. When a recipe wants what only a tool can do, the tool runs once, by command, and its output is committed and hashed like a model's
output** ([ADR 014](../decisions/014-neural-outputs-are-cached-inputs.md)). No tool runs inside a build, a test or CI.

| You want to | Read |
|---|---|
| Finish an image-to-3D or scanned mesh | [blender-artist](../../.claude/skills/blender-artist/SKILL.md), then the [model tier](../guides/model-tier.md) |
| Look up a step's fields, defaults and gates | [examples/blender/README.md](../../examples/blender/README.md) |
| Install or check the tools | [below](#installing-the-tools-and-models); `bun run t3d doctor` lists what is missing, with a fix per line |
| Know what was tested and rejected | [blender-leverage](../research/blender-leverage.md), [blender-organic-workflows](../research/blender-organic-workflows.md) |

## Tool tasks

| Task | Tool (licence) | Adapter | Output |
|---|---|---|---|
| `blender` | an ordered step program on a mesh | `blenderAdapter()` | GLB with `lod0..2`, maps, skin + a JSON report |
| `cloth` | Blender cloth drape | `blenderAdapter()` | draped garment GLB |
| `rig` with `template: 'human'` | Rigify | `blenderAdapter()` | skinned GLB + control JSON |
| `fracture` | Voronoi cells + rigid-body settle | `blenderAdapter()` | GLB of `piece_000…` + volumes |
| `groom` | hair curves → cards | `blenderAdapter()` | cards GLB |
| `cad` | build123d or FreeCAD ([25](25-cad-tier.md)) | `cadAdapter()`, `freecadAdapter()` | one tessellation per LOD |
| `engine-check` | Godot 4.2+ headless (MIT) | `godotAdapter()` | what the engine imported |
| `ktx2` | basisu (Apache-2.0) | `basisuAdapter()` | `.ktx2` |
| `meshopt` | gltfpack (MIT) | `gltfpackAdapter()` | compressed or simplified GLB |

## Installing the tools and models

`bun run t3d setup <profile>` (`--dry-run` prints the plan) runs on Linux and WSL2 and needs a clone of the repository: the npm package does not carry the
installer. From an installed project, clone it once and `export TS23D_SERVER_DIR=<clone>/examples/neural-server`.

| Profile | Needs | Disk | Installs |
|---|---|---|---|
| `tools` | no GPU; a C++ compiler for basisu | 3 GB | bpy (Blender as a module), build123d, Godot headless, basisu, gltfpack, Material Maker |
| `gpu-min` | NVIDIA, 8 GB, driver 550 | 30 GB | TRELLIS.2 GGUF through ComfyUI, DINOv2 scoring; not tested end to end |
| `gpu-full` | NVIDIA, 24 GB, driver 550 | 80 GB | Pixal3D, TRELLIS.2, DINOv2; optional and untested: video-motion, UniRig, UniMate, HairDeck |

- Everything lands in `$TS23D_HOME` (default `~/.ts23d`), model weights in `$HF_HOME` (default `~/.ts23d/hf`). No sudo; uninstall = delete the folder. A re-run
  skips what is there and resumes what was interrupted. Versions are pinned in `examples/neural-server/profiles/install-*.toml`.
- A GPU profile writes a `t3d.config.ts` for the local server when the project has none. `bun run t3d server start` runs it on 127.0.0.1:8190 (also `status`, `stop`).
- `HF_TOKEN` is read from the shell, never stored. Gated models are listed with their licence page: accept the terms there first.
- FreeCAD is not installed by setup: [examples/cad](../../examples/cad/README.md).

## The step program

```ts
import { type Armature, blenderProgram, skeletonJson } from '@developerz.ai/ts23d';

export const program = blenderProgram([ // checks the order, fills defaults, returns canonical JSON bytes
  { op: 'clean' },
  { op: 'retopo', triangles: 30000, focus: [{ at: [0.62, 0, 1.02], r: 0.2, weight: 3 }] },
  { op: 'uv' },
  { op: 'bake', maps: ['albedo', 'normal', 'ao'] },
  { op: 'bind' },
  { op: 'lods', triangles: [10000, 2500] },
  { op: 'export', normalSize: 1024 },
]);
export const bones = (armature: Armature): Uint8Array => skeletonJson(armature);
```

Every step is gated (finite mesh, no size jump, plus its own measures) and every message names the step, the measure and a fix.

## Rules the design rests on

- **The key holds the tool.** Tool version and script hash are in the cache key and in `record.json`: an upgrade is a miss, never a silent change.
- **Never in the gate.** A fresh clone builds from committed outputs with no Blender installed.
- **Failures are `T3D_NEURAL_FAILED`** with the script's error and the last 40 lines of stderr; a missing tool's fix names `bun run t3d setup tools`.
- **Two ways to run Blender, one script set:** the app with `-b --factory-startup -noaudio -t 1`, or the `bpy` module. Versions 4.5 LTS, 5.2 LTS, 5.3.
- **Licence.** The Python scripts call `bpy`, so they are GPL-2.0-or-later and stay out of the npm package; what Blender makes is yours.
- **Data-level only.** Modifiers, remesh, bake and bone heat are wrapped. Viewport brushes are not (they crash headless and depend on thread count): use the `stroke`
  step or ts23d's own [strokes and stamps](10-sculpting.md). Nor are Blender MCP servers: they drive a live window, which nobody can replay.

`bun scripts/vdm-from-blender.ts <library.blend> <out>` extracts displacement brushes into stamps with their licence recorded (this repository).

Not built: Cycles renders of an asset, FBX / OBJ / USD conversion.
