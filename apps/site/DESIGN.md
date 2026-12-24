# ts23d site: design identity

**Direction: blueprint chrome around a photo studio.** The page itself is the drawing set the CLI's
contact sheets belong to: drafting-grid paper, hairline frames with an inset border, title-block
labels in monospace, one "redline" accent for what is selected or moving. The 3D, though, is
presented like a product shot: a studio sweep, PBR Neutral tone mapping (base colours stay true),
procedural image-based light per category (product studio for hard surface, warm portrait key +
cool rim for characters, sky + low sun outdoors), soft key shadows, a baked contact shadow, and on
the high quality tier ambient occlusion + MSAA — close to the CLI's `hero.png` beauty renders, so
the poster image and the live model match.

That is a deliberate change from the earlier "no gradients, no shadows" rule: the site's job is to
present assets well, and a model with no shadow floats and reads as a diagram. Gradients and
shadows are allowed **only on the stages** (showcase, viewer, card images) and on card hover; the
chrome stays flat, square and hairline.

## Tokens (`src/styles/base.css`, `:root`)

| token                           | role                                       | light (vellum)        | dark (cyanotype)      |
| ------------------------------- | ------------------------------------------ | --------------------- | --------------------- |
| `--paper` / `--paper-raised`    | page / sheet                               | `#f4f1e8` / `#fbf9f3` | `#0b2545` / `#0f2e54` |
| `--ink` / `--ink-muted`         | text                                       | `#12305a` / `#3f5878` | `#e6f0ff` / `#a9bfdc` |
| `--rule` / `--rule-strong`      | hairlines, frames, control borders         | `#9fb3cc` / `#5f7ea3` | `#33598a` / `#6f9ad0` |
| `--grid-minor` / `--grid-major` | drafting grid (CSS and the 3D ground grid) |                       |                       |
| `--redline`                     | selection, moving parts, pressed state     | `#b5380b`             | `#ff9a76`             |
| `--ok`                          | QA pass, measures within tolerance         | `#2f6b2f`             | `#9fdc8c`             |
| `--studio-hi` / `--studio-lo`   | the studio sweep behind every 3D stage     | `#f3f4f6` / `#cfd4da` | same (renders match)  |
| `--tok-*`                       | source highlighting                        |                       |                       |

The studio stays light in the dark scheme: the committed renders are shot on light grey, and the
live canvas fades in over them. Everything on a stage takes the light scheme's colours, whichever
scheme is on (`.showcase` sets the tokens again). The one exception is a water asset: its stage is
deep water, and the home stage's copy turns light while it is shown.

## Type

- Monospace (`--font-mono`, system stack, no web fonts) for headings, labels, numbers and code.
  Uppercase with wide tracking for small labels.
- System sans (`--font-body`) for prose and card titles.

## Pages

Every address is a page of its own, readable without JavaScript, and a click between them swaps the
view in place.

- **Home** (`/ts23d/`): the stage (one asset's committed beauty render; "View live in 3D" compiles the
  featured assets in the browser and orbits them one after another, with Pause), the gallery, how it
  works. The stage's assets are recipes that are code from end to end, as the headline says.
- **Gallery**: search (every word must match title, name, category, kind, tag or description),
  category chips (one row to swipe on a phone), a line saying how many match, cards. Search and
  category are in the address (`?q=`, `?category=`). Enter in the search goes to the first match.
  A card says what it is and how heavy: title, name, triangles, category; a QA badge appears only on
  a failed build, because a pass is the rule. Nothing found: a hint and "Show all assets".
- **Asset** (`/ts23d/<name>/`): breadcrumb + prev/next, title, the viewer (heavy assets open at LOD1
  with a redline "Load full detail" button; a time-based bar shows elapsed vs estimated compile time;
  Studio: orbit, turntable, Play runs the picked clip (`run`, else `cruise`, `flap`, `walk`, `idle`, else the first),
  Skeleton for skinned assets; Scene: the asset on a diorama in a scenario picked from its named
  parts; an asset declaring `medium: 'water'` swims in open water instead, with no floor, diorama or
  contact shadow in either mode), LOD / wireframe / trim sheet, measuring, live stats, parts list
  (hover outlines the node). Beside it: description, QA verdict, triangles and draw calls per LOD,
  the GLB downloads, real vs model size, links. Below: use it (the build command, and the asset's own
  file, clip and pivot names in three.js and Godot code, steps for Unity and Unreal), sounds,
  measures (spec vs model, Δ%, source), sources, renders (contact sheet, blueprint, RTS
  shot at its own size, RTS icon and portrait at half theirs, sharp on a dense screen), quality (critique scores, art metrics, weathering), recipe
  (file picker for multi-file recipes). A panel with nothing to say is not shown.
- **When something fails**: a compile or the viewer: the render stays and the box says why, with "Try
  again". Facts that do not load: a line above the panels. No WebGL: the render stays, one line says
  why, downloads still work. An unknown address: the 404 page, which offers to search for the name.
- **Two tiers** (`src/tier-toggle.ts`, `src/credits-panel.ts`): a "CPU tier / Model tier" switch
  under the viewer, in two layouts. A pair: an asset `<name>` with a recipe `<name>_hybrid` whose
  model outputs are committed (`recipes/<name>_hybrid/neural/*/record.json`) also gets the switch
  on its card; `/<name>_hybrid/` shows the same page and hybrids never get their own card. One
  recipe: a model-first asset with records in its own folder (`ranger`). Both open on the model tier
  (what the committed renders show); `?tier=cpu` shows the CPU tier: the recipe alone (no GPU,
  deterministic). The model tier compiles live in the worker with the committed outputs (the media
  plugin publishes them under `media/neural/<folder>/<key>/`, never the local-only raw files; the
  worker re-checks every hash; a failed fetch is an error, never a silent CPU asset). Outputs load
  only on that asset's page. The credit line is neutral ("Made with Pixal3D (MIT) and Z-Image-Turbo
  (Apache-2.0)"), then one line per record: task · model · licence · adapter kind; a hosted service
  reads "a hosted service (paid)" with its terms link, and a Blender record lists its steps and the
  tool's version and licence. Data attributions a licence asks for (OpenStreetMap, ODbL) show under
  any viewer. `showcase.config.ts` (repo root) names the model or tool per task behind each showcased
  model tier; a site test holds it to the records.
- **Own textures** (`src/texture-sets.ts`): a part's texture set (ADR 016) arrives inside the GLB
  as a `ts23d_tex_<set>` material and is decoded by the browser. The viewer keeps albedo sRGB,
  normal and ORM linear, UVs unflipped, the normal map on the mesh's tangents; the trim-sheet
  toggle never touches these materials (it is off and disabled when nothing else is on screen),
  and the stats name each set and its map sizes.
- **Motion** (`src/viewer-motion.ts`): Studio's clip picker lists every baked clip (idle, walk,
  trot, gallop, blink, talk, cruise, slither, run…; never `rest`); a skinned asset's travelling
  loops play on the spot, so they have no seam. An asset with a clip moves on open unless reduced motion is set: a machine's `run`, then `cruise`, `flap`, `walk`, `idle`; a clip that ends elsewhere than it starts (a lid) swings back. The soft
  contact shadow, baked for the rest pose, goes once a skinned model moves. A clip
  that carries it well outside the framed pose pulls the camera back. A Skeleton checkbox draws its
  bones in redline.
- **Order**: the flagships first in the grid (`FLAGSHIPS` in `flagships.ts`: wolf,
  ranger, great white, bluefin tuna, octopus, king cobra, hydra, the heads, tiger, dragon, fox, brown
  bear, city block), then categories.
- **Categories** (`src/categories.ts`): Creatures, Characters, Vehicles, Strategy kit, Architecture,
  Nature & Terrain, Sci-fi, Materials & finishes, Parts, Sound, Tech demos, Props.

## Data

- `media.ts` reads `recipes/<folder>/out/<asset>/` (`media-scan.ts`); `media-plugin.ts` exposes the
  card data as `virtual:ts23d-media` and the rest as files under `media/<asset>/` (`facts.json`,
  renders). A build re-encodes the renders as WebP (hero 1600×900 and an 800×450 card, the others at
  their own size) when `cwebp` or ImageMagick is installed. The grid needs no compile at all.
- `pages-plugin.ts` writes the pages from the same data (`src/page/`).
- `item.ts` derives the category from `kind` and `tags`, and a title from the description. A recipe
  with no committed renders gets a live LOD2 card.

## Accessibility

- Text tokens meet WCAG AA on their surfaces in both schemes. Every control is native (`a`,
  `button`, radio, checkbox, `details`) with a visible 2px `--focus` outline; the canvas and the
  source listing take focus, part rows are focusable. In the viewer the arrow keys orbit, Shift and
  the arrows pan, + and − zoom.
- Opening an asset moves the focus to its title; Back returns it to the card, at the same scroll.
- `prefers-reduced-motion`: no smooth scrolling, transitions or animations, no turntable or orbit
  damping, and scenes wait for Play. The home stage moves only when asked to, and pauses.
- Viewer changes and the number of matches are announced through `role="status"` regions.

## Structure

Plain TS and DOM, one job per module. The site is an asset gallery; ts23d makes assets for other
engines, so there is no game code here.

The module list and what loads when: [`CLAUDE.md`](CLAUDE.md).

## Screenshots

`bun run site:build && bun run site:shots` serves the build, drives headless Chrome over the
DevTools protocol, waits for each page's live render, and writes `docs/media/*.png` (used by the
README). `--only site,site-asset`, `--height 3200` for a whole-page review, `--base <url>` to shoot
a running server.
