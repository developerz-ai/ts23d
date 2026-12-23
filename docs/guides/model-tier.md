# Realistic animals and people: the model tier

**A body sculpted from code primitives does not read as a real animal or person. The surface comes from an image-to-3D model, finished by
Blender steps you write in the recipe; code keeps scale, skeleton, clips, LOD budgets and QA.** This page is the whole chain. Anatomy and
species: [creature-artist](../../.claude/skills/creature-artist/SKILL.md), [character-artist](../../.claude/skills/character-artist/SKILL.md).
What each Blender op is for: [blender-artist](../../.claude/skills/blender-artist/SKILL.md); its fields and gates:
[examples/blender/README.md](../../examples/blender/README.md). Measured on Blender 5.3 and an RTX 3090, 2026-11.

## Pick the tier first, and say it in the recipe README
| You have | Build | Expect |
|---|---|---|
| A local GPU with 24 GB, a Meshy key or [Rodin](#rodin) for a single PNG | this chain | the model's look; the limits below |
| Blender only | `skinBody` or `metaballs` as the first step of a `blender` program | a block-out body |
| Neither | the code creature (`creature()`, `defineCreature`) or the grey mannequin fallback | buildable everywhere, a stand-in |
| A stylised creature, a bust, a rock | code (`sculpt`, `creature()`, `head`) | what code does well |

## The chain
```
image → mesh (kept local) → [rig] → Blender steps → importModel → one skinned, textured part per LOD
```
Every output is a cached input under `recipes/<name>/neural/<key>/` with `record.json` ([ADR 014](../decisions/014-neural-outputs-are-cached-inputs.md)).
The key hashes the request, so a new concept or seed changes every key after it. A build never calls a model; tests and CI never call
Blender or a model.

| | Quadruped (`modelChain` + `defineModelCreature`) | Humanoid (`riggedChain` + `defineModelCharacter`) |
|---|---|---|
| Mesh | `pixal3d` or `trellis2` locally, Meshy or Rodin | Local or Meshy, `pose: 'a-pose'`, at most 300 000 triangles |
| Skeleton | our sourced plan fitted into the mesh (`modelFit`, `fitSkeleton`) on a ~6 000-triangle Blender proxy; `rig: 'unirig'` adds learned joints | the rigger's own: hosted Meshy `rig` with `height`. Local `unirig` returns a skin and no clips (not run on a humanoid here) |
| Clips | `idle`, `look`, `walk`, `trot` from the creature kind; `drop: ['gallop']` when the skin cannot take it | library clips by name, renamed `idle`, `walk`, `jog` (`run` is reserved for part motions) |
| Bones the plan lacks | `extra` chains: joints along the mesh (`tracePath` finds a spar's centre line), the plan bone each hangs from, a sourced limit per bone, a `motion` clip | none |
| Bind | `bind` (bone heat, voxel proxy fallback) | `bind: { from: 'source' }` keeps the rigger's weights and clips; no `transform` on a rigged source |
| Shipped examples | [`wolf_hybrid`](../../recipes/wolf_hybrid/README.md), [`bear_hybrid`](../../recipes/bear_hybrid/README.md) (plantigrade: `nose: true`, wrist weights), [`dragon_hybrid`](../../recipes/dragon_hybrid/README.md) (`register: 'joints'`, wings as `extra`) | [`ranger`](../../recipes/ranger/README.md) |

A missing output builds the code fallback, or stops with one `T3D_NEURAL_MISSING` when the chain is `required: true`.

## 1. Concept image: the input that decides everything
Bind only the `image` task in `t3d.config.ts`, run `bun run t3d neural run <recipe>`, READ the PNG, re-roll the seed until it is right. Mesh and rig
calls are slow or paid.

| Rule | Why |
|---|---|
| Quadruped: exact side profile, head straight, legs apart, tail clear of the legs | the model invents the far side; a turned head gave a two-headed wolf |
| Biped: front view, A-pose (arms about 26° from vertical), legs apart, empty hands, no cape or loose weapon | anything touching the torso is fused in the mesh |
| Flat, even light on plain light grey; no cast shadow or rim light | light is baked into the albedo |
| One subject, at least 60 % of the frame, not cropped, at least 512 px, sharp | checked before sending (`T3D_NEURAL_INPUT`); `--allow-bad-input` overrides and is recorded |
| Original design | licence and house rule |

## 2. Mesh and rig
Bind `mesh` (and `rig`), then the same command, up to 5 rounds per run, one GPU or Blender job at a time. Declare `keep: 'local'`: raw meshes are
60–100 MB and git-ignored; their sha256 is committed. The CLI requires `--yes-spend` if estimated credits exceed 50 or a paid adapter cannot estimate the cost.
A hosted rigger refuses meshes over 380 000 triangles and anything not humanoid (HTTP 422, not charged), and places hip and ankle by its own template:
list built against sourced segment lengths (Drillis and Contini, ANSUR II) in the recipe README instead of gating them.

### Rodin

For your own single-view mesh request, bind only `mesh` in `t3d.config.ts` after inspecting the cached concept.
This enables uploads for compatible single-PNG mesh requests missing from the cache in this run.
The PNG and API credential go to `https://api.hyper3d.com/api/v2/`. Only use images you may share with Hyper3D.
The shipped recipes have their own model pins and settings. Leave those intact.

```ts
import { defineConfig, rodinAdapter } from '@developerz.ai/ts23d';

export const config = defineConfig({
  neural: {
    mesh: rodinAdapter({
      confirmUpload: true,
      apiKey: process.env['HYPER3D_API_KEY'],
    }),
  },
});
```

- With this binding, an unset or blank variable selects the [public evaluation key](https://github.com/DeemosTech/rodin3d-skills/blob/main/skills/rodin3d-skill/SKILL.md#free-test-key)
  `vibecoding` at request time. Usage and rate limits apply. Availability is not guaranteed.
- Set `HYPER3D_API_KEY` in the environment or your ignored `.env` for a personal key. It takes priority and may spend credits.
  A notice before submission names the mode. If the trial is refused, you can configure a personal key and retry.
  The adapter never switches keys on failure. Check the applicable terms before using or sharing outputs.
- Use one `image` (PNG), a seed from 0 to 65535 and optionally `maxTriangles` (at least 500) with `keep: 'local'`.
  For `modelChain`, start with `surface: { seed: 42 }`. Omit the mesh pin or use `rodin-Gen-2.5-Low`.
  Extra views, pose, prompts and provider-specific params are unsupported. The [API](https://docs.hyper3d.ai/en/api-specification/rodin-gen2-5)
  receives the requested target up to the tier limit of 1,000,000 triangles. Validation applies your original cap to the GLB.
  The adapter tries `_pbr.glb` links first. On HTTP 401, 403, 404 or 410 it tries the next distinct safe GLB
  from the same task. After a PBR link fails, a regular GLB must have an embedded base colour texture.
  If none works, rerun the same request to get the file list again without starting a new generation.
  The adapter downloads only from HTTPS subdomains of `hyper3d.com` on port 443, without redirects or an API key.
  A different storage host or an oversize GLB can prevent import after a charge.
- Run `bun run t3d neural run <recipe> --yes-spend` only after approving the upload and possible charges.
  The CLI requires this flag even for the trial because the price is unknown. Library callers approve directly with `confirmUpload`.
  Remove the binding when finished. Builds use the cache offline.

A timeout does not cancel generation. Keep `$TS23D_HOME/rodin/pending/` private. It stores the task and job IDs,
status token and a key fingerprint until the result is saved. To resume, keep the original key, PNG, seed, triangle cap and other settings.
Changing the image or settings can start another paid task.
If the initial response was lost, verify the job with Hyper3D before clearing its pending entry.
Deleting it allows another upload and charge.

## 3. Blender steps
Typical order: `clean` → `unweb` → `retopo` (`focus` on head and paws or hands) → `uv` → `bake` → `bind` → `isolate` / `weights` → `repose` → `lods` →
`export`. A profile model with bad far legs: `amputate` + `symmetrize` first. A turned head: `repose`, never mirroring.

`bun run t3d blender review <recipe> --out review` renders clay, wire, weights, poses and turnaround sheets. It needs a
`BLENDER_REVIEW = { mesh, steps, skeleton? }` export; a program built from the fit has none, so pass `--mesh <glb> --program <json>` there.
READ the sheets, edit the steps, look again. Then `bun run t3d neural run` once more: only the Blender stage re-runs (free, one to three minutes) and
the build reads that committed output, never the review's.

## 4. Build: what a finding means
| Finding | Means | Do |
|---|---|---|
| `T3D_MODEL_FIT` | mesh not registered to the skeleton (yaw, scale), or a foot's skin ends more than 1 cm off z = 0 | check `modelFit`; re-roll a concept with a raised paw |
| `T3D_MODEL_SKELETON` | a joint outside the mesh, a stretched leg bone, or an undeclared bone in the skin | correct the plan's limbs; declare the chain in `extra` |
| `T3D_MODEL_TEXTURE` | the albedo is blank under the UVs | `uv` before `bake`; check `hitRate` |
| `T3D_MODEL_DOUBLED` | two muzzles, or a leftover far leg | `repose`; `amputate`; drop `symmetric`; re-roll |
| `T3D_SKIN_CROSSED` | paws below the wrist or hock share both sides' weights | cut the mesh (`unweb`, a finer `retopo` voxel); weights alone tear the web |
| `deform` | the skin tears at a joint limit | `weights` by mask, narrower clip limits, `drop` the clip |
| `gait` | a foot's skin dips more than 3 mm under the floor | raise the root by the stated amount (`lift`), or fix the stance |

What the import does for you: `importModel` closes a loop clip that ends one frame short, `riggedBody` folds leaf bones no clip moves, and `bite` and `blink` are dropped on a fused head.

Then `bun run t3d shot` and `bun run t3d hero`: both sample the part's own maps, so baked light, blotches and seams show.

## 5. Budgets and cost
| Item | Quadruped | Humanoid |
|---|---|---|
| Triangles | 30 000 / 10 000 / 2 500–6 000 | 39 000 / 12 000 / 4 000 |
| Textures | `textureSets: { count: 1, size: 2048 }`: albedo 2048, normal and ORM 1024 | same |
| Committed cache | at most 12 MB per recipe | same (ranger 11.09 MB) |
| Concept | `z-image` 1024 px: 39 s warm, 97 s cold | 96 s |
| Mesh | `pixal3d` 165–187 s, 18.5 GB; `trellis2` 264 s, 23 GB | Meshy: 30 credits, about 2.5 min |
| Rig | `unirig` about 60 s | Meshy: 5 credits + 3 per clip, about 4 min |
| Blender | 52–138 s; longer with a paint `script` | 80 s |

## 6. Limits to state in the recipe README
- The head is one fused surface: no jaw, no blink. Fingers are a closed paddle; toes too.
- Fur and hair are sculpted clumps in the normal map, not cards.
- The albedo keeps the generator's light and blotches; `recipes/_lib/creature/texture-paint.ts` de-lights in a `script` step (a band filter, not
  an inverse render).
- Loose clothes are skinned to the legs: a skirt stretches on a high knee.
- GPU outputs differ between runs, and a re-run of a hosted model is a new sample: the committed output is the input.

Not built: finger bones, jaw and blink on a model head, hair cards on it, gallop, per-LOD atlases, AI motion with commercial-use weights.

## 7. Publish
`bun run shots <name>`; the recipe README holds the real numbers (credits, times, cache size, known flaws). It must pass
`bun run verify --only recipes` on a clone with no Blender, GPU or key. The npm package ships no `neural/` folders: clone the repository to
build these recipes.
