# Performance: what was measured, and what not to try again

Measured on 12 cores with Bun 1.4, 2026-11-07, one run each: treat ±10 % as noise. Current numbers: `bun run bench`. Before optimising, profile
(`bun --cpu-prof-md`), change one thing, and compare output bytes: `bun run fingerprint --save` before, `bun run fingerprint [name…]` after, which also
prints the seconds per stage. A faster path must give the same bytes or come with refreshed renders.

## Tried and rejected

| Idea | Why not |
|---|---|
| Tetrahedral 4-sample SDF gradient instead of 6 samples | normals off by 0.94° mean and 41° worst, against 0.054° and 3.7°, at 4 mm cells |
| Per-brick edit lists in the sculpt grid | no bound keeps bytes identical for `subtract`, `intersect` and inexact fields |
| Adaptive PNG filters with zlib level 9 | files 4.9 % smaller, encoding 20 × slower |
| Order-independent (Kahan, pairwise) sums for determinism | input order is already fixed; only worth it for accuracy |

## Patterns that paid

| Pattern | Effect |
|---|---|
| `Math.sqrt(x*x + y*y + z*z)` in hot loops instead of a `hypot` over a spread array | 24 × faster |
| Hoist cos and sin out of per-vertex loops; pass scalars, not small arrays | 6 × faster |
| Memoise per mesh or per asset in a `WeakMap`: bounds, triangle grids, sampled surfaces, optimised LODs | tiger_1 export 1.50 → 0.69 s, QA 2.9 → 2.2 s |
| Memoise LOD-independent work across the three compiles (erosion, rock fields) | mountain_range LOD1 and LOD2 about 2.5 × faster |
| Cache a 2D silhouette distance by its exact lattice coordinate | svg_showcase LOD0 1.65 → 0.95 s |
| Loop reductions, never `Math.max(...array)`, on arrays that grow with geometry | the spread throws at about 1 million elements |

## Where the time goes

A sculpted asset spends it in the field fold and the colour per vertex; a tank in mesh building; an open or thin asset in the `gaps` depth views (80 % of oak's QA).
Beauty renders hold three float mip chains: about 270 MB at a 2048² sheet, so keep parallel renders few.
