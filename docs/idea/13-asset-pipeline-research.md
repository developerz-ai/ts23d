# 13 — The professional asset pipeline, and free CC0 libraries

**The studio pipeline is blockout → high poly → low poly → UV → bake → texture → present. ts23d collapses most of it into one compile:** the recipe is
the blockout and the low poly, the trim sheet replaces per-asset UV + bake + texture. What it borrows is the taste: bevels, roughness variation,
even texel density, readable silhouettes. Research as of 2026-11.

| Stage | Studio | ts23d |
|---|---|---|
| Reference | photos, drawings, specs | `recipes/<name>/README.md` first; `real`, `sources`, `measures` |
| Blockout | primitive masses at real scale | masses, held by `proportions` ±5 % and `measures` ±2 % |
| High poly | sub-D or sculpt, for baking only | none: LOD0 is the dense mesh; sculpt normals come from the exact field |
| Low poly, LODs | retopology, decimation | the same recipe at LOD1 and LOD2 (`ctx.lod`), so named parts and outline survive |
| UV | unwrap, pack | primitives write UVs onto the trim sheet at true metres |
| Bake | normal, AO, curvature per asset | `bakeAo`, `weightedNormals`; per-asset maps only for the hero tier, the AI finish and model-built parts |
| Texture | smart materials on baked maps | strips + vertex colour + `weather()` |
| Present | turntable, in-engine shots | `bun run t3d shot`, `hero`, `review`, `critique` |

## The two realism keys

**Bevels.** Real objects have no razor edges: a 1–5 mm chamfer catches a highlight and reads as manufactured even at a distance. Studios fake it in
textures: Insomniac's Ultimate Trim (GDC 2015) is a sheet of strips with 45° normal-map bevels, standardised so materials swap without new UVs. ts23d
uses geometry: `box({ bevel })` + `weightedNormals`.

**Roughness variation.** One flat roughness value reads as plastic. Every strip painter writes a varying `rough` layer; keep that in your own materials.

**Texel density**, from vendor documentation: 10.24 px/cm first person, 5.12 third person, 2.56 or less top-down
([Maxon](https://help.maxon.net/c4d/en-us/Content/html/Texel_Density.html)). Check a set with `assertTexelDensity(asset, [lo, hi])`.

## Free CC0 libraries

All five below state CC0 or public-domain terms. CC0 means no attribution required and commercial use and redistribution allowed; it also means **no warranty** (no indemnity for trademarks, likeness or third-party IP depicted). Verified on each site 2026-11-07 unless noted.

| Library | What | Licence wording | Exceptions | Fits ts23d as |
|---|---|---|---|---|
| [Poly Haven](https://polyhaven.com/license) | HDRIs, PBR textures, models | "Our assets are all licensed as CC0"; "You can redistribute them"; "You do not need to give credit" | Site content other than the assets (logos, renders) is protected | texture sets (`bun run textures add`), calibration, meshes for `importGlb` |
| [ambientCG](https://docs.ambientcg.com/license/) | PBR materials, HDRIs, models | "provided under the Creative Commons CC0 1.0 Universal License"; "You don't need to give credit" | None stated | texture sets (`bun run textures add --source ambientcg`), calibration |
| [cgbookcase](https://www.cgbookcase.com) | PBR textures (hundreds of sets) | CC0 per the author's announcements ([BlenderNation 2018](https://www.blendernation.com/2018/09/14/250-free-cc0-high-quality-pbr-textures-from-cgbookcase-com/), [CG Channel 2019](https://www.cgchannel.com/2019/03/download-380-free-pbr-texture-sets-from-cgbookcase-com/)) | **Licence page not reachable when checked (404)**; verify on the site before vendoring | Same as ambientCG |
| [Kenney](https://kenney.nl/support) | Low-poly game kits, UI, audio | "all game assets on the asset pages are public domain licensed (CC0)"; "Attribution is not required" | "Do not use our logo" | `importGlb` inputs; scale and style references |
| [Quaternius](https://quaternius.com/packs/fantasypropsmegakit.html) | Low-poly models, some rigged/animated, glTF included | CC0, "free to use in personal, educational and commercial projects" (pack pages; [OpenGameArt mirrors](https://opengameart.org/content/low-poly-rpg-pack)) | None stated | `importGlb` inputs: rigged characters for what recipes do weakly ([07](07-what-fits.md)) |

Other licences to know, **not** CC0: Sketchfab downloads carry per-model CC-BY / CC-BY-NC etc. (check each); Fab/Quixel Megascans have their own EULA; Substance Source is subscription content. None of these should be vendored into the repo.

## How a CC0 asset enters ts23d

| Rule | Why |
|---|---|
| Vendor it with its sha256; never fetch at build time | a URL can change, bytes in git cannot |
| Record URL, licence and author (`importGlb` and `defineMaterial` require them; credits go into the GLB's XMP) | provenance is how a reviewer checks it |
| Textures through `defineMaterial({ texture })`, meshes through [`importGlb`](21-import.md) | real units, one material, licence gate |
| Images are inputs, not the only path | the sheet must paint without them |

## Sources

- Pipeline: [Polycount threads](https://polycount.com/discussion/comment/1771950), [Gnomon: Creating Props for Games](https://bit.thegnomonworkshop.com/workshops/creating-props-for-games-vol-1) (course description) — practitioner accounts, not a standard
- Trims: [GDC Vault, "The Ultimate Trim: Texturing Techniques of Sunset Overdrive"](https://gdcvault.com/play/1022323/The-Ultimate-Trim-Texturing-Techniques) (Insomniac, 2015), [CG Channel](https://www.cgchannel.com/2019/07/download-justen-lazarros-free-ultimate-trim-texturing-tools), [80.lv on The Last of Us Part I trims](https://80.lv/articles/the-last-of-us-remake-s-trim-pipeline-in-substance-3d-explained)
- Texel density: [Maxon Cinema 4D docs](https://help.maxon.net/c4d/en-us/Content/html/Texel_Density.html)
- Licences: [Poly Haven](https://polyhaven.com/license), [ambientCG](https://docs.ambientcg.com/license/), [Kenney](https://kenney.nl/support), [Quaternius](https://quaternius.com/packs/fantasypropsmegakit.html), cgbookcase via [BlenderNation](https://www.blendernation.com/2018/09/14/250-free-cc0-high-quality-pbr-textures-from-cgbookcase-com/) and [CG Channel](https://www.cgchannel.com/2019/03/download-380-free-pbr-texture-sets-from-cgbookcase-com/)
