# CLAUDE.md

`AGENTS.md` is a symlink to this file (npm does not ship the symlink). Installed the package in another project? Go to [the last section](#in-a-project-that-installed-the-package).

**ts23d** (`@developerz.ai/ts23d`, TypeScript to 3D) is a free 3D asset generator that coding agents drive: a TypeScript recipe compiles to a deterministic, game-ready GLB (named pivoted parts, baked motion, 3 LODs, one shared material), QA fails the build, and CPU renders show the agent what it made.

**North star: humans bring ideas, agents ship assets good enough to use as-is.** No human polish step. Every judgement an artist makes (references, proportions, build quality, "does it look right") must be a check the agent can run: a measurable definition, a DSL word and a check ([16-art-as-text](docs/idea/16-art-as-text.md)).

Find any page by task: [docs/README.md](docs/README.md).

## Asset rules
- **Assets, not engines.** Output ends at GLB + textures + manifest, for any glTF reader. No game, engine or runtime code; the site is an asset gallery, never a game.
- **Code, not data.** Recipes are TypeScript, never JSON: loops, functions, `ctx.use` composition.
- **Deterministic or broken.** Same source + seed = same bytes on any CPU and C library. `ctx.rng` only; `dmath.sin` etc., never the `Math.sin` family or `**`.
- **Real units and references.** Metres, Z up, +X front. Vehicles and buildings declare `real` + `sources` + spec `measures`: `proportions` ±5 %, `measures` ±2 %. Parts touch their supports (`floating-parts`), moving parts clear everything (`clashes`), no slit shows light (`gaps`; a real opening is declared with a `why`).
- **LOD-gate, never decimate.** Recipes read `ctx.lod` and choose what to emit. Only imported and model-built meshes may be decimated (`simplify`, Blender `retopo` / `lods`), gated (ADR 011, 016).
- **One material.** Shared trim sheet × vertex colour; one draw per moving pivot plus one static body, capped by `budget.draws`. Exception (ADR 016): a model-built part may carry its own `TextureSet` on every LOD, without `paint` or `finish`, declared in `budget.textureSets`; one material per set.
- **Hard surface is code; realistic animals and people are model-first.** Code-sculpted bodies did not look right: image → mesh → Blender steps → `importModel`, while code keeps scale, skeleton, clips, budgets and QA ([model tier](docs/guides/model-tier.md)).
- **Recipes may be long.** A hero asset is 500–1,500 lines that sculpts its own forms: masses → planes → features → detail. Kinds give defaults; override and add until it stands beside real game assets up close, at a few hundred triangles in LOD2.
- **Look at the result.** READ `sheet.png` and `hero.png` after every build. QA PASS means valid, not good.

## Code rules
- **No `any`, non-null `!` or default exports; `import type` for types.** Biome fails the build.
- **No bare `Error` in `src/`:** `Ts23dError(code, { cause, fix })`. Every error and finding has a `T3D_*` code and a `fix:`; shipped codes stay stable.
- **One file, one job:** target < 200 lines, ceiling 300; a header comment states the job.
- **Tests beside source, failure case first.** A test that can't fail isn't one. A recipe folder's test only imports, never reads files.
- **Imports only go down a tier,** across modules only through `../<module>/index.ts`: `core` → `grammar`, `material` → `primitives`, `passes`, `physics`, `audio`, `neural` → `kinds`, `qa`, `export`, `render`, `data` → `testing`, `tune`, `finish` → `cli` (`scripts/lib/tiers.ts`).
- **Zero runtime dependencies.** Bun only (`.bun-version`); the library also imports under Node ≥ 22.3. Only the site may use three and Vite.
- **Planned ≠ shipped.** Unbuilt API throws `T3D_NOT_IMPLEMENTED` through `notImplemented()`, which names the plan; label stubs as planned.
- **No placeholder output.** Full file asked → full file; never `// ...`, "rest of the code", "same as above", `TODO: implement`. Blocked → `notImplemented()` + name the gap in the PR.
- **Enforce rules.** A rule without a script in `bun run verify` is a suggestion. Every defect gets a row in `docs/architecture/defect-catalogue.md` and a check that fails on it before the fix.
- **Neutral positioning.** Never claim to beat Meshy, Tripo or others: we are the free, code-based option.

## Finding code: ulsp

Ask the `ulsp` MCP server before a grep and read loop: `explore` for where something is and how it works, `relations` for who calls it. Before you change a symbol run `impact`, and fix the cause its callers share. Grep stays right for strings, comments and config.

## Commands
| Task | Command |
|---|---|
| Fresh clone → ready | `bun run setup` |
| Gate (≡ CI) | `bun run verify` · steps: `--only lint,test` · on a branch, only the tests whose imports changed: `--changed` · ignore stored passes: `--fresh` |
| Everything about an asset | `bun run t3d <command> <recipe>`: `new`, `build`, `shot`, `hero`, `blueprint`, `review`, `critique`, `explain <code>`; all of them: `bun run t3d --help` |
| Refresh committed `recipes/*/out/` | `bun run shots [name…]` (the `renders` step fails on stale ones) |
| Fill a recipe's model outputs | `bun run t3d neural run <recipe>` (paid above 50 credits needs `--yes-spend`) |
| Prove a refactor moved no byte | `bun run fingerprint --save` before, `bun run fingerprint [name…]` after |
| One test file (a folder needs `--timeout 120000`) · lint fix · gallery | `bun test <file>` · `bun run lint:fix` · `bun run site:dev` |
| Plan, then build, a big change | `/planx <goal>` → `/feature <overview.md>` |

Steps and stored passes: [CONTRIBUTING.md](CONTRIBUTING.md#the-gate).

## Layout
`src/<module>/` is the library ([architecture](docs/architecture/README.md)), `src/index.ts` its public barrel. `recipes/<name>/` is one asset: `README.md` (sourced dossier, written first), `<name>.ts` (big ones split into sibling modules), `out/<asset>/` (committed renders and manifest). `recipes/_parts/` and `recipes/_lib/` hold shared code: search them before writing geometry. `apps/site/` is the gallery, `.dz/` the bot policy.

## Making an asset
Load `.claude/skills/author-recipe/SKILL.md` first: it is the whole loop (research with sources → masses → QA PASS → READ the renders → LOD-gated detail → wear → critique → `bun run shots <name>`) and names the discipline skill to add.

## Working here
- **Finish the job:** fix, test, document, run the gate. Decide and state decisions; don't ask what code or docs answer. Ask only before irreversible or outward-facing acts.
- **Hive** (big tasks, `/feature`): one checkout, never git worktrees; only the top-level agent spawns, max 4 in parallel; exclusive file sets, no git for agents; the coordinator runs the full gate once at the end.
- **Heavy commands queue themselves** (ADR 017). `t3d queue: waiting …` is not a failure; `T3D_QUEUE_BUSY` / `T3D_QUEUE_TIMEOUT` mean a busy machine, not wrong code. Never write `sleep` / `pgrep` wait loops: `bun run t3d queue status`; your own heavy command: `bun run t3d queue run -- <cmd>`.
- **CI:** free GitHub runners; `verify` is the one required check. Every action is SHA-pinned; Dependabot moves pins.
- **Releases** go PR `chore: release x.y.z` → merge → tag → npm via OIDC, no tokens ([PUBLISHING.md](PUBLISHING.md)). Only the weekly `release-due` lane cuts one, or a session whose owner asked for that release.
- **AI-maintained, for years untouched** (owner ruling): `.dz/maintainer/maintainer.yml` sets the lanes; [docs/maintenance.md](docs/maintenance.md) maps what decays to the lane that catches it: keep it true when a lane changes. Only owner settings (rulesets, npm trusted publisher, 1.0.0) stay human.

## In a project that installed the package
1. `bun add @developerz.ai/ts23d`, then `bun run t3d new <name> --dir assets`: a dossier and a recipe that passes QA.
2. `bun run t3d build assets/<name>/<name>.ts`: 3 LODs, QA, renders in `out/<name>/`; exit 1 on a finding. Follow each `fix:`, READ the renders, repeat.
3. Skills are plain markdown in `node_modules/@developerz.ai/ts23d/.claude/skills/<skill>/SKILL.md`; start with `author-recipe`.

Without the CLI: `compile`, `runQa`, `toGlb`, `contactSheet`, `beauty` (`examples/build-with-bun.ts`); test helpers in `@developerz.ai/ts23d/testing`. MCP server: `claude mcp add ts23d -- bunx -p @developerz.ai/ts23d t3d mcp`. Always `-p` with bunx: the bare name fetches an unrelated npm package named `t3d`.
