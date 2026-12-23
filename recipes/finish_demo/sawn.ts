// The rough wood of frame and pallet: one board to the whole strip. Three share a row of `long_boards`,
// eight texels each, and a batten or a block no wider than a hand had none left for its grain.

import { type Mesh, mappedOnto, stripRect, type Vec2 } from '@developerz.ai/ts23d';
import { hash, smooth, Tile } from '../_lib/surface/noise.ts';
import { MARGIN, rowUv } from '../_lib/surface/sheet-map.ts';
import { sheetRow } from '../_lib/surface/sheet-row.ts';
import { LANES, LONG_BOARDS } from '../_lib/wood/long-boards.ts';

/** Width the board is painted at, and the metres before it comes back along its length. */
const WIDE = 0.1;
const SPAN = 4.2;
const tile = new Tile(SPAN, WIDE);

export const SAWN = sheetRow({
  id: 'finish_sawn_board',
  row: 10,
  span: SPAN,
  band: WIDE,
  depth: 0.0014,
  ramp: [
    [0, '#6f6457'],
    [0.5, '#c2b8a9'],
    [1, '#f3eee4'],
  ],
  stains: ['#4a3826', '#1c1510'],
  description: 'A rough-sawn board: open rings and torn fibre along it (vertex colour = the wood)',
  at: (x, y) => {
    // Nine rings across it, bent here and there round a knot that lies beside the cut.
    const sway = tile.fbm(x, y, 0.7, 0.1, 51, 2) + 0.35 * tile.fbm(x, y, 0.18, 0.05, 52, 2);
    const ring = y * 90 + 2.4 * sway;
    const f = ring - Math.floor(ring);
    const late = smooth(0.15, 0.7, f) * (1 - smooth(0.82, 1, f));
    const own = 0.45 + 0.55 * hash(Math.floor(ring), 3, 53);
    const fibre = tile.fbm(x, y, 0.09, 0.0045, 54, 2);
    const broad = tile.fbm(x, y, 1.1, 0.1, 55, 2);
    return {
      h: 0.625 - 0.25 * late * own + 0.25 * fibre,
      tone: 0.45 + 0.2 * broad + 0.34 * fibre - 0.24 * late * own,
      a: 0.12 * late * own,
      b: 0.12 * smooth(0.68, 0.85, fibre),
      rough: 0.76 + 0.12 * late,
    };
  },
});

/** The UV of a point of board `i` of `long_boards` on this strip instead: as far along it and across it. */
export function sawnUv(i: number, [u, v]: Vec2): Vec2 {
  const r = stripRect(LONG_BOARDS);
  const lane = ((i % LANES) + LANES) % LANES;
  const f = ((v - r.v0) / (r.v1 - r.v0) - MARGIN) / (1 - 2 * MARGIN);
  const across = Math.min(1, Math.max(0, f * LANES - lane));
  return rowUv(stripRect(SAWN), ((u - r.u0) / (r.u1 - r.u0)) * r.metres, across);
}

/** `m`, laid as board `i` of `long_boards` by `board` or `asBoard`, in rough wood. */
export function sawn(m: Mesh, i: number): Mesh {
  const uvs = new Float32Array(m.uvs.length);
  for (let v = 0; v < uvs.length; v += 2) uvs.set(sawnUv(i, [m.uvs[v] ?? 0, m.uvs[v + 1] ?? 0]), v);
  return mappedOnto({ ...m, uvs }, SAWN);
}
