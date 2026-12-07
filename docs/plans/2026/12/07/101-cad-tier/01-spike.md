# 01 — Spike: build123d vs FreeCAD on one part

## Files
| Path | New/changed | Why |
|---|---|---|
| `docs/research/cad-kernels.md` | new | Measurements, the two scripts inlined as listings, and the verdict |
| `docs/decisions/018-cad-tier.md` | new | ADR: CAD solids via wrapped kernels, committed outputs, tolerance LODs, trim-sheet import |
| `docs/decisions/README.md` | changed | Index row for 018 |

Scratch scripts live in `tmp/cad-spike/` (gitignored), never in `src/` or `recipes/`.

## Depends on
Nothing.

## Change
Model the DN100 PN16 weld-neck flange from recipes/_parts/flange.ts (57 lines: lathe + hex_nut bolt circle) in **both** tools:
- revolve profile, 8 bolt holes (boolean subtract), 3 mm fillet at the hub-to-plate joint, 1 mm chamfers on the outer edges;
- export a GLB per tolerance (0.1 mm / 0.5 mm / 2 mm chord, 0.3 / 0.5 / 0.8 rad angular) with named faces carried as vertex groups or node extras.

Measure and table, per tool:
1. Install: command, size on disk, time (`pip install build123d` in a venv; FreeCAD AppImage or distro `freecad` with `freecadcmd`).
2. Run time per job (cold and warm), RSS peak.
3. Triangles per LOD against `flange.ts` LOD0/1/2 (from its `t3d build` manifest).
4. Determinism: run each job twice locally, then once on the remote box (~/readme.md) and in a throwaway CI-like `ubuntu-latest` container. Record sha256 of the GLB bytes for each run.
5. Watertight: `openEdges`/`nonManifoldEdges` of the output (call src/primitives/closed.ts from a scratch Bun script).
6. Measures: OD, bolt-circle diameter, thickness vs DN100 PN16 (EN 1092-1 values already in recipes/_parts/flange.ts).

Verdict rule, written into the ADR: build123d stays primary unless it fails watertightness or is > 3× slower than FreeCAD; FreeCAD is kept for import regardless.

## Tests
None in code (research slice). The research doc lists every number with the command that produced it.

## Checks
`bun run verify --only conventions` (doc links, unscoped bunx), `bun run verify --only lint`.

## Docs
ADR 018; docs/research/cad-kernels.md; link it from docs/README.md research index.

## Done when
ADR 018 is merged with the measured table. The determinism finding is stated plainly (identical, or differing with the cause found).
