# 04 — Animals

## Files
`recipes/_lib/creature/**`, `recipes/wolf/**`, `recipes/fox/**`, `recipes/brown_bear/**`, `recipes/amur_tiger/**`, `.claude/skills/creature-artist/SKILL.md`.

## Depends on
Nothing. `dragon`, `hydra`, `ranger`, `rts_faction` and the hybrids import `_lib/creature`: new options default to today's bytes.

## Change
1. **Lower legs at LOD2**: wolf, fox and bear stand on smooth tubes under a shaggy body. Carry the coat's outline to the pastern: ragged edge cards on the back of the leg, darker joints, toes as a dark line.
2. **Tiger at LOD2**: smooth plastic, stripes as loose slabs. Fur strip on the far body as the wolf has it (`recipes/_lib/creature/far-locks.ts`), stripes painted into the body, white belly and cheeks kept.
3. **Proportions**, against each README's sourced table: fox (scored 5): chest depth half the shoulder height, more tuck behind the ribs. Wolf (6): shorter loin or longer cannon.
4. **Tiger, LOD2 body**: 13 pieces of hide stand 5 to 17 mm off. Weld them into the far body.

Tried, and no help: longer guard hair on the wolf's leg (14 → 24 mm hardly shows); `limbMarks` with `bone: 2.6` (grows balls).

## Tests
Failure first:
- the far leg's outline below the elbow is not a smooth tube: its edge deviates from the bare leg by a set share of its width;
- tiger: at LOD2 no stripe is a separate shell;
- `proportions` rows for chest depth and tuck in the fox and wolf specs, ±5 %.

## Checks
`bun test recipes/_lib/creature recipes/<name>` · `bun run t3d build recipes/<name>/<name>.ts`: QA PASS · `bun run fingerprint dragon hydra ranger wolf_hybrid bear_hybrid dragon_hybrid`: no byte moved · `sheet.png` (FAR LOD2 panel) and `hero.png` READ · `bun run shots <name>`.

## Docs
README of each animal: sources of the new ratios. Skill `creature-artist`: far legs, one line.

## Done when
- Blind judging: all four at 7.0 or more overall, `lod` at 7.0 or more, the fox's `proportions` at 6.5 or more.
- The tiger's entry in `scripts/lib/qa-baseline.ts` has no finding left (the coordinator deletes it).
- LOD2 budgets unchanged.
