# 07 — The package's links, and Python tests

## Files
| Path | | Why |
|---|---|---|
| `scripts/pack-links.ts`, `scripts/pack-links.test.ts` | new | rewrite and check |
| `scripts/pack.ts`, `scripts/pack.test.ts`, `scripts/lib/tar.ts` | new | the tarball with its links rewritten |
| `scripts/pack-smoke.ts`, `scripts/pack-smoke.test.ts` | changed | fail on a dead relative link |
| `package.json` | changed | `prepublishOnly` refuses a publish from the checkout |
| `.github/workflows/release.yml` | changed | publishes the tarball that `pack.ts` wrote |
| `.github/workflows/ci.yml` | changed | Python job |
| `CONTRIBUTING.md`, `PUBLISHING.md` | changed | one line each |

## Depends on
Nothing.

## Measured
450 relative links on 79 shipped pages point at files the package leaves out: 402 at recipe renders (`recipes/*/out/`), 13 at plans, 8 at `.dz/`, the rest at contributor pages.

Python: `test_contract.py`, `test_gpu.py` and `test_proc.py` pass with `uv` and no GPU (48 tests, 34 s). Only the CI job is missing.

## Change
- **Links**: at pack time a relative link whose target is not in the package becomes an absolute GitHub link at the version's tag: `blob` for pages, `raw` for images. Links inside the package stay relative.
- The pages in the working tree are never touched: `scripts/pack.ts` rewrites the links in the packed bytes and writes the tarball last (packing builds `dist/`). The release publishes the file that `scripts/pack-smoke.ts` installed and used, checked by its digest.
- **Python**: a job that runs `uv run pytest` in `examples/neural-server` on every run of `ci`. Six rows of the defect catalogue (D54, D651, D655, D679, D742, D768) name these tests as their check, and nothing runs them.
- `verify` stays the one required check: the job feeds it, it is not a second one. Actions pinned by SHA.

## Tests
Failure first:
- a page linking to a missing file, a render, a folder and an anchor: rewritten as expected; a link to a shipped file is untouched;
- code blocks and external links are untouched;
- `pack-smoke` fails on a package with one dead relative link;
- a pack that throws writes no tarball.

## Checks
`bun test scripts/pack-links.test.ts scripts/pack-smoke.test.ts` · `bun run verify --only lint,typecheck,docs,conventions,pack` · `uv run pytest -q` in `examples/neural-server`.

## Docs
`PUBLISHING.md`: links are rewritten at pack time. `CONTRIBUTING.md`: when the Python tests run.

## Done when
- 0 dead relative links in the packed files, counted by `pack-smoke`.
- CI ran the Python tests on a commit that touches the server, and failed on a broken one.
- `git status` is clean after `bun pm pack`.
