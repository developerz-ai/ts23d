// Full-length boards. The library's wood strips are floors: metre-long boards with a joint wherever one
// ends, so a stave, a deck plank or a bench board showed the ends of boards in its middle. Here every
// lane of the strip is one board without an end, its edges darkened where it meets the next. The strip
// is near white: the vertex colour is the wood (oiled oak, silvered pine).

import type { Mesh, StripId, Vec2, Vec3 } from '@developerz.ai/ts23d';
import { dmath, MeshBuilder, mappedOnto, stripRect } from '@developerz.ai/ts23d';
import { hash, smooth, Tile } from '../surface/noise.ts';
import { rowUv } from '../surface/sheet-map.ts';
import { sheetRow } from '../surface/sheet-row.ts';

/** Boards lying side by side on the strip, and the width each is painted at (m). */
export const LANES = 3;
const LANE = 0.1;
const SPAN = 4.2;
const tile = new Tile(SPAN, LANE * LANES);

export const LONG_BOARDS: StripId = sheetRow({
  id: 'long_boards',
  row: 9,
  span: SPAN,
  band: LANE * LANES,
  depth: 0.0011,
  ramp: [
    [0, '#6f6457'],
    [0.5, '#c2b8a9'],
    [1, '#f3eee4'],
  ],
  stains: ['#5a4632', '#1c1510'],
  description: 'Full-length sawn boards, grain along them (vertex colour = the wood)',
  at: (x, y) => {
    const lane = Math.min(LANES - 1, Math.max(0, Math.floor(y / LANE)));
    const own = y - lane * LANE;
    // The first board is sawn through the heart: its rings come up as long arches. The others are
    // sawn beside it, and theirs run nearly straight.
    const heart = lane === 0 ? 1 : 0.12;
    const off = own / LANE - (0.42 + 0.1 * tile.fbm(x, y, 2.1, LANE, 7 + lane));
    const sway = 0.5 * tile.fbm(x, y, 0.85, 0.1, 11, 2) + 0.16 * tile.fbm(x, y, 0.21, 0.05, 12, 2);
    const ring = heart * 15 * off * off + (1 - heart) * own * 95 + 1.7 * sway + 40;
    const f = ring - Math.floor(ring);
    // Late wood builds up slowly and stops short: that is what makes a ring read as a line.
    const late = f * f * (1 - smooth(0.9, 1, f)) * (0.4 + 0.6 * hash(Math.floor(ring), lane, 5));
    const fibre = tile.fbm(x, y, 0.16, 0.005, 21, 2);
    const broad = tile.fbm(x, y, 0.9, 0.1, 31, 2);
    // A hand's width of drying crack here and there, along the grain.
    const check = tile.stamps(x, y, 0.7, 0.1, 41, (dx, dy, r) => {
      const u = dx / (0.05 + 0.09 * r[1]);
      if (r[0] > 0.4 || Math.abs(u) >= 1) return 0;
      return (1 - smooth(0.0006, 0.0028, Math.abs(dy - 0.02 * (r[2] - 0.5) * u))) * (1 - u * u);
    });
    const edge = 1 - smooth(0.001, 0.0065, Math.min(own, LANE - own));
    return {
      h: 0.7 + 0.12 * fibre - 0.18 * late - 0.5 * check - 0.65 * edge,
      tone: 0.72 + 0.2 * broad + 0.12 * fibre - 0.42 * late,
      a: 0.25 * late,
      b: Math.max(0.75 * edge, 0.8 * check),
      rough: 0.68 + 0.06 * fibre + 0.14 * check + 0.12 * edge,
    };
  },
});

/**
 * UV of a point on board number `board`: `along` metres down it and `across` 0..1 from one edge to the
 * other. The board is `wide` metres; the painting is enlarged or reduced to fit, both ways alike.
 * Neighbours take different lanes and start elsewhere along them, so no two boards are the same.
 */
export function boardUv(board: number, along: number, across: number, wide: number): Vec2 {
  const lane = ((board % LANES) + LANES) % LANES;
  const start = hash(board, 1, 17) * SPAN;
  const f = Math.min(1, Math.max(0, across));
  // A board turned end for end is another board.
  const g = hash(board, 2, 17) < 0.5 ? f : 1 - f;
  return rowUv(stripRect(LONG_BOARDS), start + (along * LANE) / wide, (lane + g) / LANES);
}

/** `mesh` as one board: `lie` says how far along and across (0..1) it each point is. */
export function asBoard(
  mesh: Mesh,
  board: number,
  wide: number,
  lie: (p: Vec3, normal: Vec3) => Vec2,
): Mesh {
  const uvs = new Float32Array(mesh.uvs.length);
  const at = (a: Float32Array, v: number): Vec3 => [
    a[v * 3] ?? 0,
    a[v * 3 + 1] ?? 0,
    a[v * 3 + 2] ?? 0,
  ];
  for (let v = 0; v < uvs.length / 2; v++) {
    const [along, across] = lie(at(mesh.positions, v), at(mesh.normals, v));
    uvs.set(boardUv(board, along, across, wide), v * 2);
  }
  return mappedOnto({ ...mesh, uvs }, LONG_BOARDS);
}

/**
 * The turned side of a cask or a tub (its axis Z) as `staves` full-length boards standing up, `wide`
 * metres at the bilge. A lathe's own U runs round the axis, which laid the grain and dark boards across
 * the staves. Ends (triangles flat in z) keep the UVs they came with.
 */
export function staved(m: Mesh, staves: number, wide: number): Mesh {
  const turn = 2 * Math.PI;
  // The last stave stands beside the first: where both would be the same lane, it takes the next one.
  const boardOf = (stave: number): number =>
    stave === staves - 1 && stave % LANES === 0 ? stave + 1 : stave;
  const b = new MeshBuilder();
  const v3 = (a: Float32Array, v: number): Vec3 => [
    a[v * 3] ?? 0,
    a[v * 3 + 1] ?? 0,
    a[v * 3 + 2] ?? 0,
  ];
  for (let t = 0; t < m.indices.length; t += 3) {
    const ids = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
    const at = ids.map((v) => v3(m.positions, v));
    const z = at.map((p) => p[2]);
    const flat = Math.max(...z) - Math.min(...z) < 1e-6;
    // The joint at angle 0 is the last stave's as much as the first's.
    const angles = at.map((p) => (dmath.atan2(p[1], p[0]) + turn) % turn);
    const top = Math.max(...angles);
    const place = angles.map((a) => ((top - a > Math.PI ? a + turn : a) / turn) * staves);
    const stave = Math.floor(place.reduce((s, x) => s + x, 0) / 3);
    const [i = 0, j = 0, k = 0] = ids.map((v, n) =>
      b.vertex({
        p: v3(m.positions, v),
        n: v3(m.normals, v),
        color: v3(m.colors, v),
        uv: flat
          ? [m.uvs[v * 2] ?? 0, m.uvs[v * 2 + 1] ?? 0]
          : boardUv(boardOf(stave % staves), z[n] ?? 0, (place[n] ?? 0) - stave, wide),
      }),
    );
    b.tri(i, j, k);
  }
  return mappedOnto(b.build(), LONG_BOARDS);
}
