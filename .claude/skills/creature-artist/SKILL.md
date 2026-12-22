---
name: creature-artist
description: Animal and creature workflow for ts23d recipes — real anatomy, stance, weight support, muscles, coat, swimming and chain-bodied animals, original fantasy beasts, and when to use the image-to-3D model tier. Use when building or reviewing an animal, fish, snake, octopus, dragon, monster or beast. Human-proportioned characters belong to character-artist.
---

# Creature artist

Adds to the [author-recipe loop](../author-recipe/SKILL.md#loop) (all commands are there). Numbers:
[animal-species-sheets](../../../docs/research/animal-species-sheets.md) (12 species),
[animal-anatomy](../../../docs/research/animal-anatomy.md) (rules with sources). Part tree, muscle list, LOD bands:
[characters-creatures playbook](../../../docs/playbooks/characters/characters-creatures.md). Original designs only; never a creature from an IP.

## Pick the route
| The asset | Route | Start from |
|---|---|---|
| A realistic animal or beast, with a GPU or a Meshy key | model tier: image → mesh → Blender steps | [model-tier guide](../../../docs/guides/model-tier.md), `recipes/wolf_hybrid` |
| The same without a GPU or key; a stylised animal | `defineCreature` (bones, muscles, fur cards, skinned clips) | `recipes/wolf`, `recipes/fox` |
| Not four legs and a head: fish, shark, snake, octopus, many necks | `defineBodyPlan` | [below](#bodies-built-from-chains) |
| An invented beast | `sculpt` over your own skeleton, or either route above | `recipes/dragon`, `recipes/dragon_hybrid` |

## Workflow (code route)
| # | Stage | ts23d | Done when |
|---|---|---|---|
| 1 | Purpose: what it eats, how it moves, where it lives | dossier "design intent" | one function per body part |
| 2 | Borrowed anatomy: every part maps to a real animal with measurements | dossier table: shoulder height, body length, mass | every part sourced |
| 3 | Skeleton and stance | the `creature` plan, or `ctx.bone` chains from your own joints | the side view reads as SVG |
| 4 | Outline from drawings | `visualHull({ front, side, top })` spread into a `sculpt` edit | the side view names the creature |
| 5 | Bones and masses: deep narrow ribcage, loin, pelvis, oval neck | `superellipsoid`, `ellipsoid`, `roundCone`; blends 0.15–0.3 × radius; `kernel: 'cubic'` | canid chest depth ÷ width ≥ 1.25; centre of mass inside the feet |
| 6 | Muscles origin → insertion over the bones; landmarks (scapula, withers, elbow, ischium); jaw its own part | `build.muscle` on the kind, `crease` strokes for separations | landmarks show in `raking.png`; `connections` finds no seam |
| 7 | Surface | strips `fur`, `fur_neutral`, `reptile_scales`, `dragon_scales`; fur cards; relief graded back → belly | scale size grades |
| 8 | Wear | scars, dust on the belly, `grime` | tells where it lives |

## Words → numbers
| Word | Meaning | Check |
|---|---|---|
| Plantigrade, digitigrade, unguligrade | heel down (bear); on toes, hock at 0.25–0.3 of the height (dog, cat); on hoof tips (horse one hoof, deer two + dewclaws) | feet touch at every LOD |
| Orbit angle | the eye opening faces about 25° off +X on a cat, 40° dog, 65° horse | `family` or `face.orbit` on the kind |
| Fore share | weight on the forelimbs: dog 0.60, horse 0.57–0.60, most quadrupeds 0.55–0.65 | `defineCreature` checks it |
| Support | the centre of mass projects inside the feet | `assertCentreOfMassInside`, `assertUprightOnGround` |
| Allometry, wing loading | limbs thicken faster than length; wings must lift the mass | `defineCreature` checks both |
| Mass | volume × density | `real.mass`, gate `mass` ±15 % |
| Duty factor | share of the stride a foot is down: above 0.5 walk; order LH → LF → RH → RF | gate `gait` |

## Bodies built from chains
A `defineBodyPlan` spec is a trunk chain plus child chains: `repeat: { kind: 'mirror' }` for paired fins, `{ kind: 'radial', count: 8 }` for
arms. `medium: 'water'` for swimmers turns off ground rules and turns on the `swim` gate. Motion comes from sourced numbers
([research](../../../docs/research/swim-and-tentacle-animation.md)).

| Body | Clips | The check that matters |
|---|---|---|
| Shark, tuna, trout, eel | `swimClips(plan, { chain: 'spine', preset })` | `swim`: Strouhal 0.20–0.40, stride 0.40–0.80, slip 0.50–0.90, tail 0.13–0.24 L, wave runs head to tail |
| Snake | `snakeClips(plan, { chain: 'spine' })` | no sliding on `slither`; do not ship `sidewind`: it misses its foot-lock target |
| Many necks | `hydraClips(plan, { necks, heads, seed })` | `chain-cross`: necks never pass through each other |
| Octopus | `octopusClips(plan, { arms, seed, mantle })` | `chain-cross`; at most 45.6° of twist per joint (`T3D_DEFORM_TWIST`) |

Speed comes from tail-beat frequency, never from a bigger swing. A shark's upper jaw moves forward while the mouth closes.

## Mistakes
- Parts of many animals bolted together with no function: a collage.
- The hock read as a knee and bent the wrong way.
- Forward-facing eyes on prey; one hoof on a cow or deer; four toes on a bear; the default tail (0.37 L) left on a short-tailed species: set
  `family` or `tail`.
- Wings too small to lift the body; a neck too thin for the head; deer legs under four tonnes.
- One scale size everywhere, no calm area on the flank.
- Claws and teeth resting on the surface: sink them into the toe or gum.
- Perfect symmetry at LOD0: mirror the base, then add deliberate asymmetry.

## Test it
```ts
import { it } from 'bun:test';
import {
  assertCentreOfMassInside,
  assertLodSilhouette,
  assertUprightOnGround,
} from '@developerz.ai/ts23d/testing';
import { wyvern } from './wyvern.ts';

it('stands on its feet', () => {
  assertUprightOnGround(wyvern);
  assertCentreOfMassInside(wyvern);
});
it('LOD2 keeps the outline', () => {
  assertLodSilhouette(wyvern, 0.85);
});
```

Not built: insects and other exoskeletons, hybrid skeletons (centaur, naga), ghosts and elementals, feather cards.
