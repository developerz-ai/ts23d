---
name: character-artist
description: Character workflow for ts23d recipes — human, orc, elf, dwarf and goblin heads and busts built skull-first, face proportions and planes, hair, worn gear, and full-body humanoids through the model tier. Use when building or reviewing a person, face, bust, helmet, costume or armour on a body, or using head(ctx, …). Animals and non-human bodies belong to creature-artist.
---

# Character artist

Adds to the [author-recipe loop](../author-recipe/SKILL.md#loop) (all commands are there). Proportions, part tree, motion, LOD bands:
[characters-creatures playbook](../../../docs/playbooks/characters/characters-creatures.md). Original designs only: no character, costume or face
from a game, film, book or real person.

## Pick the route
| The asset | Route | Start from |
|---|---|---|
| Realistic full body | model tier: image → mesh → rig → Blender steps | [model-tier guide](../../../docs/guides/model-tier.md), `recipes/ranger` |
| Realistic head or bust | skull-first on the CC0 base, [below](#heads-and-busts-skull-first) | `recipes/human_head`, `recipes/elf_head`, `recipes/orc_head` |
| Stylised bust | `head(ctx, { race })`, then override | `HEADS`, `headParams`, `checkHead` |
| Blocky unit read from far above | code blocks | `recipes/rts_soldier` |

A full body sculpted from code primitives does not read as a person: do not start one.

## Workflow (heads, busts, gear)
| # | Stage | ts23d | Done when |
|---|---|---|---|
| 1 | Brief: role, race, age, build; front, side and 3/4 photos of similar real people | dossier with a proportion table; exaggerations as numbers (`jaw ×1.35`) | table complete |
| 2 | Big masses: cranium, jaw, neck, shoulders | the skull warp, or `sculpt` with `mirror: 'y'` | outline names the race from the side |
| 3 | Planes and features, below | edits, LOD0 only for small forms | planes show in `raking.png` |
| 4 | Skin: pores and wrinkles by zone, at least 25 % left calm | zone edits, `tex.*` | not one flat colour: warm ears, nose and lips, cooler shadows |
| 5 | Hair and beard | shaped locks or cards, never a smooth helmet ([hair research](../../../docs/research/hair.md)) | reads in the path-traced hero |
| 6 | Gear in its own files | `ctx.joint('neck', …)`, `ctx.joint('grip', { …, kind: 'grip' })`, `touches('helmet', 'head')` | `joints` pass, nothing floats |
| 7 | Focus | `art: { focal: 'head' }` | `assertArt`: strongest contrast on the face |

## Heads and busts: skull first
A head made of ellipsoids reads as a giraffe neck with eyes on the surface. Start from the CC0 anatomical base and stylise it
(`recipes/_lib/face/`, [face-base](../../../docs/research/face-base.md)).

| Stage | Code | Check |
|---|---|---|
| Skull: race warp of cranium, orbits, jaw, ears, neck | `skullOf(character, frame)`, `skullEdit` → `BustRecipe.skull` | `proportionCheck` bands (eye line, fifths, thirds, neck ÷ head, eyeball 24 mm) |
| Planes: forehead, temple, cheek, jaw, chin | `planeStrokes`, `Forms.planes` | raking light shows facets, not an egg |
| Muscles: brow, zygoma, masseter, jaw line, neck to sternum | `muscleStrokes` | no cylinder neck; traps slope into the shoulders |
| Features: lid fold, nasolabial, lip border, philtrum | `featureLines` (one table sculpts and declares the crease) | close-ups in `bun run t3d review` |
| Skin zones: lips, redness, beard shadow, brows, sockets | `zoneEdits` → `BustRecipe.zones` | focus on the face in greyscale |

A race declares its changes twice: a `FaceSpec` (what moves) and a `ProportionTable` (the bands it must land in, each with its reason).
Close-ups: `beauty(compiled, { window })`.

## Words → numbers
| Word | Value | Check |
|---|---|---|
| Heads per height | 7–7.5 realistic, 8 heroic, 5 brute, 3–5 stylised | `measures` on `head` |
| Eye line | vertical middle of the head | `ruler(compile(asset)).bounds('eye_*')` |
| Fifths | the head is 5 eye widths; one eye width between the eyes | `measures` with `between` |
| Thirds | hairline–brow, brow–nose base, nose base–chin equal | `measures` |
| Shoulders | about 2 head heights (M), 1.75 (F); typical, verify | `assertBetween` |

## Mistakes
- Wrinkles on a head whose jaw is the wrong size: masses first.
- Eyes too high, ears too low, neck too thin, shoulders too narrow (a child or a doll).
- A brow from pupil to outer corner, or a filled band under the hairs: a sticker. It starts over the inner corner of the eye, ends past the outer one, lies on the ridge's edge, is densest in the inner third and shows skin between the hairs (`browHairs` on `faceBrows` / `skullBrow`).
- Hair rooted on a field the face was sculpted over: buried in every heavy brow. Root it on the built skin (`skinFront`), and look at the heaviest face of the set.
- Lashes straight out of the face: wire past the far cheek in the hero. They lie along the lid, under 4 mm (`lashes`).
- The same noise everywhere, so nothing is focal.
- Perfect symmetry at LOD0: mirror the base, then add a scar or a hair part.

## Test it
```ts
import { it } from 'bun:test';
import { assertJointsFit, assertLodSilhouette, assertSize } from '@developerz.ai/ts23d/testing';
import { orc_bust } from './orc_bust.ts';

it('is a real head in size', () => {
  assertSize(orc_bust, { height: [0.55, 0.75] });
});
it('LOD2 keeps the outline', () => {
  assertLodSilhouette(orc_bust, 0.85);
});
it('gear fits', () => {
  assertJointsFit(orc_bust);
});
```

Not built: finger bones, jaw and blink on a model body, hair cards on a model head, cloth simulation in motion.
