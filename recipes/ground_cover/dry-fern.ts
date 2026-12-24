// What is brown on a far fern, on a sheet row of its own: last year's frond, and the scales of the crown.
// (Beside the green fronds they pulled those toward brown from afar, where an engine blends a whole row.)

import { type CustomStripId, defineMaterial, dmath, hex } from '@developerz.ai/ts23d';
import { type CellPaint, cellPainter, clamp, mix, scale } from '../_lib/surface/cells.ts';
import { frondOutline } from './strips.ts';

export const DRY_FROND = 0;
export const CROWN_SCALES = 1;
export const DRY_CELLS = 2;
const [DEAD, ROT, STALK] = [hex('#96683a'), hex('#57391f'), hex('#8a6a3c')];
/** Pinnae a side, between the grown fern's 24 and the young one's 20. */
const PAIRS = 22;

/** Half a frond, its pinnae rolled up to half their width and every fourth gone. */
const frond: CellPaint = (a, v, n) => {
  const reach = frondOutline(a) * 0.9;
  const u = a * PAIRS - 1.9 * v;
  const c = Math.abs(u - Math.floor(u) - 0.5) * 2;
  const lost = Math.floor(u) % 4 === 3;
  const half = lost ? -1 : 0.52 * dmath.pow(clamp(1 - v / Math.max(0.05, reach)), 0.32);
  const rachis = 0.035 * (1.2 - a) - v;
  return {
    color: scale(mix(DEAD, ROT, 0.6 * n.broad + 0.2 * c), 0.85 + 0.3 * n.fine),
    inside: Math.max(Math.min((half - c) * 0.35, (reach - v) * 0.6), rachis),
    relief: 1 - c,
    rough: 0.7,
  };
};

/** Pointed scales side by side, their tips cut out of the cell's far end. */
const scales: CellPaint = (a, v, n) => {
  const x = v * 5;
  const c = Math.abs(x - Math.floor(x) - 0.5) * 2;
  const tip = 0.72 + 0.28 * n.cell(3 + Math.floor(x));
  return {
    color: scale(mix(STALK, ROT, 0.55 * c + 0.3 * n.broad), 0.8 + 0.35 * n.fine),
    inside: Math.min(0.4, (tip - 0.4 * dmath.pow(c, 1.5) - a) * 1.5),
    relief: 1 - c,
    rough: 0.75,
  };
};

export const DRY_FERN: CustomStripId = defineMaterial({
  id: 'gc_fern_dry',
  row: 12,
  kind: 'flat',
  scaleMetres: 0.2,
  spanMetres: 2,
  roughness: 0.7,
  paint: cellPainter(DRY_CELLS, (a, v, n, cell) => (cell ? scales : frond)(a, v, n, cell)),
  description:
    "Half of last year's male-fern frond along U, dry, and papery crown scales, alpha cut.",
  sources: ['https://en.wikipedia.org/wiki/Dryopteris_filix-mas'],
});
