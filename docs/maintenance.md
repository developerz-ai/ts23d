# Maintenance: how ts23d keeps itself running

ts23d is fully AI-maintained (owner ruling 2026-11-14): no human is needed to triage, review, release or
keep the toolchain current, or to merge the bot's own and Dependabot's PRs. A person merges their own. This page is the contract that makes that hold for a decade:
what wears out in a repo nobody touches, and which automated lane catches each thing before a user
notices. The lanes are developerz.ai checkups configured in
[`.dz/maintainer/maintainer.yml`](../.dz/maintainer/maintainer.yml); each runs from a brief in
[`.dz/schedules/`](../.dz/schedules/) read at `main`'s HEAD, so changing a brief changes the next run.

## The loop

| Lane | Cadence | Does | Brief |
|---|---|---|---|
| review + merge | every PR | reviews; drives its own and Dependabot's to green and merges them, a person merges the rest | [`maintainer.yml`](../.dz/maintainer/maintainer.yml) `pr:` / `review:` |
| triage | every issue | qualifies, asks for a repro, hands ready work to the coding fleet, sweeps stale | `maintainer.yml` `triage:` / `handoff:` |
| red-main ask | every 5 min (platform `cron.base_red_ask`) | files a fix task when `main` is red (`ci`, `pages`) | the platform, not a brief |
| Dependabot security updates (`devops.watch: off`) | Dependabot | published advisories against the lockfile, one grouped PR per ecosystem; not an advisory against ts23d's own package, which arrives as a reported issue | [`maintainer.yml`](../.dz/maintainer/maintainer.yml) `devops:` |
| `release-due` | weekly (Mon) | judges whether users get something; cuts and merges `chore: release x.y.z`; the only lane that cuts a release | [`release-due.md`](../.dz/schedules/release-due.md) |
| `improve` | twice a month (1st and 3rd Mon) | gate regressions, bugs, stale claims, one roadmap step | [`improve.md`](../.dz/schedules/improve.md) |
| `cleanup` | monthly (1st Tue) | branches, stale plans, generated files, weight, links, dead code, the Bun pin; each January the yearly review below | [`cleanup.md`](../.dz/schedules/cleanup.md) |
| Dependabot | weekly (Bun deps), monthly (Actions, the model server's Python) | version PRs with a 14-day cooldown; merged by the review lane on green | [`.github/dependabot.yml`](../.github/dependabot.yml) |

Every change still passes the same gate a human's would: `bun run verify` (its steps include
every recipe's QA and a consumer install of the packed tarball). Nothing in a brief may weaken a
gate; a red gate is fixed at the root cause.

## What decays, and what catches it

| Decays | Symptom | Caught by | Fix the lane applies |
|---|---|---|---|
| npm and devDependencies | security advisories, majors with breaking APIs | Dependabot weekly; `cleanup` row `dependencies` lands the majors Dependabot can't | bump, full gate, merge |
| GitHub Actions pins | deprecated runtimes (an action's `node20` → `node24`), warnings turning into failures | Dependabot monthly (SHA pins); the red-main ask on a red `main` | bump the pin; never unpin |
| The model server's Python (`examples/neural-server/uv.lock`) and uv itself | advisories; a release that breaks the server | Dependabot monthly for the lock file; CI's `python` job runs the server's tests on every change and on Sundays. No lane moves uv: the Sunday run says when the pinned one stops working | merge on green; move `UV_VERSION` (`src/cli/setup-cmd.ts`) and `ci.yml` together (`scripts/ci-python.test.ts`) |
| Bun (`.bun-version`) | new releases Dependabot does not track; old versions drop from setup-bun | `cleanup` row `toolchain` monthly | move `.bun-version`, `engines.bun` and the README badge to the latest stable older than 14 days; `bun run verify` + `bun run shots`; a byte change in renders is reviewed, not hidden |
| Node (library consumers) | an LTS line reaches end of life | `cleanup` yearly row `runtimes` | raise `engines.node` to the oldest maintained LTS; the `pack` step proves imports |
| Runner images | the image is pinned (`ubuntu-24.04`, since a moved `ubuntu-latest` changed a render through its maths library, D403); the pin ages out and packages (`webp`) change names | the red-main ask (red `ci` / `pages`) | adapt the workflow step; keep the job's check name |
| Determinism across toolchains | same source, different bytes after a Bun or OS change | the `renders` step's byte diff and the `recipes` double build; `bun run determinism` (no `Math.sin` family, no `**`) and the `dmath` fingerprints in `src/core/dmath.test.ts`, which fail first if an engine computes a last bit differently | a CPU or C library change no longer moves bytes (D403: all maths is `dmath`). After a Bun change that does, refresh with `bun run shots` and explain the cause in the PR; a failing fingerprint is an engine bug to report, not a golden to update |
| Publishing | npm trusted-publishing or provenance rules change | `release-due` (a release npm does not serve files an ask) | follow npm's current OIDC docs in `release.yml`; recoveries in [`PUBLISHING.md`](../PUBLISHING.md) |
| Docs | claims drift from code; links and badges rot | `docs` gate step (links, paths, commands, flags, codes, imports) and `conventions` (error codes, defect rows); `cleanup` rows `links`, `docs-drift` | rewrite the claim to match the code |
| Triangle budgets | recipes creep past their class (a 1.2 M budget on a car whose playbook says 100 k) because `triangle-budget` only checks an asset against its own declaration | `conventions` gate, `T3D_BUDGET_BAND` (`scripts/budget-bands.ts`): ratchet, no phase-in date; the 2026-11-19 offenders in `scripts/lib/budget-baseline.ts` warn while they do not grow | reduce or justify (`Budget why:` in the README) each listed asset, then delete its entry; the list only shrinks. A band moves only with its playbook line, and the reason in the PR |
| Plans and roadmap | plans left `in_progress`, roadmap ticks that lie | `cleanup` row `plans`; `improve` row `claims` | resume, or mark `superseded` with the reason |
| Repo and package weight | renders and PNGs pile up | `cleanup` row `weight` (compared month to month) | `files` exclusions, smaller PNGs; history rewrite only by a human |
| CI time | recipes and tests grow | nothing to calibrate: CI proves only the recipe folders whose code or files changed, and splits them by what each cost the last time it ran (`scripts/ci-plan.ts`). `improve` compares the median `ci` time on `main` month to month | profile the slowest folder (`cpu` in its `.ts23d/units` record, `bun --cpu-prof`), make the code faster and prove the bytes with `bun run fingerprint`; never by dropping a check |
| Stored recipe passes | a hole in the key (an input it does not hash) would let a broken recipe stay green | the Sunday `ci` run proves every folder from scratch; the red-main ask files it | find the input, add it to `scripts/lib/units.ts`, bump `FORMAT` in `unit-key.ts`, add the case to `unit-key.test.ts` |
| Gallery | three.js / Vite majors break the viewer; a recipe needs what no browser has | Dependabot + the `site` and `open` gate steps, the second in a real Chrome, and again on the finished build before each publish; the red-main ask (`pages`). Every recipe's gate compiles it as in a browser (`apps/site/browser-run.ts`), and `apps/site/src/browser-compile.test.ts` does so for a change of the site, which the stored passes leave out | port the viewer; the site stays a gallery, never a game. A recipe: follow the finding's `fix:` |
| The policy itself | schema changes on developerz.ai | the platform validates `maintainer.yml` on ingest | update the file to the published schema |

## The yearly review (January `cleanup`)

Once a year the cleanup lane also walks this list and records the outcome in its PR body:
- **runtimes**: `engines.node` is the oldest maintained Node LTS; `.bun-version` is current; the
  README Bun/Node badges match.
- **actions**: no workflow uses an action runtime GitHub has announced for removal.
- **publishing**: the last release on npm shows provenance; `PUBLISHING.md` matches npm's current
  trusted-publisher setup.
- **this page**: every row still names a lane that exists; new failure modes found during the year
  get a row.

## What still needs a human

Only what an agent must not grant itself. These are one-time settings, listed so they are never
forgotten:
- the `main` ruleset (require a pull request and the `verify` check) and the `v*` tag ruleset;
- the npm trusted publisher (`developerz-ai/ts23d`, `release.yml`, environment `npm-publish`);
- org membership, billing and the developerz.ai account the bot runs under;
- the 1.0.0 decision: `release-due` files it as a question instead of cutting it.

A breaking change in 0.x is the agent's to judge (`escalate.ask_before_acting: []`); the
platform's own asks (security, licence, CLA) still reach a person.
