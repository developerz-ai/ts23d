# 08 — Neural adapters

**Optional. Any model, through an adapter. Outputs are committed inputs to the build, cached by content hash and validated before use; no build, test or CI run calls a model.**
To build an animal or a person, follow the [model tier](../guides/model-tier.md); this page is the reference for tasks, adapters and the cache. Source: `src/neural/`. Decisions:
[ADR 014](../decisions/014-neural-outputs-are-cached-inputs.md) (outputs are cached inputs), [ADR 015](../decisions/015-models-by-adapter.md) (models are your choice; licences are
recorded, not gated).

## Entry points

| Entry point | Notes |
|---|---|
| `NeuralAdapter`, `runJob`, `jobKey` | The contract and the one way a job reaches a model (`adapter.ts`) |
| `httpAdapter` / `http(url, model)` | `t3d-neural/1` wire protocol, below |
| `comfyAdapter` | Your ComfyUI workflow (API format) for `image` / `texture`; no input upload yet |
| `openaiImageAdapter` / `openaiImage(url, model)` | Any OpenAI-compatible `/v1/images/generations` for `image`; pass `paid: true` for a billed endpoint so `bun run t3d neural run` asks for `--yes-spend` |
| `kubeezAdapter({ apiKey, keyRouter?, model?, baseUrl?, resolution? })` | kubeez.com (partner, disclosed below) for `image`, text-to-image or image-to-image; for users without a GPU |
| `meshyAdapter({ apiKey })` | Hosted Meshy for `mesh`, `texture`, `rig` and its clips; paid, priced before every run. A task's id waits in `$TS23D_HOME/meshy/pending/` until its result is kept, so a rerun within the 3 days Meshy keeps the files fetches the paid result instead of buying it again ([facts](../research/meshy.md)) |
| `rodinAdapter({ confirmUpload, apiKey? })` | One PNG to a PBR GLB on Hyper3D. [Setup and limits](../guides/model-tier.md#rodin). The CLI requires `--yes-spend` because there is no price estimate |
| `mockAdapter` | Deterministic fake for every task: tests, demos, CI |
| `neuralCache`, `provideNeural`, `providedNeural` | The per-recipe committed cache (`recipe-cache.ts`) |
| `bun run t3d neural run` / `bun run t3d neural ls` | Fill the cache; list configured models (`src/cli/neural-cmd.ts`) |
| `localGenerator` | Thin wrapper over the `mesh` task on a `t3d-neural/1` server |
| `refine`, `bun run t3d finish --model http`, `neuralFinish` | `neuralFinish(adapter)` runs a finish as one `image` job per view |
| `ctx.neural(task, req)` in recipes | Reads the provided recipe cache (`provideNeural` serves it): hit → validated bytes, miss → `null`, the CPU path; `recipes/wolf_hybrid` is the demo |
| `importGlb` | [21-import](21-import.md) |

## Tasks

`NEURAL_TASKS` in `src/core/neural-task.ts`: `image`, `mesh`, `texture`, `rig`, `motion`, `hair`, `score`, plus the tool tasks ([12](12-blender-bridge.md): `cloth`, `fracture`, `engine-check`, `ktx2`, `meshopt`, `groom`, `blender`). Every request carries `seed` and optional `params`; inputs (images, meshes, skeletons) are named by sha256, the bytes travel beside the request. Every output is bytes + mime.

| Task | Validation before use (`T3D_NEURAL_OUTPUT_INVALID`) |
|---|---|
| `image` | PNG decodes, at the asked `width × height` |
| `texture` | PNG decodes, `size × size` |
| `mesh` | GLB parses, finite positions, at least one triangle, ≤ `maxTriangles` |
| `rig` | GLB with a skin, or JSON |
| `motion`, `hair` | GLB or JSON that parses |
| `score` | Score in 0..10, JSON / PNG outputs |
| `blender` | Tool task: a step program (`blenderProgram`, [12](12-blender-bridge.md)) on a `mesh` GLB, optional `skeleton`. Output 0 is a GLB with a mesh node `lod0` (triangles, finite, LOD0 alone ≤ `maxTriangles`), output 1 the JSON report |

`mesh` also takes `images` (more views for multi-image models) and `pose` (`'a-pose'` / `'t-pose'`); `rig` takes `height` (m) and `clips` (adapter-specific action names). Every field enters the cache key. Adapters may reject unsupported fields. [Rodin](../guides/model-tier.md#rodin) accepts one PNG, a seed and an optional triangle cap. It rejects extra views, prompts, poses and custom params before upload.

## Adapters

```ts
import type { NeuralJob, NeuralModelInfo, NeuralRun, NeuralTask } from '@developerz.ai/ts23d';

interface NeuralAdapter {
  readonly id: string;                            // 'http:http://gpu:8190', 'comfy:…', 'mock'
  readonly tasks: readonly NeuralTask[];
  models(): Promise<readonly NeuralModelInfo[]>;  // { id, task, licence, weightsSha256?, vramGb? }
  run<T extends NeuralTask>(job: NeuralJob<T>): Promise<NeuralRun<T>>; // { result, model, server? }
  readonly paid?: boolean;                        // a billed service: bun run t3d neural run prices every job
  estimate?(job: Pick<NeuralJob, 'task' | 'request' | 'model'>): number | Promise<number>; // credits; NaN → needs --yes-spend, also without `paid`
  readonly resume?: {                             // fetches what an earlier run paid for and could not keep
    held(job: NeuralJob): boolean | Promise<boolean>; // true: priced at 0 and sent to the `run` below, never to the one above
    run<T extends NeuralTask>(job: NeuralJob<T>): Promise<NeuralRun<T>>; // fetch it or throw; never buy
  };
  balance?(): Promise<{ readonly balance: number }>;
}
```

Write your own in a few lines: map the request to your server, return outputs as bytes + mime. `runJob(adapter, job)` checks the inputs against their bytes, runs it and validates every output.

`resume` is for a service that lets you fetch a paid result again. `resume.run` fetches the result that is waiting, or throws: another run may have fetched it since the job was priced, and a new one would be bought unpriced. Without `resume` a paid job is priced by `estimate` like a new one, also when it was paid for before; without a price (no `estimate`, or not a finite number from 0 up) it needs `--yes-spend`. A job with `resumeOnly: true`, the flag of an earlier version, is refused (`T3D_NEURAL_FAILED`) before anything is sent: call `adapter.resume.run(job)` instead.

### `t3d-neural/1` (http adapter)

| Call | Body / reply |
|---|---|
| `GET /v1/models` | `[{ id, task, licence, weightsSha256?, vramGb? }]` |
| `POST /v1/jobs` | `{ contract: 't3d-neural/1', task, model, request, inputs: { <sha256>: base64 } }` → `{ id }` |
| `GET /v1/jobs/:id` | `{ status: queued \| running \| done \| failed, error?, server?, outputs?: [{ mime, data: base64 }], score? }` |

Every request has a deadline (`timeoutMs`, 60 s) and a reply cap (`maxBytes`, 64 MB, checked on `content-length` and on the body); the whole job, from its `POST` on, has its own deadline (`jobTimeoutMs`, 30 min): HTTP 429 is waited out until then, polls and result downloads end with it, and nothing is sent after it. A submission already under way is not cut short: it ends by its own `timeoutMs`, because nobody could tell whether a job given up half way was accepted, and billed. A redirect is an error, never followed: the job and your key go to the configured address only. Replies must be `application/json`. HTTP errors, failed jobs and timeouts are `T3D_NEURAL_FAILED` with a fix; a reply of the wrong type, size or mime is `T3D_NEURAL_OUTPUT_INVALID`.

## Configure: `t3d.config.ts`

```ts
import { defineConfig, http, openaiImage } from '@developerz.ai/ts23d';

const key = process.env['IMAGE_KEY'] ?? '';

export const config = defineConfig({
  neural: {
    mesh: http('http://gpu:8190', 'pixal3d'),
    image: openaiImage('http://127.0.0.1:8080', 'sdxl', { headers: { authorization: `Bearer ${key}` } }),
  },
  requireNeural: false,
});
```

Keys go in `headers`; the library never reads the environment. The headers are copied when the adapter is made and need `https` (or this machine). The value of every header you set counts as a credential, whatever its name, but for the plain ones (`accept*`, `cache-control`, `connection`, `content-*`, `origin`, `pragma`, `user-agent`). When a server repeats one, in any field or header of a reply, it is blanked out of messages, model listings and records; one shorter than 8 characters cannot be blanked, so the server's whole text is withheld. An id that is a credential, or has a long one in it, is refused; so is an output file with a long one in it.

## Paid jobs: one `TS23D_HOME` per machine

A paid job (Meshy, Kubeez, Rodin) is bought once: its marker is written before the request is sent, and the
id the service answers replaces it. Both wait in `$TS23D_HOME/<service>/pending/<request hash>/`
(default `~/.ts23d`), a directory whose one file holds the id, until the result is kept.

| Answer to the request | Marker |
|---|---|
| Rodin HTTP 201 with a recognised submission refusal (for example, `API_INSUFFICIENT_FUNDS`) and no task identifiers | Cleared so the user can correct the problem and retry. A lost reply or an ambiguous error keeps the marker. |
| A clear refusal (400, 401, 402, 403, 404, 422, 429, …), or never sent | Cleared: nothing was made |
| A redirect, 408, 409, 5xx, a lost reply, a reply without a usable id | Stays: the job may exist and be billed. For Meshy the newest tasks are listed. A task that echoes all that names the request is adopted. One made from an upload echoes too little, so you decide: write the task's id into the file, or delete the directory to pay for a new one. With no newer task listed, a new one is created 10 minutes after the lost request (our estimate: Meshy does not say how soon a task is listed). For Kubeez and Rodin you always decide |

Runs that fill the same `neural/` folder take turns through a lock in that folder, whatever their
home. A note beside it names the home that holds a job whose result is not saved yet: a run with
another home is refused instead of buying it again. Agents in different checkouts share only the
markers: give all of them on one machine the same `TS23D_HOME`, or the same request can be bought
twice.

## The cache (ADR 014)

```
recipes/<name>/neural/<key>/output-0.png
                           local-0.glb   a local output: git-ignored, on the machine that made it
                           record.json   model, licence, weights hash, adapter, server, request, output hashes
```

| Rule | |
|---|---|
| Job key | sha256 of canonical JSON `{contract, task, model, weightsSha256, request}`: sorted keys, floats rounded to 1e-6. Changes with seed, model, weights, params, inputs |
| Lookup in a build | By request (`requestKey`), optionally pinned to a model; lowest key wins when several models answered |
| Cap | 12 MB of committed outputs per recipe; `fill` and this repo's recipes gate refuse past it (`T3D_NEURAL_FAILED`). Local outputs do not count |
| Hit | No GPU, no network. Files and record are re-hashed and re-validated on load |
| Miss | `{ fallback: true }` + a `T3D_NEURAL_MISSING` notice naming `bun run t3d neural run`; the recipe takes its CPU path. An ask with `required: true` (a model-first asset with no CPU build) is a `T3D_NEURAL_MISSING` error in a build instead; `bun run t3d neural run` still lists it as a request to fill |
| `--require-neural` | A miss is an error |
| Fill | `bun run t3d neural run <recipe.ts>`: compiles LOD 0-2, collects the misses, runs each through the task's configured adapter, writes the key directory |
| Licence | Recorded in `record.json` and the credits, never gated for your builds. This repository's recipes gate refuses committed outputs whose licence does not allow publishing (`publishable`, ADR 015) |

### Local outputs (too big to commit)

A chain is concept `image` (≈ 1 MB) → raw `mesh` (70–106 MB at 1 M faces) → `blender` steps
(≈ 8 MB, what the build uses). The raw mesh only feeds the next request, so the recipe keeps it
local:

```ts
import type { BuildContext, NeuralRequest } from '@developerz.ai/ts23d';

type Inputs = ReadonlyMap<string, Uint8Array>;
type Steps = Omit<NeuralRequest<'blender'>, 'mesh'>;

export function surface(ctx: BuildContext, ask: NeuralRequest<'mesh'>, inputs: Inputs, steps: Steps) {
  const raw = ctx.neural('mesh', ask, { inputs, keep: 'local' })?.outputs[0];
  if (!raw?.sha256) return null;
  return ctx.neural('blender', { ...steps, mesh: { sha256: raw.sha256, mime: raw.mime } }, {
    inputs: new Map([[raw.sha256, raw.bytes]]),
  });
}
```

| Rule | |
|---|---|
| `keep: 'local'` | Storage policy of the ask, never part of the key. `bun run t3d neural run` writes the outputs as `<key>/local-<i>.<ext>`, marks them `"local": true` in `record.json` (sha256 and byte length still committed) and writes `neural/.gitignore` (`*/local-*`); this repo also ignores `recipes/*/neural/*/local-*` |
| Every served output | Carries `sha256`: name the next request's input by it, never by hashing `bytes` |
| A build | Never reads a local file, on any machine: the hit's output is `{ bytes: empty, mime, sha256, absent: true }`. Only `bun run t3d neural run` reads the bytes, to send them on. A consumer that needs bytes checks `absent` |
| Fresh clone | Record present, file absent → still a hit, so the chain reaches the committed downstream output: all hits, nothing sent |
| Downstream miss without the file | Not sent (no bytes): `T3D_NEURAL_MISSING` "input … is a local output not on this machine"; re-run the upstream request there, or copy its `local-*` file |
| Gate | A local file may be missing; present, its sha256 must match; it must not be tracked by git; a missing committed output still fails |
| Big replies | `httpAdapter` refuses replies over 64 MB by default; raise it per adapter for raw meshes: `http(url, model, { maxBytes: 256 * 1024 * 1024 })` |

`bun run t3d finish` caches in the gitignored `.ts23d/finish/`, not in the recipe.

## Hybrid recipes (code skeleton, model surface)

Code owns skeleton, measures, rig, LODs and QA; a model may supply the surface, texture, motion,
hair or concept images. Prompts, seeds and models are TypeScript in the recipe folder
(`concept.ts`, `surface.ts`); outputs come from the committed cache, so a build never calls a model.

| Piece | Where | Does |
|---|---|---|
| `ctx.neural(task, req, { model, inputs, keep })` | core/neural-ctx.ts | cached result or `null` |
| `meshBrick` / `meshField` / `meshDetail` / `displaceMesh` | primitives/sculpt-mesh-*.ts | mesh → int16 brick SDF (winding-number sign, Lipschitz-clamped) → sculpt edit, or its high-pass as relief |
| `similarityFit` / `fitToSurface` | primitives/similarity-fit.ts | landmark or trimmed-ICP similarity onto the code body |
| `closestColour` / `projectViews` / `highPassOver` / `delight` | finish/neural-texture.ts | model texture or 12-view projection → high-pass over the recipe colours |
| `cropPart` / `splitParts` | finish/split-parts.ts | concept cropped per part (part masks) → mesh per part → fitted into its box → blended fields |
| `neuralMotionClip` / `hairRig` | kinds/neural-motion.ts, neural-hair.ts | motion JSON → whole-cycle, foot-locked clip; hair cards → spring chains |
| `bun run t3d concept` | cli/concept-cmd.ts | CPU silhouette sheet + `concept.ts`; fills its image requests with an `image` adapter |
| `refFromConcept` | qa/ref-from-concept.ts | turnaround → ref.json for invented assets |

A `mesh` request's PNG passes the input-image rules (render/input-image.ts) before `bun run t3d neural
run` sends it: an image our cache generated fails hard, a user's image gets a notice.

## Models worth wrapping

Facts from [landscape.md](../landscape.md). Check each licence yourself before shipping outputs.

| Model | Input | Licence | GPU | Note |
|---|---|---|---|---|
| TRELLIS.2 (Microsoft) | Single image | MIT | ≥ 24 GB, tested on A100/H100 | PBR GLB; can texture an existing mesh |
| Hunyuan3D 2.1 (Tencent) | Image, multi-view | Tencent community licence: excludes EU/UK/South Korea, terms above 1M MAU, no training other models on outputs | ~29 GB shape + texture | Read the licence before relying on it |
| SF3D / SPAR3D (Stability) | Single image 512² | Stability Community Licence: free under $1M revenue | See model card | UV-unwrapped, delighted textures; SPAR3D adds point-cloud editing |

## No GPU: kubeez.com

**Disclosure: ts23d works with [kubeez.com](https://kubeez.com) as a partner.** It is one hosted option for the `image` task; every other adapter works the same way, and nothing in ts23d requires it.

**`rodinAdapter` was contributed by the Hyper3D Rodin team** ([#111](https://github.com/developerz-ai/ts23d/pull/111)). It is one hosted option for `mesh`. Its tests run offline; we have not made a live call with it.

```ts
import { defineConfig, kubeezAdapter } from '@developerz.ai/ts23d';
export const config = defineConfig({
  neural: { image: kubeezAdapter({ apiKey: process.env['KUBEEZ_API_KEY'] }) },
});
```

| Step | API (`https://api.kubeez.com/v1`, header `X-API-Key: sk_live_…`) |
|---|---|
| Models (`bun run t3d neural ls`, with cost) | `GET /models?model_type=image` → `models[].model_id`, `cost_per_generation` |
| Source images (image-to-image) | Each `control` input → `POST /upload/media` (multipart `file`) → `urls[0]` → `source_media_urls` |
| Generate | `POST /generate/media` `{ prompt, model, generation_type, aspect_ratio, seed, output_format: 'png', negative_prompt?, resolution? }` → `generation_id` |
| Poll | `GET /generate/media/{id}` until `completed` with every `outputs[].url` set (the CDN can lag: keep polling) or `failed` |
| Download | Each URL, **without** the API key (another host); the PNG is centre-cropped to the asked aspect and resampled to `width × height` (`png-fit.ts`) |

Kubeez is a paid adapter: `bun run t3d neural run` prices each job at the model's `cost_per_generation` and needs `--yes-spend` above 50 credits, or for a model that lists no cost. HTTP 429 backs off (doubling, or the server's `Retry-After` when longer, within the job deadline); 401/402/403 are `T3D_NEURAL_FAILED` with a fix (403: the key needs the `generate:media` scope). The key is the caller's: the library never reads the environment, and the key never reaches `record.json`, the cache, logs or errors. Records carry licence `own` and `terms: https://kubeez.com/legal/terms` (Kubeez terms: you retain the rights to outputs generated using your prompts, subject to third-party rights). Seeds pass through; determinism comes from the committed cache, as for any model.

**Leased keys (As of 2026-12).** With no `apiKey`, `keyRouter: { url, key, pool? }` leases a key from a [multi-ai-router](https://github.com/developerz-ai/multi-ai-router) key pool (`POST /v1/leases`, pool default `kubeez`; `key-lease.ts`, `leased-fetch.ts`). `apiKey` wins when both are set.

| Rule | Behaviour |
|---|---|
| Cache | One lease per account, reused until 60 s before its `expiresAt`; concurrent acquisitions for the same account share one request; `release()` returns them all |
| Spent key | Kubeez 402 or 400 `insufficient_credits` → report `exhausted`; 401 → `invalid`; 429 → `rate_limited` (with `Retry-After`, seconds or an HTTP date); then lease again and send the request once more, reporting that reply too when refused. One swap per request attempt: a 429 that survives it still goes back to the wire's 429 backoff, within the job deadline |
| Polling | Uploads and the generate call go out unpinned; every poll of that generation is pinned to the account that created it (`accountId` on the lease request). A pinned 429 is neither reported nor swapped: the wire backs off on the same key, so a paid generation is not lost to a cooling account |
| Router refusal | 402 (every key out of credit), 429 (all cooling, `Retry-After`), 403 (key not scoped to the pool), 404 (unknown pool), 409 → `T3D_NEURAL_FAILED` with the router's fix, kept through the wire layer |
| Transport | The router URL and, in leased mode, `baseUrl` must be https (plain http only to localhost, 127.x, [::1]) with no user name or password (`credential-url.ts`, shared with `bun run t3d doctor`); router and leased Kubeez requests refuse redirects, so no key is forwarded to another origin; the request's abort signal also aborts its lease call (router timeout 30 s); a lease body or a 400 body over 64 KiB is not used |
| Base URL | The lease's `baseUrl` is ignored: `baseUrl` stays the Kubeez endpoint |
| Secrets | The credential and the router key go only into request headers, never into errors, records or the cache; a transport failure's own text is dropped from router errors |

## Non-goals

- Bundling model weights or a Python runtime. Adapters speak HTTP to a server you run.
- Running a model inside `bun run t3d build`: outputs are inputs, filled explicitly.
- Hosted inference billed through ts23d.
- Making generated meshes the default path for anything recipes already do well.
