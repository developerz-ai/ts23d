---
name: concept-artist
description: Design exploration in text for invented ts23d assets — brief, silhouettes as inline SVG, shape language, value groups, seeded variants, handoff dossier. Use when the asset is invented rather than real (sci-fi, fantasy, stylised), when choosing between design options before modelling, or when a critique calls the silhouette or shape language weak.
---

# Concept artist

Replaces step 1 of the [author-recipe loop](../author-recipe/SKILL.md#loop) for invented things. An agent cannot paint pixels, but SVG is
drawing as text ([Drawing with SVG](../../../docs/idea/02-dsl.md#drawing-with-svg)) and a family with seeds is a page of thumbnails. Every
design is original: no IP's characters, ships, logos or signature shapes.

## Workflow
| # | Stage | ts23d | Done when |
|---|---|---|---|
| 1 | Brief: function, world, scale, mood, 3 keywords | "design intent" section of the dossier | written before any geometry |
| 2 | Real precedents, and scale anchors (a door, a person, a container) | dossier links per part | every major part has a real precedent |
| 3 | Many silhouettes | `defineFamily` with params for the big shape decisions; one `bun run t3d shot` per variant, READ the FAR LOD2 cell | at least 6 options compared on outline alone |
| 4 | Shape language: circle = friendly, square = stable, triangle = dangerous | `art: { shape: 'friendly' \| 'stable' \| 'aggressive', focal: '<part>' }` | `assertArt` agrees |
| 5 | Drawings | inline SVG side, front, top; `extrudeSvg` for plates, `visualHull` for organic forms | the side view names the thing in black |
| 6 | Value groups: light, mid, dark per part | `definePalette` with roles | the focal part holds the strongest contrast |
| 7 | Rough 3D | `box` / `prism` / `sculpt` block-out, `bun run t3d hero` | the design reads in 3/4 |
| 8 | Handoff | dossier: part list with sizes, materials, motion, signature details; `bun run t3d blueprint` | another skill can build it without asking |

Optional concept images from an image model (needs a configured `image` adapter): `bun run t3d concept <recipe.ts> --variants 4`, or
`bun run t3d concept <brief.md>` before there is a recipe; prompts and seeds land in `concept.ts`.

## Checks
| Question | Check |
|---|---|
| Does the outline match the drawing? | `assertSilhouetteMatches(asset, view, mask, 0.8)` against a mask PNG |
| Does it survive distance? | `assertLodSilhouette(asset, 0.85)` |
| Focal point, shape class, calm area (at least 25 %)? | `assertArt(asset)` ([16](../../../docs/idea/16-art-as-text.md)); the critique pack draws them as `silhouette.png`, `value.png`, `detail.png` |

Rules of thumb: three size tiers of shapes, roughly 60 / 30 / 10 % of the area; one dominant curve through the design; exaggerations declared
as numbers (`jaw ×1.35`).

## Mistakes
- Surface detail while the silhouette is undecided.
- Options that differ only in colour or decals.
- Shape language mixed at random; even detail everywhere, so nothing is focal.
- No scale anchor: doors, hatches and seats sized for nobody.
- A silhouette that echoes a famous IP.

Not built: `bun run t3d shot` overlays against a reference, many seeded thumbnails in one build.
