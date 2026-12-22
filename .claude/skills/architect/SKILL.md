---
name: architect
description: Building workflow for ts23d recipes — programme, massing and setbacks, storey heights, bay grids, facade rhythm, recessed openings, roofs, stairs and door sizes at human scale. Use when building or reviewing a house, apartment block, shop, station, tower, bridge or wall, or using mass, facade, setbacks, opening or roof. Streets and blocks made of several buildings belong to environment-artist.
---

# Architect

Adds to the [author-recipe loop](../author-recipe/SKILL.md#loop) (all commands are there). Playbooks:
[house, apartment-block, shop-front, station-platform, bridge, fences-walls, road-kerb](../../../docs/playbooks/README.md#buildings-and-infrastructure).
The output is a GLB of a building: codes below are realism checks, never compliance advice. Real landmarks are fine as named public
subjects.

## Workflow
| # | Stage | ts23d | Done when |
|---|---|---|---|
| 1 | Brief: type, era, region, construction, storeys | dossier with a drawing or photo per elevation | era and region fixed |
| 2 | Programme: floor → use → height | dossier table; retail ground floor differs from the flats above | storey heights stated |
| 3 | Orientation and footprint | +X = principal facade; `real.length × width` | footprint sourced |
| 4 | Massing | `mass({ size, at, color, strip })`, `setbacks` for towers, `roof` (gable, hip, mansard…) | L × W × H and the 1.8 m figure right on `blueprint.png` |
| 5 | Bay grid | one constant; grammar `'pier:0.6 \| {win:1.4 \| pier:0.6}* \| pier:~'` ([split grammar](../../../docs/idea/09-kinds.md#split-grammar)) | openings align floor to floor |
| 6 | Facade: base, middle, top | `facade(ctx, { prefix, footprint, floors, floorHeight, grammar, ground, sides })`, `opening` (sill, lintel, panes) | windows recessed 0.1–0.3 m |
| 7 | Envelope at true scale | `mass` masonry courses, `tiled` roofs; strips `brick`, `stone`, `slate`, `concrete`, `glass` | a brick course is about 75 mm, nothing stretched |
| 8 | Stairs, doors, guards | steps from `box` in a loop (no stairs part yet); `_parts`: `panel_door`, `casement_window`, `railing`, `ladder` | `measures` on door height and step rise |
| 9 | LOD0 detail | gutters and downpipes (`pipe`), cornices (`sweep`), lettering (`text`) | `raking.png` shows relief |
| 10 | Weathering by exposure | `weather()`: moss on the shaded side, streaks; `grime` splash zone at the base | wear follows water |

## Words → numbers (sources: [skills-matrix](../../../docs/research/skills-matrix.md))
Typical values, verify per country and era.

| Thing | Value |
|---|---|
| Storey, floor to floor | 2.7–3.2 m residential; 3.5–4.5 m retail ground floor |
| Step (Blondel) | 2 × rise + going ≈ 630 mm (550–700 accepted) |
| Private stair (England, Part K) | rise ≤ 220 mm, going ≥ 220 mm, pitch ≤ 42°, headroom ≥ 2.0 m |
| Door leaf | 2.0–2.1 m high, 0.8–0.9 m wide |
| Window sill, guard | sill 0.8–1.0 m; balustrade ≥ 0.9–1.1 m |

## Mistakes
- Flush windows: they read as a texture on a box.
- Doors and steps scaled to the building instead of to people.
- Equal storey heights over a retail ground floor.
- A window grid that drifts between floors.
- A flat roof with no drainage in a rainy climate; no gutters at LOD0.
- LOD2 that loses the roofline: drop openings to colour, keep massing.

Not built: stairs and gutter parts, room or area model, headroom and daylight checks, enterable interiors.
