---
name: author-recipe
description: The build loop for a ts23d asset recipe (TypeScript → GLB) — research, masses, QA PASS, READ the renders, LOD-gated detail, wear, critique, publish — with every command and a skeleton that compiles. Use whenever creating, improving or debugging an asset in recipes/ or assets/. Load it first; the discipline skills add to it.
---

# Authoring a recipe

The human names a thing. You research it, build it in code, and look at it until it reads as the real thing. The
gates prove the model matches the research; only your eyes on the PNGs prove it is good.

`bun run t3d <command> <recipe>` works in this repository (`recipes/<name>/<name>.ts`) and in a project that installed the package
(`assets/<name>/<name>.ts`). Everything lands in `out/<asset>/` (`--out <dir>` changes the root); `--json` gives one
machine-readable envelope. The other `bun run` scripts here (`shots`, `verify`, `bench`, `textures`, `data`, `golden`) exist only in
this repository: the package ships no scripts.

## Before you write
1. **Class playbook**: [`docs/playbooks/`](../../../docs/playbooks/README.md) has what to look up, the part tree, motion
   limits, LOD budgets and usual mistakes for cars, houses, pallets, trees and 30 more.
2. **Discipline skill** for the job: `hard-surface-artist`, `automotive-designer`, `architect`, `prop-artist`,
   `product-designer`, `environment-artist`, `character-artist`, `creature-artist`, `concept-artist` (invented things),
   `rigger-animator` (moving parts), `material-artist`, `blender-artist`, `presentation-artist`, `technical-artist`,
   `art-director` (sets).
3. **Parts kit**: search [`recipes/_parts/README.md`](../../../recipes/_parts/README.md) (bolts, hinges, wheels, pipes, doors,
   windows, ladders, lamps, seats) before writing geometry; add a missing reusable piece with `definePart`
   ([14-parts](../../../docs/idea/14-parts.md)).
4. **Realistic animal or person?** The body comes from the model tier, not from primitives: start in
   [creature-artist](../creature-artist/SKILL.md) or [character-artist](../character-artist/SKILL.md). Stylised creatures, busts
   and rocks stay code.

## Loop
| Step | Do | Done when |
|---|---|---|
| 1 Research | `bun run t3d new <name>` writes the dossier and a recipe that already passes QA. Fill the dossier first: spec table (manufacturer sheet, museum page, drawing) and real photos per view (template: [`recipes/README.md`](../../../recipes/README.md)). Link photos, never commit them. Invented things get a design dossier with real-world scale anchors. Leave measured triangle counts out: `bun run shots` writes them into the README's preview | one variant chosen, every number sourced, a photo per view |
| 2 Masses | Big volumes at true scale, `real` + 4–8 `measures` from the dossier, then `bun run t3d build <recipe> --no-shot --sheet none` (same QA, no images: seconds) | QA PASS |
| 3 Look | `bun run t3d build <recipe>` → READ `sheet.png` and `hero.png`; `bun run t3d blueprint <recipe>` → READ `blueprint.png` | silhouette right in all six views; every measure green; the 1.8 m figure says the scale is right |
| 4 Detail | LOD0 dense, LOD1 lean, LOD2 outline only: `ctx.lod`, `ctx.pick([a, b, c])`. Build a piece once, `place` it N times, `merge` | budgets met, QA PASS |
| 5 Wear | `grime`, `bakeAo`, `weather()` ([18](../../../docs/idea/18-weathering.md)); library strips, not plain colour | 3–6 materials read; wear has a cause |
| 6 Review | `bun run t3d review <recipe>` → READ `review/*.png`, follow `review.md` | no warning you cannot explain |
| 7 Iterate | Fix the single worst thing, back to 3. Compare the hero beside the reference photos | two looks in a row find nothing; a stranger names it from the 3/4 view |
| 8 Publish | `bun run shots <name>` → [critique](#critique) → commit `recipes/<name>/out/` (this repository only) | `bun run verify --only recipes,renders` passes |

Proportions before details: a wrong mass makes every detail on it wrong. QA PASS means valid, not good: flat
single-colour paint, blobby forms and toy proportions are failures at QA PASS. A hero asset is 500–1,500 lines split
into sibling modules (`head.ts`, `wings.ts`); a kind preset is a starting point, not the finished asset.

## Skeleton
Passes QA as it stands. It shows what `bun run t3d new`'s starter does not: turned profiles, segments per LOD, one bolt placed four times.

```ts
// Cast-iron street bollard on a bolted base flange. Real: 0.30 × 0.30 × 0.95 m, sources in README.md.
import { defineAsset, grime, hex, lathe, merge, place, touches } from '@developerz.ai/ts23d';

const iron = hex('#2b2e30');
const zinc = hex('#9aa0a3');

export const bollard = defineAsset({
  name: 'bollard',
  kind: 'prop',
  description: 'cast-iron street bollard, bolted down',
  tags: ['street'],
  sources: ['https://example.org/bollard-drawing.pdf'],
  real: {
    length: 0.3,
    width: 0.3,
    height: 0.95,
    measures: [
      { label: 'flange diameter', axis: 'x', value: 0.3, parts: ['flange'], source: 'drawing' },
      { label: 'cap diameter', axis: 'x', value: 0.19, parts: ['shaft'], source: 'drawing' },
    ],
  },
  budget: { triangles: [2500, 700, 150] },
  checks: [touches('shaft', 'flange')],
  build(ctx) {
    const segments = ctx.pick([32, 16, 8]);
    const flange = lathe({ profile: [[0.15, 0], [0.15, 0.02], [0.08, 0.03]], segments, color: iron, strip: 'iron', uv: 'metres' });
    ctx.part('flange', grime(flange, { ground: 0.05 }));
    const shaft = lathe({
      profile: [[0.08, 0], [0.08, 0.8], [0.095, 0.82], [0.095, 0.86], [0.06, 0.92], [0, 0.93]],
      segments, color: iron, strip: 'iron', uv: 'metres',
    });
    ctx.part('shaft', grime(shaft, { ground: 0.3 }), { at: [0, 0, 0.02] });
    if (ctx.lod === 2) return; // far away the outline is enough
    const bolt = lathe({ profile: [[0.012, 0], [0.012, 0.01], [0, 0.012]], segments: 6, color: zinc });
    const ring = [45, 135, 225, 315].map((deg) =>
      place(place(bolt, { at: [0.12, 0, 0.02] }), { yaw: (deg * Math.PI) / 180 }),
    );
    ctx.part('bolts', merge(ring));
  },
});
```

## Rules the compiler and the gates hold you to
- Metres, Z up, +X front, +Y left. `box` sits on its `at`, `cylinder` is centred on it
  ([anchors](../../../docs/idea/02-dsl.md#primitives)).
- `uv: 'metres'` on a `lathe` or `cylinder` with a `strip`; the default stretches the material over the whole turn.
- Randomness from `ctx.rng`; maths from `dmath` (`dmath.sin`, `dmath.pow`, …), never the `Math.sin` family or `**`.
- Part names are the engine contract: `turret`, `wheel_l_0`, `door_l`. Moving parts are their own pivot at the real hinge.
- `ctx.joint` at every connection between separately built parts (wrist, neck, grip).
- Say what must hold, and QA checks it at every LOD:

```ts
checks: [
  clear('track_*', 'hull_*', 0.02),    // no sinking into solids, 2 cm running gap
  noOverlap('road_wheel_l_*'),         // siblings never interpenetrate
  touches('turret_body', 'hull_top'),  // seated within 2 cm
  symmetric('_l', '_r', 'y'),          // left mirrors right
],
```

## Findings where the obvious fix is wrong
Every finding prints its own `fix:`; `bun run t3d explain <code>` prints the whole row; all gates are in [06-qa](../../../docs/idea/06-qa.md). These four get "fixed" the wrong way:

| Gate | Do | Never |
|---|---|---|
| `measures`, `proportions` | rebuild the part from the number. `real` is the whole asset with all that sticks out (crank, antenna); a source that sizes the body alone is a `measures` entry on `parts: ['body']` | edit the spec or its tolerance |
| `floating-parts` | move it onto its support; the support must exist at that LOD too | add an invisible connector |
| `clashes` | give the moving part running clearance | `clearOf`, unless the two interlock by design (axle in bearing) |
| `gaps` | close the slit (`bun run t3d gaps <recipe>` → READ `gaps/overlay.png`) | declare it in `gaps: [{ parts, why }]`, unless the real thing has that opening |

Unclear finding: `inspect(compile(asset))` in a scratch script, then `distance(a, b)`, `penetration(a, b)`, `bounds(glob)`.

## Reading the renders
- `sheet.png`: 3/4 front · front · side / top · 3/4 rear · far LOD2, on a metre grid, base colours only. Grain, joints and
  relief show only in `hero.png`.
- The hero camera is a front-left 3/4. When it hides the point of the asset, record the view in the recipe:
  `hero: { azDeg: 145, elDeg: 25 }`, or `hero: { eye, target, fovDeg }` for a place. A `--az` / `--el` / `--fov` flag overrides it.

## Critique
Score what the renders show; 8 means it ships in a commercial game with no human polish. A low score never fails the gate: it
prints every criterion under 8 as a to-do. What fails is an asset nobody judged (no `critique.json`, a malformed one, another asset's).

1. `bun run shots <name>`, so the committed renders are current.
2. `bun run t3d critique <recipe>` (no `critique-drift` warning) and READ every PNG in `out/<asset>/critique/`; open the links in `refs.md`; follow `rubric.md`.
3. Fill `critique.template.json` → `recipes/<name>/out/<asset>/critique.json`: `{ score, reason, fixes[] }` per criterion, the
   `renders` hashes as given.
4. Apply the fixes behind the low criteria, back to 1: a changed render makes the critique stale. Commit the honest score with the
   `fixes` you did not do. The command also prints a calibrated score; a claim more than 1.5 above it is `T3D_CRITIQUE_INFLATED`.
