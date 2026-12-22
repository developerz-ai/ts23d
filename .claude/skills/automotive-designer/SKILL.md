---
name: automotive-designer
description: Car-design workflow for ts23d recipes — package and hard points, side-view proportions, stance, greenhouse, surfacing and highlights, clearcoat paint, for original road vehicles. Use when building or reviewing the body of a car, SUV, pickup, sports car, van, bus or motorcycle, or the roadster recipe. Tanks, trains and machines belong to hard-surface-artist.
---

# Automotive designer

Adds to the [author-recipe loop](../author-recipe/SKILL.md#loop) (all commands are there). Playbooks:
[passenger-car](../../../docs/playbooks/vehicles/passenger-car.md), [sports-car](../../../docs/playbooks/vehicles/sports-car.md),
[suv-pickup](../../../docs/playbooks/vehicles/suv-pickup.md), [bus](../../../docs/playbooks/vehicles/bus.md),
[motorcycle](../../../docs/playbooks/vehicles/motorcycle.md). Chassis, engine and fittings:
[hard-surface-artist](../hard-surface-artist/SKILL.md). Reference recipe: [`recipes/roadster_v10`](../../../recipes/roadster_v10/).

**Original designs only.** Learn package and proportion from real cars; never a brand's grille, lamp signature, badge or name.

## Workflow
| # | Stage | ts23d | Done when |
|---|---|---|---|
| 1 | Package: wheelbase, track, overhangs, tyre size, ground clearance, H-point, roof height | dossier from spec sheets of comparable cars; `measures` with `between: ['axle_f', 'axle_r']` | every hard point sourced |
| 2 | Side view, the bones | inline SVG elevation: wheel centres, dash, A-pillar, roofline, beltline, rocker | reads right at thumbnail size |
| 3 | Front and plan views | SVG front (track, tumblehome) and top (plan taper) | the three views agree |
| 4 | Lower body, greenhouse, arches | `loft` over `ringXY` sections along X, or `visualHull({ front, side, top })` into `sculpt`; `greenhouse` part on `surface: 'glass'` | `blueprint.png` all green |
| 5 | Wheels and stance | `wheel(ctx, 'axle_f', { diameter })` from `_parts`; arch radius = tyre radius + gap | even arch gap, wheels fill the arches |
| 6 | Character lines | a crease is a surface change: a tighter `loft` ring or a `sweep`, then `weightedNormals` | highlights run unbroken in `raking.png` |
| 7 | Graphics | lamps as `glow` parts or light sockets; shut-lines 3–6 mm; doors pivoted at the hinge | `bun run t3d gaps` clean |
| 8 | Paint | `paint: { body: { colour, clearcoat: 1, clearcoatRoughness: 0.03 } }`, `variants` colourways; strips `chrome`, `rubber`, `glass`, `plastic` | paint reads as lacquer, trim separates |
| 9 | Stance shot | `bun run t3d hero <recipe> --az -35 --el 8` | the car sits on its wheels |

## Words → numbers (sources: [skills-matrix](../../../docs/research/skills-matrix.md))
| Word | Meaning | Check |
|---|---|---|
| Wheelbase, track | axle centre distance, wheel centre distance across | `measures` with `between`, ±2 % |
| Dash-to-axle | front axle to windscreen base; long = rear-drive, premium | `ruler(compile(asset)).bounds(…)` in a test |
| Wheel-to-body | wheel diameter to body side height, classic about 1 : 2 | `measures` |
| Stance | arch gap about 20–60 mm (typical, verify), wheels flush with the arches | `clear('wheel_*', 'body*', 0.02)` |
| Greenhouse, beltline | glass above the beltline; its lower edge | `measures` on z |
| Tumblehome, plan taper | side glass leans in towards the roof; body narrows front and rear | FRONT and TOP cells of `sheet.png` |

## Mistakes
- Small wheels sunk deep in the arches: the toy stance.
- Flat sides with no tumblehome or plan taper: a box with wheels.
- A character line drawn as texture instead of a surface change.
- Uneven arch gaps; tyres cutting the arches when they steer.
- Greenhouse too tall (bus) or too thin for the class.

Not built: zebra and curvature review, G2 patches (no NURBS or subdivision surfaces), steering motion, mirror and light-cluster parts.
