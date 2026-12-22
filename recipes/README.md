# recipes/ — one folder per asset

| In `recipes/<name>/` | What |
|---|---|
| `README.md` | the dossier: write it BEFORE the recipe (template below); `sources` and `real.measures` are copied from it |
| `<name>.ts` | the recipe; big assets split into sibling modules |
| `out/<asset>/` | committed renders and `manifest.json`: `bun run shots <name>` writes them, the gate compares them with a fresh compile |

`bun run t3d new <name>` writes the first two, ready to build. `_lib/` and `_parts/` hold code shared between recipes: search [`_parts`](_parts/README.md) before writing geometry.

Photos are linked, never committed (licences); downloads go to `tmp/refs/<name>/` (gitignored). `bun run readmes` writes the preview block between the `t3d:preview` markers: never edit it by hand.

## Template

```md
# <Name> — <variant / year>

## Identity
Variant chosen and why (one line). What makes it THIS object: the 3–5 signature features.

## Specs
| Dimension | Value (m) | Source |
|---|---|---|
| overall length | 6.316 | <url> |
| width | 3.56 | <url> |
| height | 3.00 | <url> |
| road wheel diameter | 0.80 | <url> |

## Photos (by view)
| View | URL | Notes |
|---|---|---|
| side elevation | <url> | scale reference: wheel diameter |
| front 3/4 | <url> | |
| top | <url> | |
| detail: <thing> | <url> | |

## Parts the engine needs
`turret` (yaw), `gun` (pitch), `road_wheel_*` (spin) …

## Open questions
What the sources disagree on, and which value was chosen.
```
