# 101 — After the sweeps

## Goal
Close what the sweeps left open, in the order a user of an asset meets it: surfaces an engine does not draw, heads, animals, far LODs. Then three gaps behind them: creature defaults, the package's links, Python tests nobody runs.

## Roadmap
[Next: quality of what exists](../../../../roadmap.md#next-quality-of-what-exists): flagships and the criteria under 8 (slices 02 to 05). [M4: Creatures](../../../../roadmap.md#m4-creatures): slice 06.

## Measured first
Back faces, all 93 assets, five sheet views at 480 px, three LODs: the share of an asset's pixels whose nearest opaque surface is a back face. An engine draws a hole there, or whatever lies behind.

| Share in the worst view | Assets |
|---|---|
| over 1 % | 16 |
| 0.5 to 1 % | 9 |
| under 0.5 % | 68 |

| Worst | LOD | Share | Part |
|---|---|---|---|
| `roadster_v10_open` | 2 / 1 / 0 | 37 / 36 / 21 % | underside of the open hood |
| `signal_gantry`, `signal_gantry_4` | 2 | 13 % | posts |
| `roadster_v10` | 2, 1 | 7 / 5 % | rims |
| `rts_barracks_damaged` | 2 | 5 % | walls |
| `round_shield` | 0 | 4 % | rim |
| `parts_catalogue` | 2 | 4 % | wheel |

Between 1 and 2 %: three more barracks (`_rubble`, `_foundation_rubble`, `_scaffold_rubble`), both `rts_resource`, `treasure_chest_open`, `rts_soldier`, `import_demo`, `common_octopus`.

## Falsified
| Claim | What the code says |
|---|---|
| The water tower's tank weighs 0 kg for want of a density | 0 kg is right, the cause is not: the tub is one open sheet of staves (`recipes/water_tower/water_tower.ts:74`), so it encloses no volume. `custom: 500` is set (`:304`). Slice 02 |
| Default serpent fails the seam gates | Clean at LOD0 with a minimal spec, as canid and ursid are. Felid, bird, fish and biped do fail, and so does equid. Slice 06 |
| `rts_tank`: knife-edge hull corners, wheels wound the wrong way | The long edges are ground to a bevel: `recipes/rts_tank/hull.ts:1`, `:22`. The wheels were turned on 2026-12-22: 9 % back faces before, under 0.5 % after |
| Far animals: flanks plain | Wolf, fox and bear carry a ragged coat at LOD2 now. Legs are still bare, and the tiger's whole body. Slice 04 |
| Files over 300 lines in recipes | Not a defect: a hero recipe may run to 1,500 lines (`CLAUDE.md`, asset rules) |
| `connections-far` misses leaf and fur cards | By design, stated at `src/qa/connections-far.ts:7` |
| `inside-out` misses discs and shallow dishes | A limit of judging shape alone (`src/qa/inward.ts`). Slice 01 judges what the eye sees instead |
| "The trim sheet is drawn from both sides" (header of `src/qa/inside-out.ts:3`) | Only by our renderer. The GLB's opaque, glass and paint materials are one-sided; only cutouts set `doubleSided` (`src/export/materials.ts:34`, `src/export/texture-sets.ts:111`). Slice 01 corrects the comment |
| Import into Godot never tested | It was: `docs/architecture/defect-catalogue.md:63` (D53). Unity and Unreal are untested; the roadmap has the line |

True, and left out because nobody would miss it: `lathe` without a closed-profile option; the 5×7 default of `text()`; the loco tender's oak frame weighing as its painted strip; caps with 1,000 holes (400 take 5.5 s); slits under 6 mm in `gaps`; `SUPER 4` in `critique-mask.ts`; the graph check remembering one flag per material size (`src/material/graph-check.ts:62`); unused `recipes/_lib/finish/grove.ts`; strips that repeat every half metre (no judge named one); the Tiger's 2.5 mm gap; sheen and anisotropy in the path tracer (the beauty render has both); the hybrids' lost raw meshes (they cannot be recovered).

## Slices
1. [01-backs-view.md](01-backs-view.md): `backs.png` in the review pack, and a warning over 1 %.
2. [02-one-sided-faces.md](02-one-sided-faces.md): the hard-surface assets over 1 %, and the water tower's tub.
3. [03-heads.md](03-heads.md): brows, hair edge, cloth wear on ten heads.
4. [04-animals.md](04-animals.md): lower legs at every LOD, the tiger's far coat.
5. [05-far-lods.md](05-far-lods.md): what vanishes at LOD2 on five assets.
6. [06-creature-kind.md](06-creature-kind.md): the kind's defaults pass their own gates; `face.*` is checked.
7. [07-package-and-python.md](07-package-and-python.md): links in the npm package resolve; Python tests run in CI.

| Wave | Slices |
|---|---|
| A | 01, 03, 04, 06 |
| B | 02 (needs 01), 05, 07 |

The coordinator alone edits `scripts/lib/qa-baseline.ts` (an entry whose finding is gone fails the `recipes` step: delete it in the commit of the fix), `docs/architecture/defect-catalogue.md` (slices hand in their rows) and `CHANGELOG.md`.

## Found on the way, not started
Each was seen or measured on 2026-12-22. Nobody has to do them in this order.

| What | Where to start |
|---|---|
| A dressed head compiles in 5 to 10 s at LOD1. The gallery serves its first view ready-made now; a build does not | `src/kinds/root-surface.ts` (1.1 s) and `hairCards` (1 s) are next; the skull's distance grid is about 1 s |
| The npm package is 0.2 MB below its limit of 6 MB: about eight more assets. Leaving the whitespace out of `dist` saves 0.12 MB and no start-up time | `scripts/pack-budget.ts` |
| Gate `backs` looks at the baked pose only; `recipes/_lib/swung.ts` can pose an asset as its clips do | `src/qa/backs.ts` |
| `surface: 'scales'` creases at LOD0, `feathers` on a quadruped too: visible scales fold more than the gate's 12°, and smoothing them made them invisible | the crease gate would have to know relief; `src/kinds/creature-defaults.test.ts` |
| Bipeds of 0.8 m and under fail on their `mouth_line` | `src/kinds/creature-head.ts` |
| A four-legged animal's left and right legs stand parallel, because the kind mirrors them; the kind's far legs bunch a sole walker's rings in its foot, which only the recipes correct | a stance option; `src/kinds/creature-far-legs.ts`, `recipes/_lib/creature/limb-rings.ts` |
| Hair of the heads has a grey outline, the elf's a dark one: lighting, not colour. In the gallery `human_head` shows it as a white tuft under the left ear at LOD1. The goblin's lip keeps a pale torn edge | roughness of `hair_locks` in `src/material/creature.ts` |
| In an engine that averages the whole trim sheet, dark or coloured strips (asphalt, leaves) turn pale beyond some 200 m; the gallery limits the mip levels, a GLB cannot say so | paint every strip near one neutral mean and carry the difference in the vertex colours: then blended rows are alike, and an asset without its sheet has the right colours too. Moves the bytes of every GLB and sheet: `src/export/`, `src/material/lazy-sheet.ts` |
| Critique scores of the assets this sweep changed are older than their pictures | the next blind judging round |
| Far lacing of both signal gantries is half as dense since it is drawn from both sides | 6 triangles of 950 are free |
| The mass estimate takes 3 to 5 s of `king_cobra` and `eiffel_tower` each, a tenth of a second of most. Boxes round runs of 64 triangles halved the cobra and slowed the tower and the oak by 10 % (15 % off in total, same numbers): not worth their 120 lines | the tower is 16,000 pairs of beams at 0.2 ms: only fewer pairs would help |
| Corner cases of the bust helpers that no bust meets: a stitch follows the chord of a coarse curve, `openEdge` with step 0 never ends, a slit under 1 mm in the neckline drops skin, a hair cap's corner averages two cuts | the last review of #112 lists ten with numbers; `recipes/_lib/bust/drape/`, `recipes/_lib/face/` |
| `t3d shot`, `hero` and `icon` write beside a build without its lock: a build in a container that shares the folder takes their drafts for a dead process's, and they stop with ENOENT | `src/cli/render-cmds.ts`, `src/cli/icon-cmd.ts` |
| A sheet with a changed byte still counts against the cap of the sheet store | `prune` in `src/cli/sheet-store.ts` |

## Done when
- `bun run t3d review` warns on no asset, or the part says why it is one sheet.
- `scripts/lib/qa-baseline.ts` is empty.
- A blind judging round scores every head and animal of slices 03 and 04 at 7.0 or more overall, and no asset lower than before.
- `bun run verify` is green.

## Risks / open questions
- The judge's scores used here are older than the last fixes on heads and animals. Run the next judging round first, and drop from 03 to 05 what it no longer names.
- LOD2 budgets are nearly spent (`roadster_v10_open` 4,598 of 4,600, `signal_gantry` 944 of 950). A second side is paid for by detail elsewhere, never by a higher budget.
- Pixels were counted by a throwaway script, orthographic and at 480 px. Slice 01's own numbers replace the table; expect small shifts.
