---
description: Research a real thing (specs + photos) and build it as a ts23d recipe at real-asset quality
argument-hint: <thing, e.g. "Tiger I mid-production 1943" or "Chrysler Building"> [reference URLs]
---

Thing: $ARGUMENTS

The human names it; you research it, build it in code, and look at it until it reads as the real thing.

1. **Dossier first, no code.** `bun run t3d new <snake_name>` writes the folder. Fill its `README.md`: ONE variant, every number with
   a URL, photos linked per view, 3–5 signature features, the parts an engine needs, open questions.
2. **Recipe.** `recipes/<snake_name>/<snake_name>.ts`, following `.claude/skills/author-recipe/SKILL.md` from step 2 to its critique.
3. **Too big for one file set** (a city block, a ship)? Split into sub-recipes composed with `ctx.use`: one `recipe-author` agent per
   sub-recipe, disjoint folders, then a `visual-reviewer`.
4. `bun run shots <snake_name>`, then `bun run verify`. Summary: variant, dossier path, triangles per LOD, hero and contact sheet.
