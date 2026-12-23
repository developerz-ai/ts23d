// Brick that keeps every bed joint. A strip's first and last ten texel rows are a smear (so mips
// never sample the neighbour), which on a plain 0.45 m brick band swallowed the joint between each
// pair of bands: two courses in six ran together and the wall read as horizontal boards. Here the
// strip holds nine courses, a wall row shows five from its middle, and each row starts at its own
// brick (half a brick on every other row, to keep the bond) so the same five do not stack up.

import {
  defineMaterial,
  type MaterialPainter,
  type Mesh,
  mappedOnto,
  stripRect,
} from '@developerz.ai/ts23d';

/** Brick course height and brick length, metres (UK brick: 65 + 10, 215 + 10). */
const COURSE = 0.075;
const BRICK_L = 0.225;
const SHOWN = 5;
const PAINTED = 9;
/** The first painted course a wall row shows: two up, so the smear repeats a brick, not a joint
 *  (a mortar-coloured smear drew a pale line up the wall at every row from ten metres off). */
const FIRST = 2;
/** Strip metres per wall metre up the wall: the painted courses are squeezed to be shown whole. */
const SQUEEZE = SHOWN / PAINTED;

/** A faint tone per course: each kiln batch laid in runs. */
const courseTone: MaterialPainter = (s, kit) => {
  kit.each((i, _xm, ym) => {
    const k = Math.floor(ym / (COURSE * SQUEEZE));
    s.tone[i] = (s.tone[i] ?? 1) * (1 + 0.08 * (kit.hash(k, 3) - 0.5));
  });
};

export const BRICK = defineMaterial({
  id: 'station_brick',
  kind: 'bond',
  scaleMetres: SHOWN * COURSE,
  roughness: 0.85,
  params: { course: COURSE * SQUEEZE, length: BRICK_L, mortar: 0.009, variation: 0.3 },
  paint: courseTone,
  description: 'GWR red facing brick: a small per-brick spread, a faint tone per course.',
});

/** Every brick face of `m` onto the strip's middle courses, each wall row from its own brick. */
export function coursed(m: Mesh): Mesh {
  const r = stripRect(BRICK);
  const h = r.v1 - r.v0;
  const brickU = (r.u1 - r.u0) / Math.round(r.metres / BRICK_L);
  const uvs = new Float32Array(m.uvs);
  // By triangle: a corner exactly on the strip's edge could as well be its neighbour's.
  const brick = new Set<number>();
  for (let t = 0; t < m.indices.length; t += 3) {
    const tri = [m.indices[t] ?? 0, m.indices[t + 1] ?? 0, m.indices[t + 2] ?? 0];
    const mid = tri.reduce((sum, i) => sum + (m.uvs[i * 2 + 1] ?? 0) / 3, 0);
    if (mid > r.v0 && mid < r.v1) for (const i of tri) brick.add(i);
  }
  for (const i of brick) {
    const f = ((uvs[i * 2 + 1] ?? 0) - r.v0) / h;
    // Which wall row: a row's foot sits at one height for all its corners.
    const row = Math.floor((m.positions[i * 3 + 2] ?? 0) / (SHOWN * COURSE) - f + 0.4);
    uvs[i * 2] = (uvs[i * 2] ?? 0) + brickU * ((Math.abs(row * 5) % 17) + (row & 1) / 2);
    uvs[i * 2 + 1] = r.v0 + h * (FIRST / PAINTED + f * SQUEEZE);
  }
  return brick.size > 0 ? mappedOnto({ ...m, uvs }, BRICK) : m;
}
