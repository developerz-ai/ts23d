// The salted top of a slab from further away: a picture of a broken crust on its basalt, laid whole on the
// face. As a face of one colour it was salt from edge to edge, and the dark frame round every slab was gone
// from LOD1 on; as geometry that frame costs more triangles than a far slab has.

import { dmath, type Mesh, mappedOnto, stripRect } from '@developerz.ai/ts23d';
import { hash, smooth, Tile } from '../_lib/surface/noise.ts';
import { rowUv } from '../_lib/surface/sheet-map.ts';
import { sheetRow } from '../_lib/surface/sheet-row.ts';

/** Crusts on the strip side by side, no two broken alike; each is one unit wide and one high. */
const CRUSTS = 4;
const tile = new Tile(CRUSTS, 1);

/** Share of the picture's radius that crust number `i` covers in direction `turn` (0..1 of a round): long
 *  plain breaks between a few corners, none of which reaches the rim. */
function reach(i: number, turn: number): number {
  const corners = 9;
  const at = turn * corners;
  const k = Math.floor(at);
  const corner = (c: number): number => 0.76 + 0.17 * hash(c % corners, i, 71);
  return corner(k) + (corner(k + 1) - corner(k)) * (at - k);
}

export const SALT_FAR = sheetRow({
  id: 'sunstone_salt_far',
  row: 8,
  span: CRUSTS,
  band: 1,
  depth: 0.004,
  // The basalt under a salt's vertex colour, the broken edge, the bloom.
  ramp: [
    [0, '#3c3d45'],
    [0.35, '#5c5b56'],
    [0.7, '#d2cfc9'],
    [1, '#ffffff'],
  ],
  stains: ['#8a8071', '#33333a'],
  description: 'Four broken salt crusts on basalt, each whole (vertex colour = the salt)',
  at: (x, y) => {
    const i = Math.min(CRUSTS - 1, Math.floor(x));
    const [px, py] = [(x - i - 0.5) * 2, (y - 0.5) * 2];
    const r = dmath.hypot(px, py);
    const turn = dmath.atan2(py, px) / (2 * Math.PI) + 0.5;
    const blot = tile.fbm(x, y, 0.16, 0.2, 72, 2);
    const inside = reach(i, turn) - r;
    // Two of them have snapped across.
    const gap = i % 2 === 0 ? Math.abs(py * 0.9 + px * 0.35 - 0.1 * blot) : 1;
    // Both edges are wider than a row of texels (a sixteenth here), or they come out as a saw.
    const salt = smooth(-0.07, 0.07, inside) * smooth(0, 0.15, gap);
    // No corner of a slab lies outside the round, but the small mipmaps average it in: as pale as a crust.
    const spare = smooth(1.06, 1.12, r);
    const crest = salt * (1 - smooth(0.05, 0.16, inside));
    return {
      h: 0.2 + 0.7 * salt,
      tone: 0.12 * blot + 0.7 * spare + salt * (0.7 + 0.2 * blot + 0.12 * crest),
      a: salt * 0.2 * smooth(0.55, 0.75, blot),
      b: 0,
      rough: 0.85,
    };
  },
});

/** `face`, the level top of a slab, with crust number `i` on it: every corner lies on the picture's rim, so
 *  that the dark frame runs round it whatever its shape. */
export function crusted(face: Mesh, i: number): Mesh {
  const used = [...new Set(face.indices)];
  const mean = (k: number): number =>
    used.reduce((sum, v) => sum + (face.positions[v * 3 + k] ?? 0), 0) / used.length;
  const [cx, cy] = [mean(0), mean(1)];
  const rect = stripRect(SALT_FAR);
  const uvs = new Float32Array(face.uvs);
  for (const v of used) {
    const a = dmath.atan2((face.positions[v * 3 + 1] ?? 0) - cy, (face.positions[v * 3] ?? 0) - cx);
    uvs.set(rowUv(rect, (i % CRUSTS) + 0.5 + 0.49 * dmath.cos(a), 0.5 + 0.5 * dmath.sin(a)), v * 2);
  }
  return mappedOnto({ ...face, uvs }, SALT_FAR);
}
