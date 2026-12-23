# 04 — Materials: the idea

**Every asset shares one texture set, a trim sheet, tinted by vertex colour.** One set for everything means few draw calls
and a repaint that is a recipe edit instead of a new texture. The reference (layout, every strip with its values, `defineMaterial`, `tex` graphs,
CC0 sets) is [architecture/materials.md](../architecture/materials.md). Workflow: [material-artist](../../.claude/skills/material-artist/SKILL.md).

Exceptions, each opt-in: a model-built part with its own maps ([ADR 016](../decisions/016-textured-parts.md)), the baked hero tier
([ADR 012](../decisions/012-hero-texture-tier.md)), the AI finish layer ([22](22-ai-finish.md)).

## How a surface gets its look

| Layer | What it carries | Say it with |
|---|---|---|
| Strip | grain, joints, relief, roughness, metal; UVs in world metres, so faces mapped at true scale (`tiled`, `mass`) show the same brick size | `strip: 'oak'`, `defineMaterial` |
| Vertex colour | hue on classic strips and paint; `NATURAL` (white) on library strips, which carry their own colour | `color: hex('#4b5320')`, `definePalette` |
| Paint slot, finish, optics | liveries, clearcoat, sheen, glass and liquids | `paint`, `finishes`, `optics` ([02](02-dsl.md#finishes-and-optics)) |
| Wear on the geometry | rust below bolts, chips on convex edges, dust, moss, mud | `weather()` ([18](18-weathering.md)), `grime`, `bakeAo` |

```ts
import { box, grime, hex, type Mesh } from '@developerz.ai/ts23d';

export const hull = (): Mesh =>
  grime(box({ size: [6, 3, 1.5], color: hex('#3f5b3a'), strip: 'steel_painted' }), { ground: 0.6 });
```

`grime` measures `ground` from the mesh's own base, not from world z = 0. Shipped palettes: `palettes.victorianRail`, `.artDeco`, `.modernGlass`, `.harbour`.

## The chain material artists use

Noise and shapes → **height** → normal, cavity, curvature → masks → albedo, roughness, metal. Height comes first and drives the rest; three unrelated
noises never look like one material. Roughness variation reads as material more than colour does. `tex` graphs and the built-in painters both work this way.

**Two kinds of edge wear.** A strip is shared and tiles, so the texture cannot know where this mesh's edges are. Wear inside the pattern (brick arrises,
plank ends) belongs in the strip: the `wear` dial or `tex.edgeWear`. Wear on the object's own edges belongs on the geometry: `weather()` chips.

## Shader sources

`threeMaterialSource(hints)` prints a three.js TSL node material, `godotShaderSource(hints)` a `.gdshader`, with the same hints: `wind: { strength }`,
`windowGlow: { color, ratio }`, `wear: { amount }`. They are a starting point your project owns; the GLB looks right without them.

## Image sources

Code paints the base; an image adds what code paints badly: signage, logos, photo-scanned surfaces.

- CC0 photo sets become strips, pinned by sha256: `bun run textures search <words>`, then `bun run textures add <id>` (this repository).
- A cell takes `{ image: Uint8Array }` instead of a recipe: a decal.
- Generated images come through an `image` adapter ([08](08-neural-adapters.md)); [kubeez.com](https://kubeez.com) is the hosted option (a partner, disclosed there).

Images are inputs, never the only path: the sheet paints without them.

## Known limits

- A strip row is 64 px tall at 4096²: detail finer than about 8 mm across the grain is lost.
- `box` stretches V over the whole face; use `tiled` or `mass` for tall walls.
- From afar an engine averages the whole sheet. Files therefore hold dark and coloured strips raised to about the brightness of
  the rest, and the vertex colours carry the difference ([raised rows](../architecture/materials.md#raised-rows-colours-that-hold-from-afar)):
  a road stays dark, at most 1.7 times too bright instead of 10. A strip whose brightest texels are far above its mean gains less
  (`grass` 2.9 times, `lava` 16).
- A GLB and its sheet go together. Another texture put in the sheet's place shows the raised vertex colours, which are too dark for it.
- PNG only: no export profile writes KTX2.
- Not built: a worn-edge strip mapped onto bevels, floating `decal()` quads, a roughness-variation gate, vertex-colour alpha.
