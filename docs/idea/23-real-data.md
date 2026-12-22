# 23 — Real data: pinned, offline, licence-tracked inputs

A recipe should not retype a number the world already publishes, and a terrain should not be noise
when the survey exists. But ts23d's first rule is **deterministic or broken**: same source + seed =
same bytes, compile offline. Real data fits only if it arrives the way CC0 textures do
(`scripts/textures.ts`): a script fetches once, verifies, and leaves a **small pinned file** the
recipe commits and imports. Compile reads that file; it never touches the network.

## The contract for every source
| Piece | Rule |
|---|---|
| Fetch | `bun run data <source> …` (scripts/, may use the network). Raw responses go to the gitignored cache `node_modules/.cache/ts23d/data/<sha256>.*` |
| Pin | The committed file carries the exact URL (revision-pinned when the source has revisions), the sha256 of the bytes it came from, the fetch date and the licence + required attribution |
| Verify | `decodeDem` re-hashes the committed heights (`T3D_DATA_HASH` on mismatch); `bun run data verify` re-hashes cached Wikidata responses; a re-fetch that changes bytes shows up as a diff to review |
| Licence | Only sources whose licence puts no duty on the generated asset beyond attribution. The credit travels in the asset's `sources` / `copyright` and so into the GLB's XMP |
| Offline | `src/data` has no fetch; a test greps it. The gallery compiles the same recipes in a browser worker from the same JSON |

## Wikidata facts (CC0)
`bun run data wikidata <QID…> --out recipes/<name>/data` → `wikidata-<QID>.json`: quantities
normalised to metres / kilograms (length P2043, width P2049, height P2048, depth P5524, diameter
P2386, wheelbase P3039, wingspan P2050, elevation P2044, mass P2067), coordinate P625, item facts by
id + label (gauge P1064, wheel arrangement P2978). Preferred rank wins; deprecated statements are
skipped. Units are exact factors from a table (`WIKIDATA_UNITS`: m, km, cm, mm, ft, in, yd, mi, kg,
g, t, lb, short and long ton); anything else refuses (`T3D_DATA_UNIT`) rather than guessing.

```ts
import { citeWikidata, crossCheck, readWikidata, realFrom } from '@developerz.ai/ts23d/data';
import tower from './data/wikidata-Q243.json';

const T = readWikidata(tower);
const r = realFrom(T, { map: { height: 'height', mass: 'mass' } }); // { height: 330, mass: 1.01e7, sources }
crossCheck(T, { height: 324 }, 0.01); // → [{ quantity: 'height', record: 330, declared: 324, … }]
```
Wikidata is one source among several, not the truth: Glacier Point is 2 220 m there and 2 199 m in
the guides and the USGS survey. `crossCheck` exists to surface exactly that.

## Elevation (USGS 3DEP and friends via AWS Terrain Tiles)
`bun run data dem --centre <lat,lon> --size <m> --cells 256 --zoom 13 --name <id> --out <file>`
fetches the terrarium tiles covering a box (`height = R·256 + G + B/256 − 32768`), pins each tile's
sha256, resamples bilinearly into a local metric frame (x east, y north, metres from the centre) and
writes one JSON: 16-bit heights at 5 cm steps (base64), offset/step, min/max, hash, tiles, licence
and attribution. 257² ≈ 180 KB.

Licences differ by region ([Terrain Tiles attribution](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)): in the conterminous US the data is
USGS 3DEP, public domain, credited *"United States 3DEP (formerly NED) terrain data courtesy of the
U.S. Geological Survey"* — the script fills that in. Elsewhere it refuses until you pass `--license`
and `--attribution` for the regional source (EU-DEM, Kartverket, LINZ, …).

`terrainFromDEM(dem, { lod, size?, vertical?, base?, detail?, ground, strips?, water? })` builds the
tile: heightfield at 256/128/64 cells by LOD from one grid, skirt to z = 0, `terrainColor` by altitude
and slope, a ground finish (`strips`, default on: the mesh stays welded, classes blend per vertex
on one matte strip stretched over the tile, scree on slopes, rock strata on the cut sides; no
per-triangle strip switches, which rendered as stripe banding), optional
seeded erosion `detail` and a `water` surface at a level wherever the ground dips below it. Demo:
`recipes/real_valley` (Yosemite Valley east end, 4 × 4 km; Half Dome's DEM summit agrees with Wikidata
to 0.15 m).

Lessons from the demo: measured cliffs beat simulated erosion (droplets rounded Half Dome's face), a
flat water level cannot draw a river on a valley floor that falls 12 m in 2 km, and slope/altitude
colouring misreads bare granite domes as forest — land cover is the next input.

## OpenStreetMap (ODbL)
`bun run data osm --bbox <minLon,minLat,maxLon,maxLat> --name <id> --out <file> [--source api|overpass]`
fetches one small extract **once** (≤ 0.0025 deg², a block or two) and writes a `ts23d-osm/1`
record: building footprints as counter-clockwise rings in metres from the bbox centre (x east,
y north), `height`, `building:levels`, `min_height` and the address; road centrelines with their
`highway` class; land-use areas (`landuse`, `leisure`, `natural`, `amenity`). The raw response is
cached by sha256; the record carries the URL (and the Overpass query), that hash, the date, the
licence and the attribution, plus a sha256 of its own features that `readOsm` re-checks
(`T3D_DATA_HASH` on a hand edit). `--source api` (default) is the OSM editing API's `map` call,
fine for a block; `--source overpass` sends the equivalent Overpass QL (`out body; >; out skel qt;`).

```ts
import { citeOsm, readOsm } from '@developerz.ai/ts23d/data';
import { type BuildContext, cityBlock, hex } from '@developerz.ai/ts23d';
import osm from './data/osm-west_village.json';

const OSM = readOsm(osm);                       // verified, ODbL, metres
export const build = (ctx: BuildContext) =>
  cityBlock(ctx, OSM.buildings, {
    walls: [hex('#7a4a3a'), hex('#94694f')], roof: hex('#4a4846'), glass: hex('#2c3a44'),
    ground: hex('#8f8c86'), road: hex('#3c3c3e'), streets: OSM.roads,
  });
export const credit = { copyright: OSM.attribution, sources: [citeOsm(OSM)] }; // spread into defineAsset
```

`cityBlock` (src/kinds/city.ts) raises each surveyed footprint to its tagged height (its polygon,
not a box), seeds each building from a hash of its OSM id (wall colour, window bay), colours
neighbours differently across shared walls, windows street-facing edges by a split-grammar line
per storey and leaves party walls blank. Walls are the `wallStrip` (default `brick`) at true scale
along every edge; detail is gated by LOD (`src/kinds/city-facade.ts`): glazed window boxes and,
with `trim`, an oversailing cornice, belt course and plinth at LOD0; flat panes and a flush
cornice at LOD1 (under 0.7 × LOD0's triangles); the window rows as dark bands at LOD2. The windows are one mesh: `cityWindows(plan)` gives their
transforms for an instanced export (`toInstancedGlb`, EXT_mesh_gpu_instancing). Demo:
`recipes/city_block` (West Village, Manhattan; 49 footprints with NYC-import heights; footprint
IoU ≥ 0.9 and heights ±5 % are its tests).

**Licence.** ODbL is share-alike for databases (ADR 015): the committed extract is a Derivative
Database, stays ODbL and is credited "© OpenStreetMap contributors, ODbL 1.0" with a link; the
built mesh is a **Produced Work** — attribution required, carried in the asset's `copyright` and
`sources` (and so in the GLB). `city_block` declares `license: 'ODbL-1.0'`, never CC0.

Not built: rivers carved into a DEM, land cover instead of slope colouring, facade kits (stoops, shopfronts,
fire escapes).

Other candidates, same contract: Copernicus GLO-30 (global 30 m DEM, free with attribution), OpenTopography
lidar for small sites, Wikimedia Commons photos as review references (not as textures: licences vary).
