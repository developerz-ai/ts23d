// The palm's far frond: half a blade painted along U, midrib at the bottom, leaflet tips at the top,
// alpha cut. Near-white, so a frond keeps its own green, yellow or brown (a tint could only darken the
// sheet's painted green cell, and the old fronds used to be plain blades).
// Each leaflet is as wide as its pitch at the midrib, bulges a little on its way out and is
// nothing at its tip: with straight sides the far crown was a set of thin combs beside the near one. That is what
// keeps the frond in an engine: plain box mips average the comb to an alpha of 1 at the midrib and 0 at
// the edge, whose half-way line encloses the area the leaflets covered. A comb of even bars would
// flip to a solid blade or to nothing, whichever side of the cut its average fell on.

import { defineMaterial, dmath, type Vec3 } from '@developerz.ai/ts23d';
import { type CellPaint, cellPainter, clamp, mix, scale, smooth } from '../_lib/surface/cells.ts';

export const FROND_CELLS = 4;
/** Leaflets a side: far fewer than life, or each would be under a pixel. */
const PAIRS = 28;
/** How long a leaflet stays broad: 1 is a wedge. */
const FULL = 1.35;
/** Metres a cell is long and half a frond is wide. */
const [LONG, WIDE] = [4.8, 0.95];

/** Leaflet length along a frond: none on the stalk, longest before the middle, short at the tip. */
export const outline = (t: number): number =>
  t < 0.16 ? 0 : dmath.pow(dmath.sin(Math.PI * (0.16 + 0.8 * ((t - 0.16) / 0.84))), 0.6);

const PALE: Vec3 = [0.95, 0.95, 0.95];
const RIB: Vec3 = [0.8, 0.72, 0.6];

const half: CellPaint = (a, v, n) => {
  // Leaflets rake towards the tip.
  const u = a * PAIRS - 1.9 * v;
  const k = Math.floor(u);
  const c = Math.abs(u - k - 0.5) * 2;
  // Some are torn short; none is as long as its neighbour.
  const torn = n.cell(k * 3 + 1);
  const reach = outline(a) * (torn > 0.93 ? 0.55 : 0.88 + 0.12 * n.cell(k * 3 + 2));
  const along = v / Math.max(0.02, reach);
  const pitch = LONG / PAIRS / WIDE;
  const leaflet = (1 - dmath.pow(along, FULL) - c) * 0.5 * pitch;
  const rib = 0.035 * (1.2 - a) - v;
  const shade = 0.72 + 0.2 * n.cell(k * 3) + 0.12 * (1 - c) + 0.06 * n.fine;
  const color = mix(scale(PALE, shade * (0.8 + 0.2 * clamp(along))), RIB, smooth(-0.02, 0.01, rib));
  return { color, inside: Math.max(leaflet, rib), relief: 1 - c, rough: 0.55 };
};

export const FAR_FROND = defineMaterial({
  id: 'palm_far_frond',
  row: 5,
  kind: 'flat',
  scaleMetres: WIDE,
  spanMetres: FROND_CELLS * LONG,
  roughness: 0.55,
  paint: cellPainter(FROND_CELLS, half),
  description: 'Half a coconut frond along U for the far LOD, alpha cut; near-white, tinted.',
  sources: ['https://en.wikipedia.org/wiki/Coconut'],
});
