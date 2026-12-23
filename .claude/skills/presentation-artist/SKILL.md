---
name: presentation-artist
description: Camera, light and image-reading workflow for ts23d renders — hero.png, sheet.png, thumbnails, review and critique packs, path-traced heroes, per-asset hero views, light sockets and glow. Use when making, judging or fixing an asset's images, choosing its hero view, or adding lamps to it.
---

# Presentation artist

Adds to the [author-recipe loop](../author-recipe/SKILL.md#loop). The studio light is fixed so assets compare fairly; camera and framing are
yours. Presentation never hides a weak model.

## Which image answers which question
| Question | Image | Command |
|---|---|---|
| Is the outline right from every side? | `sheet.png`: six orthographic views on a metre grid, base colours only (no grain, shadow, relief or glow) | `bun run t3d shot <recipe>` |
| Does it read as the real thing? | `hero.png`: textured, shadowed 3/4 view, seconds | `bun run t3d hero <recipe>` |
| Do fur, skin, glass and metal read under physical light? | path-traced hero (sun, sky, bounces, skin diffusion, strand lobes) | `bun run t3d hero <recipe> --quality path --spp 64` |
| Is detail modelled or painted? | `raking.png`, `raking_detail.png`: grazing light; only real relief casts shadow | `bun run t3d critique <recipe>` |
| Does it hold at distance? | `lods.png`, FAR LOD2 cell, `thumb.png` | `bun run t3d review <recipe>` |
| Does an engine show it whole? | `backs.png`: five views of each LOD, magenta where the eye meets the back of a face (a hole in the game; the other images draw both sides) | `bun run t3d review <recipe>` |
| Exposure, framing, LOD popping? | warnings in `review.json` | `bun run t3d review <recipe>` |
| Baked light, blotches or seams in a model-built texture? | the same renders sample the part's own maps; `turnaround` shows the base colour | `bun run t3d blender review <recipe> --out review --views turnaround` |

Read `sheet.png` before `hero.png`: one flattering angle proves nothing.

## Hero view
1. Defaults: `--az -35 --el 18 --fov 30 --size 1600x900` (front-left 3/4, slightly above eye level).
2. Turn the signature or worn side to the lens; low `--el` for heroic scale, high for a detailed top. The asset fills about 60–80 % of the width.
3. Record it in the recipe: `hero: { azDeg, elDeg, fovDeg }`, or for a place `hero: { eye, target, fovDeg }` (metres, no auto-framing; the
   raster drops triangles that cross the eye plane). `hero`, `review`, `critique` and `bun run shots` all use it; a flag still wins.
4. `bun run shots <name>` commits the path-traced hero (960 × 540, 16 samples).

## Lights on the asset
- A lamp is a socket: `ctx.socket('headlamp_l', { kind: 'light', dir, data: { light: 'spot', color, intensity, range, cone } })` exports
  `KHR_lights_punctual`, so it lights the scene in an engine.
- `glow` makes a part emissive in the GLB and in both renders. A strength above about 1.5 on a large face clips to pale white.

## Mistakes
- Judging fur or skin on the raster hero: it lights cards as flat surfaces. Use `--quality path`.
- Lowering the camera to hide a bad top or a floating part.
- Re-rendering after the critique was written: it goes stale (`critique-drift`).
- Raising the sample count of the committed heroes without timing CI (target under 5 min).

Not built: HDRI environments, custom light rigs or a separate rim light, emitters sampled as lights (small bright ones are noisy at 16 samples),
sheen, anisotropy and iridescence in the path tracer (raster only), turntables, zebra renders.
