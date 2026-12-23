// Calm paint for metre-scale plate (dropship hull, container shell, locomotive jacket and tank).
// The library's `steel_painted` chips a fifth of the film every 5 cm and runs rust down it: right
// on a bracket, but over metres of hull it reads as rows of black dashes, longer still where a
// triangle taller than the strip's band squeezes the band over itself. Here the film keeps only
// the odd flake (wear on a big plate is laid by hand, where it has a cause), and `enamelOn` cuts
// the plates on the band edges so the strip lands at true scale on any height of plate.

import {
  boundsOf,
  defineMaterial,
  dmath,
  type Lod,
  type Mesh,
  MeshBuilder,
  mappedOf,
  mappedOnto,
  materialOf,
  type StripId,
  stripRect,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { MARGIN } from '../surface/sheet-map.ts';
import { bandCut, type Corner, cross } from './bands.ts';
import { HULL_RAINED, RAIN_BAND } from './rained.ts';

const FILM = {
  kind: 'metal',
  roughness: 0.5,
  metalness: 1,
  albedo: '#eeeeee',
  albedo2: '#5a5148',
  sources: ['https://physicallybased.info (iron, paint film roughness)'],
} as const;
const FILM_PARAMS = {
  paint: 1,
  paintRough: 0.42,
  cast: 0.2,
  streaks: 0,
  relief: 1,
  film: 0.0005,
  cavity: 0.5,
  cavityRough: 0.15,
  cavityRadius: 0.008,
} as const;

/** Smooth enamel on sheet steel (vertex colour = the paint): a level film, the odd flake. */
export const HULL_ENAMEL = defineMaterial({
  ...FILM,
  id: 'hull_enamel',
  scaleMetres: 0.5,
  params: { ...FILM_PARAMS, chips: 0.015 },
  description: 'Enamel on large sheet-steel plates (vertex colour = paint): smooth, the odd flake.',
});

/** The same film for LOD1 and LOD2: no flakes (under a pixel there), a 4 m band, so a coarse
 *  plate needs no cuts and has nothing on it to stretch. */
export const HULL_ENAMEL_FAR = defineMaterial({
  ...FILM,
  id: 'hull_enamel_far',
  scaleMetres: 4,
  params: { ...FILM_PARAMS, chips: 0 },
  description: 'Hull enamel at LOD1 and LOD2: the same film without flakes.',
});

/** The enamel for a LOD: flaked and cut at true scale near, plain film far. */
export const hullEnamel = (lod: Lod): StripId => (lod === 0 ? HULL_ENAMEL : HULL_ENAMEL_FAR);

/** A plate this little (share of the band) past a band edge is squeezed in, not cut. */
const SLACK = 0.08;

/**
 * Put every enamelled triangle on `strip` at true scale: box projection by the face normal's
 * dominant axis, cut where the strip's band ends (bands.ts). Every other band runs mirrored, so
 * the film carries on across the cut. A triangle no taller than a band stays whole, its V counted
 * from its own foot: neighbours may disagree there, which this level film does not show
 * (rained.test.ts holds its tone to 2 %), and one origin for all would cut a locomotive into 2.5k
 * more triangles. `HULL_RAINED` repeats instead of mirroring, or rain would run up every other
 * band, and counts every V from the foot of the whole part, or runs would jump between triangles.
 * Enamelled means built on `HULL_ENAMEL`, or authored in one of `paints` (flat colours: run it before a
 * wash changes them); `HULL_RAINED` with `paints` goes by the colours alone. Other triangles keep their UVs.
 */
export function enamelOn(
  m: Mesh,
  strip: StripId,
  paints: readonly Vec3[] = [],
  /** Enlarges the painting both ways alike: a far LOD then needs fewer cuts. */
  spread = 1,
): Mesh {
  const r = stripRect(strip);
  const rained = strip === HULL_RAINED;
  const band = (rained ? RAIN_BAND : materialOf(strip).recipe.scaleMetres) * spread;
  // The sheet fills the outer eighths of a row with copies of its edge texels.
  const pad = rained ? MARGIN : 0;
  const half = 0.5 / 4096;
  // Asking for a strip's place reserves its sheet row: only where a part may have been built on it.
  const near = rained && paints.length > 0 ? null : stripRect(HULL_ENAMEL);
  // Rained bands start at the part's own edge: most parts are lower than one and stay uncut.
  const low = boundsOf(m).min;
  const painted = (q: Corner): boolean =>
    (near !== null && q.uv[1] >= near.v0 && q.uv[1] <= near.v1) ||
    paints.some((p) => p.every((x, k) => Math.abs(x - (q.c[k] ?? 0)) < 1e-4));
  const face = (corners: readonly [Corner, Corner, Corner]): Face | null => {
    if (!corners.every(painted)) return null;
    const n = cross(corners[0].p, corners[1].p, corners[2].p);
    const [nx, ny, nz] = [Math.abs(n[0]), Math.abs(n[1]), Math.abs(n[2])];
    const lies = nz >= Math.max(nx, ny);
    // Water on a plate that lies runs down its slope, on top of it or clinging under it: V climbs
    // whichever way the plate does.
    const slope = rained && lies && nx > ny ? 0 : 1;
    const [ku, kv]: readonly [0 | 1, 0 | 1 | 2] = lies
      ? [slope === 0 ? 1 : 0, slope]
      : nx >= ny
        ? [1, 2]
        : [0, 2];
    const falls = rained && lies && n[kv] * n[2] > 0;
    const vs = corners.map((q) => q.p[kv]);
    const [lo, hi] = [Math.min(...vs), Math.max(...vs)];
    if (!rained && hi - lo <= band * (1 + SLACK))
      return { ku, kv, foot: lo, scale: Math.max(band, hi - lo), first: 0, planes: [], falls };
    const slack = rained ? 1e-4 : SLACK;
    const foot = rained ? low[kv] : 0;
    const first = Math.floor((lo - foot) / band + slack);
    const planes: number[] = [];
    for (let k = first + 1; foot + k * band < hi - slack * band; k++) planes.push(foot + k * band);
    return { ku, kv, foot, scale: band, first, planes, falls };
  };
  const faces: (Face | null)[] = [];
  const cut = bandCut(m, (corners) => {
    const f = face(corners);
    faces.push(f);
    return f && { axis: f.kv, planes: f.planes };
  });
  const b = new MeshBuilder();
  for (const [t, pieces] of cut.entries()) {
    const f = faces[t];
    for (const [i, piece] of pieces.entries())
      for (const tri of piece) {
        const ids = tri.map((q) => {
          const l = dmath.norm(q.n) || 1;
          let uv: Vec2 = [q.uv[0], q.uv[1]];
          if (f) {
            const k = f.first + i;
            const up = Math.min(1, Math.max(0, (q.p[f.kv] - f.foot) / f.scale - k));
            uv = [
              r.u0 + (q.p[f.ku] / (r.metres * spread)) * (r.u1 - r.u0),
              r.v0 +
                half +
                (pad + (1 - 2 * pad) * ((rained ? f.falls : k % 2 !== 0) ? 1 - up : up)) *
                  (r.v1 - r.v0 - 2 * half),
            ];
          }
          return b.vertex({ p: q.p, n: [q.n[0] / l, q.n[1] / l, q.n[2] / l], uv, color: q.c });
        });
        b.tri(ids[0] ?? 0, ids[1] ?? 0, ids[2] ?? 0);
      }
  }
  const out = { ...b.build(), ...mappedOf(m) };
  return faces.some(Boolean) ? mappedOnto(out, strip) : out;
}

/** How one painted triangle lies on the strip. */
interface Face {
  /** World axes the strip's U and V run along. */
  readonly ku: 0 | 1;
  readonly kv: 0 | 1 | 2;
  /** Height V starts from, and the metres one band covers from there. */
  readonly foot: number;
  readonly scale: number;
  /** Index of the lowest band it touches, and the planes it is cut on above that. */
  readonly first: number;
  readonly planes: readonly number[];
  /** The plate slopes down along +V: the strip lies on it upside down. */
  readonly falls: boolean;
}
