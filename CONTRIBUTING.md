# Contributing

**One command sets you up, one command is the gate.** `bun run verify` locally is exactly the `verify` job in CI (`scripts/ci-parity.test.ts` holds them together). Green here means green there, with one exception: the [Python tests](#the-gate) of the model server.

Most contributors are coding agents. These rules are written for them and apply to humans unchanged.

## Setup

```sh
git clone --filter=blob:none https://github.com/developerz-ai/ts23d && cd ts23d   # without the filter: 1 GB of old renders
bun run setup        # checks .bun-version, installs from bun.lock, hooks, and takes over the recipe folders main has proven
```

Bun version: `.bun-version`. Setup warns on a mismatch; CI uses the pinned one.

## The gate

```sh
bun run verify                       # every step: quick ones side by side, then the heavy ones
bun run verify --only lint,test      # the inner loop
bun run verify --changed             # on a branch: only the tests whose imports differ from main
bun run verify --json                # for agents: { ok, failed, results, output }
```

| Step | Checks | Alone |
|---|---|---|
| `lint` | Biome: format + lint; `bun run lint:fix` repairs most of it | `bun run lint` (shows the warnings too) |
| `typecheck` | `tsc --noEmit`, strict + `noUncheckedIndexedAccess` + `exactOptionalPropertyTypes` | `bun run typecheck` |
| `boundaries` | Imports only go down a tier, only through `index.ts` ([architecture](docs/architecture/README.md)) | `bun run boundaries` |
| `determinism` | No `Math.random`, wall clock, `performance.now`, locale formatting in `src/` / `recipes/` | `bun run determinism` |
| `filesize` | No source file over 300 lines | `bun run filesize` |
| `placeholders` | No elided or stubbed code (`// ...`, "rest of the code", "same as above", `TODO: implement`); planned work uses `notImplemented()` | `bun run placeholders` |
| `conventions` | CLAUDE.md rules a script can check: no bare `Error` in `src/`, one asset per recipe folder, no `bunx <tool>` (it runs look-alike npm packages), a header comment per file, every `T3D_*` code in [errors.md](docs/architecture/errors.md), no `simplify` on code-built geometry, vehicle/building recipes declare `real` + `sources` + `measures`, every shipped [defect row](docs/architecture/defect-catalogue.md) names an existing check path | `bun run verify --only conventions` |
| `docs` | Every relative or repository link (Markdown and HTML), path, command, flag, code and import in the docs, skills and README resolves against the code; other sites are not fetched | `bun run verify --only docs` |
| `site` | The gallery builds | `bun run site:build` |
| `open` | Its pages show their models in a real Chrome, without an error (no Chrome: says so and passes) | `bun run site:open [asset…]` |
| `test` | The `test` script in `package.json` (`src`, `scripts`, `examples`, `apps/site/src`, the shared `recipes/_*`), one process per core | `bun run test` |
| `recipes` | Every recipe compiles at 3 LODs, passes QA, builds byte-identically twice, matches the triangle counts in its committed manifest, keeps LOD0's colours at its far LODs, passes its own `*.test.ts`, and compiles and paints its texture sheet as in a visitor's browser: the gallery's worker in Node, without `Buffer`, `process` and `node:` modules, on a 500 KB stack (no Node: a note, and CI does it) | `bun run recipes [name…]` |
| `renders` | The committed `recipes/*/out/` equal a fresh render, byte for byte; a difference leaves before / after / moved images in `renders/stale/` | `bun run renders [name…]` |
| `pack` | Builds `dist/`, packs the tarball, installs it in an empty project, imports every `exports` subpath under Bun and Node, runs `t3d build`, holds the tarball to the size budget in `scripts/pack-budget.ts` | `bun run scripts/pack-smoke.ts` |

The steps are `STEPS` in `scripts/verify.ts`. An unknown `--only` name exits 2.

`recipes` and `renders` re-run only the folders whose code or files changed since they last passed. The key is a hash of the code that actually runs (each recipe bundled and tree-shaken, so a comment, a type or an unrelated kind does not count), the folder's files and the Bun version; builds are deterministic, so the same key means the same result ([`unit-key.ts`](scripts/lib/unit-key.ts)). `bun run verify --fresh` ignores stored passes; CI does so every Sunday.

The model server (`examples/neural-server`) has Python tests of its own, which need [uv](https://docs.astral.sh/uv/) and no GPU, so they are not a step of `bun run verify`. After a change there run `uv run pytest` in that folder (about a minute). CI runs them on every pull request, and `verify` waits for them.

Hooks: pre-commit runs Biome on staged files; pre-push runs only the fast steps (lint, typecheck, boundaries, determinism, filesize, placeholders, conventions, docs); the full gate is CI's `verify` check, spread over jobs.

## Conventions

| Rule | Detail |
|---|---|
| **SRP files** | One job per file, target < 200 lines; 300 is the enforced ceiling. Split by responsibility, re-export from `index.ts` |
| **Named exports only** | No `export default` (Biome `noDefaultExport`) |
| **No `any`** | Biome `noExplicitAny`; no `!` non-null assertions either |
| **Errors** | `throw new Ts23dError('T3D_…', { cause, fix })`. `fix` is an action. New code → add to `ErrorCode` and [errors.md](docs/architecture/errors.md) |
| **Tests next to source** | `foo.ts` → `foo.test.ts` in the same folder. Test files (`src`, `recipes`) are excluded from the package |
| **Determinism** | No `Math.random` (tests make it throw), no `Date`, no `performance.now` in geometry. Use `ctx.rng` / `createRng(seed)` |
| **Header comment** | Every file opens with a comment stating its job |
| **Planned API** | Final signature in a `planned.ts`, body `notImplemented(what, plan?)`. Never a silent stub |
| **Units** | Metres, Z up, +X front ([ADR 004](docs/decisions/004-z-up-metres.md)) |
| **No runtime deps** | `dependencies` stays empty ([ADR 005](docs/decisions/005-zero-runtime-deps.md)) |
| **Docs in the same PR** | API change → the idea doc, [roadmap](docs/plans/roadmap.md) tick, `CHANGELOG.md` under `## [Unreleased]`. One-way-door call → an ADR in `docs/decisions/` |

## Recipes

The pictures and the manifest are committed with the code, and `renders` fails when they show another version. So after every change to a recipe:

```sh
bun run shots <name>              # writes recipes/<name>/out/ and the README's preview; READ sheet.png and hero.png
git add recipes/<name>            # a new recipe's pictures too: `conventions` asks git for them
bun run verify --changed
```

A new recipe starts with `bun run t3d new <name>` and also needs a `critique.json`: the [author-recipe skill](.claude/skills/author-recipe/SKILL.md#critique) says how to score it. If only CI finds a stale render, its `stale-renders-*` artefact holds the fresh files.

## Pull requests

- Conventional titles: `feat(primitives): tiled`, `fix(qa): …`, `docs: …`, `chore: release x.y.z` (reserved for releases, see [PUBLISHING.md](PUBLISHING.md)).
- One concern per PR. Green `verify` before review.
- Guides: [adding a primitive](docs/architecture/adding-a-primitive.md) · [adding a kind](docs/architecture/adding-a-kind.md).

## Licence

Contributions are MIT, like the rest of the repo.
