# Research — Hair: how studios make it, and what ts23d builds

**Real-time hair is one of three things: alpha-tested cards (the game standard), sculpted shells
(stylised games, and every engine's far LOD), or rendered strands (film, and since about 2019 the
top LOD in some AAA engines).** ts23d builds cards and sculpted shapes; section 0 is what exists, the
rest is how studios do it, with sources (2026-11). Claims without a fetched source are marked
*(unverified)*.

Related: [`docs/idea/10-sculpting.md`](../idea/10-sculpting.md) (SDF edit lists),
[`docs/architecture/gltf-capabilities.md`](../architecture/gltf-capabilities.md),
[`surfaces-volumes.md`](surfaces-volumes.md) (fur shells, scales, other surfaces).

## 0. In ts23d

| Piece | Where | What it does |
|---|---|---|
| Flow field | `src/passes/hair-flow.ts` | `hairFlow(mesh, seed)`: per-vertex tangent, seeds projected to the tangent plane, Jacobi-smoothed over the welded vertex graph; `chainSeed` (bone chains + gravity); `flowDivergence` (a combed coat is ≈ divergence-free) |
| Cards | `src/passes/hair-cards.ts` | `hairCards`: Poisson-disk roots per zone density, bent 2–8-segment strips along the flow (lift, bend, droop, roll), roots buried `sink` under the surface (Newton steps onto a `field` when given), skin colour root → tip, per-card value jitter, UVs into strand cells. `fold` gives a card a V section (centre line raised over its edges, normals leaning out: a lock, not a ribbon; 4 tris per segment instead of 2); `tint` shifts the hue toward the tip (sun-lightened ends). A step pushed out of the `collide` solid steers on from where it went, so strands slide round a head instead of sawtoothing |
| Strand atlas | `src/material/strands.ts`, `creature.ts` | `fur_clumps` / `hair_clumps` project strips (`defineMaterial(CREATURE_MATERIALS.…)`), 8 cells each: undercoat, agouti guard (grey base, pale band, dark tip), hair (3 cells), wisp (2 cells: 6 stray strands for flyaways and hairline edges), beard. Each cell is 1–3 sub-clumps: strands start spread (dense root) and converge on their sub-clump's tip, the outer ones shorter, so a card ends in pointed locks with alpha gaps. Strand cores never go under one texel (thinner tips fall under the 0.5 alpha cut and the lock stops short: the 2048² preview row is only 23 px across the band). Hair coverage at 2048²: ≈ 0.75 at the root → 0.5 mid → 0.3 at 80 % → 0.1 at the tip. Hair goes in a strip row split into cells, not in the 256 px cells (§10.4's choice), because only strips can be added without a sheet-layout change. Parts on it use `surface: 'cutout'`: one draw |
| Creature fur | `src/kinds/creature-fur.ts`, `creature-head-fur.ts`, `creature-surface.ts` | `creatureFur(body, bones, spec, { lod, rng, field })`: dense undercoat lying ≤ 10° plus agouti guard hair in clumps of 5 (shared tips), lengths from the grey wolf's winter coat (mane/back 60–110 mm, flanks 20–40 mm, legs 10–15 mm) × `coat` ÷ 0.03, family zones (mane, throat, cheeks, elbows, breeches, tail); `creatureHeadFur` (head frame: short skull/muzzle fur, cheek ruff, bare nose/lips/eyes/ears); `furLie` + `relief(…, lie)`: flow-advected noise locks under the cards (built and tested, not on by default: the chain-seeded lie flips at chain hand-overs and QA `connections` reads the resulting relief folds as seams). Wolf ≈ 2.2k body + 0.3k head cards at LOD0, ¼ at LOD1 (×2 wider), none at LOD2 |
| Head hair | `src/kinds/head-cards.ts`, `recipes/_lib/face/hair-cards.ts` | `scalpCards` / `cardHair`: layers over a sculpted cap painted hair colour (the scalp layer and the LOD2 helmet): dark flat base clumps, folded mid locks clumped in 2–4, long top locks for volume, wisp flyaways, a hairline edge band, beard, moustache; a per-style `segments` (long hair 8). `bustHairFields(bust, lod)` roots the cards on the skull the head is meshed from (`bustScalp`) and collides them with the whole stage-2 bust (skin, ears, outfit); `skullHairline(SK, …)` draws the hairline from the skull landmarks (trichion above the glabella, receding temples, nape, a clearance round each ear root → helix tip). Styles in `recipes/{human,elf,goblin,orc}_head/hair.ts`: human side parting with a crown whorl; elf centre parting, long hair swept behind the ears to the shoulders with a shield solid in front of the face; goblin sparse wisps on the crown and behind the ears |
| QA | `src/qa/fur-silhouette.ts` | `furSilhouette` / `furSilhouetteCheck` (`T3D_FUR_SILHOUETTE`: coated ÷ bare outline length per zone, five axis views, ≥ 1.5×); `cardRootProof` (every buried root inside the parent solid: the floating-parts/gaps exemption by proof, not by name) |

Limits: one alpha per texel only (`COLOR_0` alpha is always 1), no scalp-coverage or penetration gate,
no eyelash or brow cards, no AO baked into the inner layers (layer tone stands in: base 0.45–0.75,
outer 0.85–1.2). A finish is opaque-only, so cards get no `KHR_materials_anisotropy` highlight.

## 1. The three representations

| Representation | What it is | Who uses it | Cost driver |
|---|---|---|---|
| **Strands** | 10⁴–10⁵ curves, each a polyline with a width, shaded as fibres | Film; Unreal Groom LOD0; Frostbite; TressFX | strand count × points; transparency (order-independent) |
| **Cards** | A few hundred to a few thousand alpha-tested ribbons, each textured with a *clump* of strands from an atlas | Almost every shipped game character | overdraw (layers of alpha), card count, sorting |
| **Mesh / shell** | One closed or open surface shaped like the hairstyle, painted with strand bands | Stylised games (hand-painted), all far LODs ("helmet") | triangles only; no alpha |

Evidence for the chain:
- A human head has roughly 100k–150k strands; ~25 % of the render time of *Final Fantasy: The
  Spirits Within* went to the main character's hair (Scheuermann, ATI, GDC 2004, slide 3).
- Epic: a groom "can have multiple levels of details (LODs) and each can use a strand, card, or mesh
  for their representation" ([Setting up cards and meshes](https://dev.epicgames.com/documentation/en-us/unreal-engine/setting-up-cards-and-meshes-for-grooms-in-unreal-engine)).
- MetaHuman's hair component defaults to **strands at LOD 0 and cards at every other LOD**; forcing
  cards everywhere improved performance by roughly 20–30 % in typical scenes (Epic,
  [Hair Groom Component for UEFN](https://dev.epicgames.com/documentation/en-us/metahuman/hair-groom-component-for-unreal-editor-for-fortnite)).
- Frostbite: "the current standard in the game industry is to use so-called hair cards"; its strand
  system simulated and rendered ~10,000 strands in the demo, ~25 points per strand on a long-hair
  asset, with a single-scattering BSDF based on Marschner 2003
  ([Frostbite blog part 1](https://www.ea.com/frostbite/news/frostbite-hair-rendering-and-simulation),
  [SIGGRAPH 2019 slides](https://www.advances.realtimerendering.com/s2019/hair_presentation_final.pdf)).
- AMD TressFX (*Tomb Raider*, 2013) rendered strands with order-independent transparency through
  per-pixel linked lists; later versions sort only the front *k* fragments per pixel and blend the
  rest unordered (AMD GDC 2013/2014 talks, via [slides](https://www.slideshare.net/slideshow/gs4147-billbilodeau/28502778),
  [TressFX 3.1](https://gpuopen.com/tressfx-3-1/)).

Strands need an engine renderer (a compute rasteriser or OIT) that no plain glTF reader has. **For a
GLB, cards and shells are the portable forms; strands are the source data.**

## 2. Hair cards: how they are built

### 2.1 The atlas
A card does not show one hair; it shows a **clump**: a strip of 5–50 strands painted into a texture
cell, with a transparent background. The atlas holds a range of clump types:

| Cell type | Look | Where on the head |
|---|---|---|
| Dense / base | wide, nearly opaque, few gaps | scalp layer, hides skin |
| Mid | medium density, defined strands | volume layers |
| Fine / tips | sparse, thin, tapered ends | outer layer, silhouette |
| Flyaways | 1–3 stray strands | last, on top |
| Special | braids, curls, buns, eyebrow tufts, lashes | as needed |

Practitioner workflow (Calvin Verhoolen, [80.lv](https://80.lv/articles/techniques-for-game-character-hair-creation),
2018): plan the atlas by painting first; long hair uses a **2:1** texture; density falls off across the
sheet; strands are grown on planes above a ground plane (XGen guides with clumping and noise), baked
into the plane, then the plane is cut into cards. A ~40k-polygon hairstyle is "quite heavy for hair".

### 2.2 Texture channels
No single standard, but the same set recurs across tools and engines:

| Channel | Content | Use in the shader | Sources |
|---|---|---|---|
| **Alpha / coverage** | strand mask | alpha test (cutout) or dithered opacity | all |
| **Depth / height** | per-strand depth inside the clump | fake parallax, depth-offset (pixel depth), AO in clumps | Unreal Cards panel; 80.lv; HairTG |
| **Root → tip gradient** | 0 at the root, 1 at the tip | darker roots, lighter tips, alpha erosion toward the tip | Simple Hair Cards, HairTG (product pages) |
| **ID / seed** | random per strand | per-strand colour/roughness variation, breaks repetition | Unreal `Attributes: RootUV / CoordU / Seed`; 80.lv |
| **Flow / tangent** | strand direction in tangent space | anisotropic highlight direction | Unreal `Tangent` slot; HairTG; Simple Hair Cards |
| **Colour / roughness** | optional albedo | when not tinted by a parameter | Unreal `Material: Color / Roughness` |

Unreal's Cards panel lists exactly: **Depth, Coverage, Tangent, Attributes (RootUV / CoordU / Seed),
Material (Color / Roughness), Auxiliary**; a "Compact" layout packs more attributes into fewer
textures ([Epic](https://dev.epicgames.com/documentation/en-us/unreal-engine/setting-up-cards-and-meshes-for-grooms-in-unreal-engine)).
Commercial Blender/Substance tools export the same family: Simple Hair Cards (Color, Alpha,
Roughness, Specular, Flow, Height, Root/Tip), HairTG (Mask, Alpha, ID, Depth, Flow, Root/Tip)
([Superhive](https://superhivemarket.com/products/simple-hair-cards),
[FlippedNormals](https://flippednormals.com/product/hairtg-hair-fur-287); product pages, not run).

### 2.3 Card generation from strands
Every studio pipeline is a variant of: **grow strands → cluster into clumps → fit one card per clump
→ bake the clump's strands into an atlas cell → assign the card UVs to that cell**.

- **Unreal Hair Card Generator** (experimental, Dataflow graph): `GenerateCardsClumps →
  GenerateCardsGeometry → GenerateCardsTextures`; per filter: *Num Clumps, Num Flyaways, Num
  Triangles, Num Textures*; multi-card clumps make **3 cards each**; triangles are distributed by each
  card's strand count and coverage; each LOD is a separate element and can reduce cards from the
  previous LOD; texture islands are shared by several cards
  ([Epic](https://dev.epicgames.com/documentation/en-us/unreal-engine/hair-card-generator-for-grooms-in-unreal-engine)).
  For card-to-groom skinning, a "Generated" guide runs through the middle of each card ("assumes the
  input geometry is made of triangle bands").
- **Houdini**: Hair Card Generate "assign[s] groups of nearby curves to clusters and then generates
  polygon cards for each cluster", and can work from the **guides alone**; Hair Card Texture builds the
  materials and default strips ([SideFX docs](https://www.sidefx.com/docs/houdini/fur/haircards.html)).
  Community HDAs bake per card so a card doesn't catch its neighbours' strands
  ([80.lv](https://80.lv/articles/houdini-hair-cards-for-game-meshes/)).
- **Blender** hair curves + geometry nodes ship node groups for *Generate / Interpolate / Clump /
  Frizz / Curl / Braid Hair Curves* ([manual](https://docs.blender.org/manual/en/latest/modeling/geometry_nodes/hair/index.html));
  add-ons (Keratin, Simple Hair Cards) then fit cards and bake atlases.
- **Curve-based card tools** (GS CurveTools for Maya, FiberShop and similar; *not fetched*): the
  artist draws curves on the head; each curve extrudes a card ribbon with width/twist/taper
  controls, UV-mapped to an atlas region chosen per card. This is the hand-placement workflow most
  game artists use; it is a sweep along a curve with a width profile.

### 2.4 Layering a haircut
From the 80.lv breakdown and common practice: (1) **scalp / base** layer of dense cards that hides
the skull with no see-through gaps, often over a painted scalp texture; (2) second and third volume
layers, leaving negative space between them for depth; (3) fine detail along the flow; (4)
**flyaways last** to break the silhouette. Vertex AO is baked into the cards to darken the inner
layers ([80.lv](https://80.lv/articles/techniques-for-game-character-hair-creation); ATI 2004 also
used **per-vertex AO** for self-shadowing).

### 2.5 LOD
- 80.lv: reduce the base layer first (it is the most covered); **drop flyaways at LOD1**.
- Epic Hair Card Generator: per-LOD elements; either reuse the previous LOD's textures with fewer
  triangles or regenerate with new islands ([tutorial](https://dev.epicgames.com/documentation/unreal-engine/creating-hair-cards-and-lods-using-hair-card-generator)).
- Far LOD: a closed **helmet mesh** (Unreal's third representation), opaque, painted.

## 3. Transparency: cutout, blend, dither, coverage

| Method | How | Pros | Cons |
|---|---|---|---|
| **Alpha test (MASK)** | discard below a cutoff, depth-write on | no sorting, deferred-friendly, shadows correct | aliasing, shimmer; thin strands vanish at distance |
| **Alpha blend** | sorted back-to-front | soft edges | sorting artefacts; no depth write; costly overdraw |
| **Opaque + blend, multi-pass** | ATI 2004: pass 1 alpha-test opaque texels with Z write; pass 2 blended back faces (no Z write); pass 3 blended front faces; plus a Z-prime pass for early-Z | soft edges on a solid core | engine-side render setup; 3–4 passes |
| **Static draw order** | ATI 2004: a **static index buffer ordered inside → outside**, computed offline, sorting connected patches not triangles | free at runtime; works for heads | breaks for dangling ponytails (handled separately) |
| **Dithered + TAA** | alpha test against a per-pixel/per-frame dither pattern, TAA resolves it into soft coverage | Unreal's default for hair ("what Epic … does with all of their hair materials", per a forum answer) | noisy without TAA; ghosting |
| **Alpha-to-coverage** | MSAA turns alpha into a sample mask | a few levels of order-independent coverage | needs MSAA (forward/VR); banding reports |

Sources: Scheuermann, *Hair Rendering and Shading*, ATI, GDC 2004, slides 14–17
([PDF](https://web.engr.oregonstate.edu/~mjb/cs557/Projects/Papers/HairRendering.pdf); SIGGRAPH 2004
sketch [PDF](https://history.siggraph.org/wp-content/uploads/2022/12/2004-Talks-Scheuermann_Practical-Real-Time-Hair-Rendering-and-Shading.pdf));
Unreal forum threads on dithered hair ([1](https://forums.unrealengine.com/t/improving-hair-shader-dithered-alpha-display-quality/141087),
[2](https://forums.unrealengine.com/t/how-do-you-make-a-good-hair-shader-for-vr-with-msaa/138400),
[3](https://forums.unrealengine.com/t/ue5-masked-materials-tingeling-and-shadow-noise-issues-haircards-why/546368);
practitioner reports, not Epic documentation). Ben Golus, "Anti-aliased Alpha Test: The Esoteric
Alpha To Coverage" (Medium, 2017) is the usual reference for sharpening A2C *(not fetched)*.

**What glTF can say:** only `alphaMode` (`OPAQUE` / `MASK` + `alphaCutoff` / `BLEND`) and
`doubleSided`. Dithering, TAA and A2C are renderer settings. **Triangle order inside an index
buffer is data**, and an engine that draws one primitive with blending draws it in that order: the
ATI inside→outside trick is the one sorting technique a GLB can carry.

## 4. Shading: why hair looks like hair

- **Kajiya–Kay** (SIGGRAPH 1989, "Rendering fur with three dimensional textures"; *paper not
  fetched*, model as reproduced by ATI): use the strand **tangent T** instead of the normal;
  specular `sin(T,H)^p = sqrt(1 − (T·H)²)^p`; diffuse `sin(T,L)`, which ATI found "too bright without
  proper self-shadowing" and replaced with a tweaked N·L (slides 7, 9).
- **Marschner et al. 2003** ("Light Scattering from Human Hair Fibers", SIGGRAPH): measured fibres;
  a fibre is a transparent elliptical cylinder with an absorbing interior and **tilted cuticle
  scales**. Three lobes: **R** (surface reflection, white, shifted toward the tip), **TT** (through
  the fibre, bright back-lit glow), **TRT** (one internal bounce, coloured, shifted toward the root,
  sparkly) ([Stanford page](https://graphics.stanford.edu/papers/hair/),
  [PDF](https://w1.graphics.cornell.edu/pubs/2003/MJC+03.pdf)).
- **ATI's real-time approximation**: two Kajiya–Kay highlights with different colours, exponents and
  **shifted tangents** (`T' = normalize(T + shift·N)`, shift from a texture), the secondary masked by
  a noise texture for sparkle; output = (diffuse + specular) × base × AO; alpha from the alpha
  texture (slides 10–12). This is the "spec shift" every hair shader since inherits.
- Film/AAA strands use Marschner-family BSDFs (Frostbite's single scattering is Marschner-based;
  d'Eon et al. 2011, "An Energy-Conserving Hair Reflectance Model", EGSR, is the common successor
  *(not fetched)*).

The input that matters for every model is **the strand direction per pixel**: a tangent attribute,
or a flow map over the card.

## 5. What plain glTF can carry for hair

| Need | glTF mechanism | Status (2026-11) | Reader support |
|---|---|---|---|
| Cutout cards | `alphaMode: MASK`, `alphaCutoff`, `doubleSided` | core | universal |
| Strand direction | `TANGENT` attribute (xyz + handedness) | core | universal (ts23d writes it only with a normal map today: `src/export/primitive.ts`) |
| Anisotropic highlight | **`KHR_materials_anisotropy`**: `anisotropyStrength`, `anisotropyRotation`, optional `anisotropyTexture` (RG = direction in tangent space, B = strength); direction defaults to the **mesh tangent**; primitives MUST have NORMAL + TANGENT or a normal texture | **Ratified** ([registry](https://github.com/KhronosGroup/glTF/blob/main/extensions/README.md), [spec](https://github.com/KhronosGroup/glTF/tree/main/extensions/2.0/Khronos/KHR_materials_anisotropy)) | three.js r186 `GLTFLoader` reads it (checked in `node_modules/three@0.186.1`); Babylon likely *(unverified)*; Godot importer *(unverified; Godot's material has anisotropy + flow map)*; glTFast: not confirmed in its 6.8 feature table |
| Soft velvety fur | `KHR_materials_sheen` | Ratified | three.js reads it; glTFast "planned" ([features](https://docs.unity3d.com/Packages/com.unity.cloud.gltfast@6.8/manual/features.html)) |
| Light through thin hair/fur edges | `KHR_materials_diffuse_transmission` | **Release Candidate**, not ratified | three.js r186 does **not** list it |
| Per-strand tint, AO, root darkening | `COLOR_0` (RGB **and A**) | core | universal; alpha multiplies base alpha for the cutout test |
| Spring/jiggle bones | `VRMC_springBone` (VRM 1.0, vendor) | vendor spec (colliders: sphere/capsule; springs = joint chains with stiffness) | three-vrm, VRM SDKs ([types](https://pixiv.github.io/three-vrm/docs/modules/types-vrmc-springbone-1.0)) |
| Strands as curves | `mode: LINE_STRIP` primitives | core, but **no width** | renders 1-px lines everywhere: not usable as hair |
| A "hair" shading model | — | none exists | engine-side: Unreal Hair shading model, a custom three.js/Godot shader |

**Conclusion:** a GLB hair asset that looks right in every reader = MASK cards, double-sided, tangent
along the strand, `KHR_materials_anisotropy` on top (ignored where unsupported: the card still
reads), vertex AO/root tint, inside→outside triangle order. Dual specular lobes, shift textures,
dithering/TAA and depth-offset are engine-side: ts23d can ship the **data** they need (tangents,
root/tip and seed in vertex attributes or atlas channels) plus a reference shader source, as it
already does for wear (`threeMaterialSource` / `godotShaderSource`, `src/material/shader*.ts`).

## 6. Stylised hair (hand-painted games)

Describe, don't copy: in hand-painted MMO styles (the "WoW look") hair is mostly **geometry plus
painted light**, not alpha. Artists build a shell of a few big, chunky locks, then paint each lock
with dark roots/valleys, a mid tone and a bright **painted highlight band** along the top edge of
every chunk; shadows avoid pure black; light comes from the texture, often "diffuse only"
([Polycount 1](https://polycount.com/discussion/comment/1982422),
[2](https://polycount.com/discussion/comment/1983328),
[WoW texturing breakdown thread](https://polycount.com/discussion/215804/world-of-warcraft-style-texturing-breakdown);
practitioner advice). Alpha cards appear only at the fringe (bangs, ponytail tips), UV'd to face the
same direction so painted light reads consistently
([80.lv Blender stylised breakdown](https://80.lv/articles/how-to-enhance-hand-painting-with-blender-shaders-for-stylized-character-art)).

ts23d already does the shell half: `src/kinds/head-hair.ts` builds top-knots, mohawks, swept locks
and braids as SDF sculpt edits on the skull field, and `head-tone.ts` bakes cavity and a warm key
into vertex colour. Missing: the per-lock **highlight band** and **groove lines** between strands.

## 7. Beards, eyebrows, eyelashes

| Piece | Game practice | ts23d today |
|---|---|---|
| Eyebrows | a few small cards on the brow, or painted into the skin; stylised: a sculpted ridge | `browEdits` (sculpted, `head-beard.ts`) |
| Eyelashes | one strip card per lid following the lid curve, cutout, angled outward | none |
| Beard / stubble | stubble painted on skin; short beards as a shell + short cards; long beards as cards like scalp hair | sculpted beard volume (`head-beard.ts`) |
| Moustache | cards or sculpt | sculpted |

*(Eyelash/eyebrow card practice is common knowledge in character art; no single fetched source.)*

## 8. Fur

| Technique | How | Source |
|---|---|---|
| **Shells** | N offset copies of the surface along the normal; each samples a slice of a fur volume texture with noise alpha | Lengyel, Praun, Finkelstein, Hoppe, "Real-Time Fur over Arbitrary Surfaces", I3D 2001 ([project](https://hhoppe.com/proj/fur/)) |
| **Fins** | quads extruded at silhouette edges, textured with a side view of the fur, to hide shell gaps at grazing angles | same paper; NVIDIA geometry-shader version ([whitepaper](https://developer.download.nvidia.com/SDK/10.5/direct3d/Source/Fur/doc/FurShellsAndFins.pdf)) |
| **Cards** | like hair cards, shorter, along a groom flow | standard for long fur (manes, tails) |
| **Sheen + painted fur** | no geometry: `KHR_materials_sheen` + strand texture | velvet/short pelts |

Shells are cheap per layer but are N overdraw layers; Nintendo titles (*Star Fox Adventures*,
current Switch games) and *Smash Bros. 4* (shells + fins) are cited examples
([80.lv](https://80.lv/articles/classic-video-games-trick-for-rendering-grass-fur/),
[Unreal forum](https://forums.unrealengine.com/t/fur-shader/5738); secondary sources). In a GLB,
shells are just N nested MASK meshes each with its own atlas slice: no extension needed, but each
layer is real triangles (no geometry shader).

## 9. Animation

- **Cards skinned to bone chains** is the common game approach: ponytails, braids and long locks
  get a joint chain; a spring/physics solver in the engine drives it. Physics on cards can cause
  intersections that "break the illusion" (80.lv).
- Unreal binds cards to the groom's guides (closest guide per card vertex, or a generated guide
  down each card) and simulates guides ([Epic Cards setup](https://dev.epicgames.com/documentation/en-us/unreal-engine/setting-up-cards-and-meshes-for-grooms-in-unreal-engine)).
- VRM's `VRMC_springBone` puts the spring chains and sphere/capsule colliders **in the glTF**, which
  VRM-aware runtimes simulate.
- ts23d today: no skins (`gltf-capabilities.md`: later). It can already bake a **`sway`** on a
  pivoted part, so a ponytail or braid emitted as its own part with a pivot at the tie swings in
  every engine now.

## 10. Not built

Strands as reusable data, shell and tube output, multi-layer shell fur, a `hair` surface with an anisotropic
highlight, hair-specific QA gates, skinned lock chains. Three ideas worth keeping if you build one of them:

- **Use the field.** The head is an SDF, so "is this strand inside the head" is one query:
  `p += n · max(0, offset − field(p))` after every step. No BVH.
- **Strips carry alpha, vertices carry the rest.** A strip tiles along the strand, so it cannot know where the
  tip is: root-to-tip colour and per-card jitter go in vertex colour.
- **Emit triangles inside → outside** (base layer, then fly-aways): the static order that blends best.

LOD targets from the sources above: 600–1 500 cards of 8 segments at LOD0 (10–25k triangles), 200–500 of 4 at LOD1,
an opaque painted shape at LOD2; at most 4 alpha layers over the scalp.

## Sources

- T. Scheuermann, "Hair Rendering and Shading", ATI, GDC 2004 — [slides PDF](https://web.engr.oregonstate.edu/~mjb/cs557/Projects/Papers/HairRendering.pdf) (read: slides 3, 5–17); SIGGRAPH 2004 sketch [PDF](https://history.siggraph.org/wp-content/uploads/2022/12/2004-Talks-Scheuermann_Practical-Real-Time-Hair-Rendering-and-Shading.pdf)
- S. Marschner, H. W. Jensen, M. Cammarano, S. Worley, P. Hanrahan, "Light Scattering from Human Hair Fibers", SIGGRAPH 2003 — [project](https://graphics.stanford.edu/papers/hair/), [PDF](https://w1.graphics.cornell.edu/pubs/2003/MJC+03.pdf)
- J. Kajiya, T. Kay, "Rendering Fur with Three Dimensional Textures", SIGGRAPH 1989 (not fetched; model as reproduced by Scheuermann)
- Epic: [Setting up cards and meshes for grooms](https://dev.epicgames.com/documentation/en-us/unreal-engine/setting-up-cards-and-meshes-for-grooms-in-unreal-engine) · [Hair Card Generator](https://dev.epicgames.com/documentation/en-us/unreal-engine/hair-card-generator-for-grooms-in-unreal-engine) · [Creating cards and LODs](https://dev.epicgames.com/documentation/unreal-engine/creating-hair-cards-and-lods-using-hair-card-generator) · [Hair rendering and simulation](https://dev.epicgames.com/documentation/en-us/unreal-engine/hair-rendering-and-simulation-in-unreal-engine) · [MetaHuman LODs](https://dev.epicgames.com/documentation/metahuman/controlling-metahuman-levels-of-detail-lods-in-unreal-engine) · [Hair groom component (UEFN)](https://dev.epicgames.com/documentation/en-us/metahuman/hair-groom-component-for-unreal-editor-for-fortnite)
- Frostbite: [Hair rendering and simulation, part 1](https://www.ea.com/frostbite/news/frostbite-hair-rendering-and-simulation) · [part 2](https://www.ea.com/frostbite/news/frostbite-hair-rendering-and-simulation-2) · S. Tafuri, "Strand-based Hair Rendering in Frostbite", SIGGRAPH 2019 Advances — [slides](https://www.advances.realtimerendering.com/s2019/hair_presentation_final.pdf)
- AMD TressFX: [GDC slides](https://www.slideshare.net/slideshow/gs4147-billbilodeau/28502778) · [TressFX 3.1](https://gpuopen.com/tressfx-3-1/)
- SideFX: [Hair cards](https://www.sidefx.com/docs/houdini/fur/haircards.html) · [80.lv: Houdini hair cards](https://80.lv/articles/houdini-hair-cards-for-game-meshes/)
- Blender manual: [Hair nodes](https://docs.blender.org/manual/en/latest/modeling/geometry_nodes/hair/index.html)
- C. Verhoolen, [Techniques for game character hair creation](https://80.lv/articles/techniques-for-game-character-hair-creation), 80.lv, 2018
- Tool pages (not run): [Simple Hair Cards](https://superhivemarket.com/products/simple-hair-cards) · [Keratin](https://superhivemarket.com/products/hair-card-studio) · [HairTG](https://flippednormals.com/product/hairtg-hair-fur-287)
- Unreal forum threads on dithered/masked hair (practitioner reports): [1](https://forums.unrealengine.com/t/improving-hair-shader-dithered-alpha-display-quality/141087) · [2](https://forums.unrealengine.com/t/how-do-you-make-a-good-hair-shader-for-vr-with-msaa/138400) · [3](https://forums.unrealengine.com/t/ue5-masked-materials-tingeling-and-shadow-noise-issues-haircards-why/546368)
- Stylised: Polycount [1](https://polycount.com/discussion/comment/1982422) · [2](https://polycount.com/discussion/comment/1983328) · [WoW texturing breakdown](https://polycount.com/discussion/215804/world-of-warcraft-style-texturing-breakdown) · [80.lv stylised Blender](https://80.lv/articles/how-to-enhance-hand-painting-with-blender-shaders-for-stylized-character-art)
- Fur: J. Lengyel, E. Praun, A. Finkelstein, H. Hoppe, "Real-Time Fur over Arbitrary Surfaces", I3D 2001 — [project](https://hhoppe.com/proj/fur/) · [NVIDIA shells and fins](https://developer.download.nvidia.com/SDK/10.5/direct3d/Source/Fur/doc/FurShellsAndFins.pdf) · [80.lv shell texturing](https://80.lv/articles/classic-video-games-trick-for-rendering-grass-fur/)
- glTF: [extension registry](https://github.com/KhronosGroup/glTF/blob/main/extensions/README.md) · [KHR_materials_anisotropy](https://github.com/KhronosGroup/glTF/tree/main/extensions/2.0/Khronos/KHR_materials_anisotropy) · [KHR_materials_diffuse_transmission](https://github.com/KhronosGroup/glTF/tree/main/extensions/2.0/Khronos/KHR_materials_diffuse_transmission) · [glTFast features 6.8](https://docs.unity3d.com/Packages/com.unity.cloud.gltfast@6.8/manual/features.html) · three.js r186 `GLTFLoader.js` extension list (local `node_modules`)
- VRM: [three-vrm VRMC_springBone types](https://pixiv.github.io/three-vrm/docs/modules/types-vrmc-springbone-1.0)
