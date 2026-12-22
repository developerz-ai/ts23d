# 03 — Heads

The weakest assets of the gallery: ten heads between 5.8 and 6.8 at the last judging. `wear` is the lowest criterion on eight of them (4.5 to 5.5), because the clothes are spotless.

## Files
`recipes/_lib/face/**`, `recipes/_lib/bust/**`, `recipes/human_head/**`, `recipes/elf_head/**`, `recipes/orc_head/**`, `recipes/goblin_head/**`, `recipes/face_demo/**`, `recipes/import_demo/**`, `.claude/skills/character-artist/SKILL.md`.

## Depends on
Nothing. Read the newest judging round first and drop what it no longer names.

## Change
1. **Cloth wear, once for all busts** (`recipes/_lib/bust/cloth-tone.ts`): dust where cloth faces up, a darker hem, rub under straps and at the collar's fold, one stain with a cause. Each outfit picks strength and place.
2. **Brows** (`recipes/_lib/face/brow-hairs.ts`): they read as two dark dashes laid on the skin. Thin the inner head and the tail, let skin show between the hairs, follow the ridge.
3. **Hair edge**: temple and nape end in single loose locks. Short graded hairs between scalp and first card; no lock hangs free of the head.
4. **`import_demo`**: the hair is a painted cap. Put the shared hair cards on the scan's scalp.
5. **Garment undersides**: `import_demo` shows 1.3 % back faces at LOD2, `human_head` 0.8 %. Turn or close them; slice 01's view confirms it.

Tried, and no help: a wider painted lash margin; lashes from `browHairs`; lighter card roots; `fold: 0`; cards pressed closer to the scalp.

## Tests
Failure first:
- cloth: tone differs between an upward and a downward face of one garment by a set step; a garment with strength 0 is today's bytes;
- brows: the share of skin seen inside the brow's outline lies in a set range at LOD0;
- hair: every lock's root lies on the scalp (`scalp-check.ts` covers cards only: extend it to `import_demo`).

## Checks
`bun test recipes/_lib/face recipes/_lib/bust recipes/<name>` · `bun run t3d build recipes/<name>/<name>.ts`: QA PASS · `bun run t3d critique recipes/<name>/<name>.ts`, `hero.png`, `portrait.png` and the LOD pair READ · `bun run shots <name>`.

## Docs
README of each head: what is worn and why. Skill `character-artist`: brow and cloth-wear rules, two lines.

## Done when
- Blind judging: every head at 7.0 or more overall, `wear` at 6.5 or more.
- The head entries of `scripts/lib/qa-baseline.ts` have no finding left (the coordinator deletes them).
- `import_demo` has a hair part at LOD0 and LOD1.
