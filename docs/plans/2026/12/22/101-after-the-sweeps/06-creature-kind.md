# 06 — The creature kind's defaults

Whoever writes a first animal starts from the defaults, and five of eight body plans fail a gate before anything was changed.

## Files
`src/kinds/creature*.ts` and their tests, `docs/idea/09-kinds.md` (the creature kind's section).

## Depends on
Nothing. No recipe file: recipes must keep their bytes.

## Measured
LOD0, `skeleton` + `family` + mass, length, height and colours, nothing else.

| Default | Result |
|---|---|
| canid, ursid, serpent | QA clean |
| felid | throws: the trunk's blends swell the chest 10 % past its width |
| bird | 4 seams; 189,652 triangles for a budget of 150,000 |
| fish | 3 seams |
| biped | 5 seams, the longest 78 cm |
| equid | 151,094 triangles for a budget of 150,000 |

`face.tip: 9`, `face.stop: -5` and `face.cheek: 40` are accepted; `face.muzzle: 7` is refused with its range.

## Change
- Felid: tighter trunk blends for the family, not a looser chest check.
- Bird, fish, biped: blend the named seams (wing root, fin roots, shoulders); bird and equid LOD0 fit the budget as it is.
- Ranges for `tip`, `stop`, `cheek` beside the others (`creature-spec.ts:221`), wide enough for every recipe and preset.

## Tests
Failure first:
- one table test: every family's and skeleton's default body passes `runQa` at LOD1 and LOD2; LOD0 for the five above;
- each of the three fields outside its range throws `T3D_RECIPE_INVALID` naming field and range.

## Checks
`bun test src/kinds` · `bun run verify --only lint,typecheck,boundaries,docs` · `bun run fingerprint wolf fox brown_bear wolf_hybrid bear_hybrid dragon_hybrid`, the recipes on this kind: no byte moved.

## Docs
For the coordinator, defect rows: defaults that fail their own gates; unchecked `face` fields.

## Done when
- The table test passes for all body plans.
- No fingerprint of those six recipes moved.
