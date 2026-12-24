// The hall's dressed stone as one painted strip, for the LODs that lay no block of their own: two courses
// of 1 m blocks in running bond, each stone its own tone, the joints in shadow. A far wall is one long box
// to a course (LOD1) or to a pair of them (LOD2), and in vertex colour alone it was striped, not built.

import {
  dmath,
  type Mesh,
  MeshBuilder,
  mappedOnto,
  type StripId,
  stripRect,
  type Vec3,
} from '@developerz.ai/ts23d';
import { smooth, Tile } from '../_lib/surface/noise.ts';
import { rowUv } from '../_lib/surface/sheet-map.ts';
import { type Spot, sheetRow } from '../_lib/surface/sheet-row.ts';
import { COURSE, WALL_T } from './plan.ts';

/** Metres along the wall before the stones repeat, and the length of one. */
const SPAN = 16;
const BLOCK = 1;
const BAND = 2 * COURSE;
/** Half a joint: with its two chamfers it is wider than the gap, and has to fill a texel. */
const HALF_JOINT = 0.024;
const tile = new Tile(SPAN, BAND);

/** A stone's own tone, 0..1: one in ten comes from a darker bed. */
function stoneTone(course: number, k: number): number {
  const id = Math.floor(k) + 0.5;
  const own = tile.fbm(id, (course + 0.5) * COURSE, BLOCK, COURSE, 21) * 0.5 + 0.5;
  const bed = tile.fbm(id, (course + 0.5) * COURSE, BLOCK, COURSE, 47) * 0.5 + 0.5;
  return bed < 0.18 ? 0.2 * own : 0.35 + 0.65 * own;
}

/** A spot `edge` metres from the nearest joint, on a stone of this tone. */
function stone(edge: number, tone: number, grain: number): Spot {
  const joint = 1 - smooth(HALF_JOINT * 0.5, HALF_JOINT * 1.3, edge);
  return {
    h: (1 - joint) * (0.9 + 0.1 * grain),
    tone: tone + 0.1 * grain,
    a: 0.5 * joint,
    b: 0,
    rough: 0.9,
  };
}

/** Metres to the nearer end of the cell of `size` that `x` lies in. */
const toEdge = (x: number, size: number): number => {
  const f = x / size - Math.floor(x / size);
  return Math.min(f, 1 - f) * size;
};

const LOOK = {
  span: SPAN,
  depth: 0.02,
  // With its joints a wall is as light as LOD0's blocks on `concrete` (far-colour.test.ts).
  ramp: [
    [0, '#b4b4b4'],
    [0.35, '#c8c8c8'],
    [1, '#e2e2e2'],
  ],
  stains: ['#3a3834', '#ffffff'],
} as const;

export const LAID_STONE: StripId = sheetRow({
  ...LOOK,
  id: 'warden_ashlar',
  row: 11,
  band: BAND,
  description: 'Dressed 1 × 0.5 m blocks in running bond, two courses to the row (vertex = stone)',
  at: (x, y) => {
    const course = y < COURSE ? 0 : 1;
    const along = (x / BLOCK + course / 2) % SPAN;
    const edge = Math.min(toEdge(along * BLOCK, BLOCK), toEdge(y, COURSE));
    return stone(edge, stoneTone(course, Math.floor(along)), tile.fbm(x, y, 0.16, 0.16, 5, 2));
  },
});

/** One side of the far drum, an octagon's: the row's width. */
const SIDE = 1.4;

/**
 * The same stones for one quad as tall as a tower: the row runs up the wall, where a sheet repeats, and
 * covers one side of the drum. Its odd courses break joint at the corners, half a block to either side.
 */
export const LAID_DRUM: StripId = sheetRow({
  ...LOOK,
  id: 'warden_drum',
  row: 9, // 10 is the tank's `armour_paint`, which stands beside it in rts_faction
  band: SIDE,
  description: 'Courses of a round tower, up the row: one side of the drum wide (vertex = stone)',
  at: (x, y) => {
    const course = Math.floor(x / COURSE);
    const odd = course % 2;
    const edge = Math.min(toEdge(y + (odd * SIDE) / 2, SIDE), toEdge(x, COURSE));
    // Half blocks of two sides make one stone, so all of those share a tone.
    const own = odd ? 0.62 : stoneTone(0, course / 2);
    return stone(edge, own, tile.fbm(x, y, 0.16, 0.16, 5, 2));
  },
});

type Corners = readonly [Vec3, Vec3, Vec3];
type Uv = readonly [u: number, v: number];

const read = (a: Float32Array, v: number): Vec3 => [
  a[v * 3] ?? 0,
  a[v * 3 + 1] ?? 0,
  a[v * 3 + 2] ?? 0,
];

/** `m` with the faces `lay` answers for mapped onto `strip`; the others keep what they wear. */
function remapped(
  m: Mesh,
  strip: StripId,
  lay: (ps: Corners, n: Vec3) => ((p: Vec3) => Uv) | undefined,
): Mesh {
  const b = new MeshBuilder();
  const made = new Map<string, number>();
  for (let t = 0; t < m.indices.length; t += 3) {
    const [x, y, z] = [m.indices[t] ?? 0, m.indices[t + 1] ?? 0, m.indices[t + 2] ?? 0];
    const at = (v: number): Vec3 => read(m.positions, v);
    const uvOf = lay([at(x), at(y), at(z)], read(m.normals, x));
    const [i = 0, j = 0, k = 0] = [x, y, z].map((v) => {
      const [u, w] = uvOf?.(at(v)) ?? [m.uvs[v * 2] ?? 0, m.uvs[v * 2 + 1] ?? 0];
      const key = `${v}:${u}:${w}`;
      const id =
        made.get(key) ??
        b.vertex({
          p: at(v),
          n: read(m.normals, v),
          uv: [u, w],
          color: read(m.colors, v),
        });
      made.set(key, id);
      return id;
    });
    b.tri(i, j, k);
  }
  return mappedOnto({ ...m, ...b.build() }, strip);
}

const middle = (a: number, b: number, c: number): number =>
  (Math.min(a, b, c) + Math.max(a, b, c)) / 2;

/** A face's place on the row of two courses. None may cross the bed over a pair: the row ends there. */
function onCourses(ps: Corners, along: (p: Vec3) => number, foot: number): (p: Vec3) => Uv {
  const rect = stripRect(LAID_STONE);
  const mid = middle(ps[0][2], ps[1][2], ps[2][2]) - foot;
  const bed = foot + Math.floor(mid / BAND) * BAND;
  return (p) => rowUv(rect, along(p), (p[2] - bed) / BAND);
}

/**
 * A straight wall from `origin` along `dir`, its face and its ends laid in stone. (Its back, looking away
 * from `out`, shows no joints up close either.)
 */
export function laidWall(m: Mesh, wall: { origin: Vec3; dir: Vec3; out: Vec3 }): Mesh {
  const { origin: o, dir, out } = wall;
  const on = (p: Vec3, axis: Vec3): number => (p[0] - o[0]) * axis[0] + (p[1] - o[1]) * axis[1];
  return remapped(m, LAID_STONE, (ps, n) => {
    if (n[0] * out[0] + n[1] * out[1] > 0.9) return onCourses(ps, (p) => on(p, dir), o[2]);
    // An end shows its stones across the wall, from the joint at its outer corner.
    if (Math.abs(n[0] * dir[0] + n[1] * dir[1]) > 0.9)
      return onCourses(ps, (p) => WALL_T / 2 - on(p, out), o[2]);
    return undefined;
  });
}

/**
 * The outside of a drum of radius `r` in `sides`, laid from height `from` up. Cut at every course
 * (`coursed`) it wears the wall's row, whole blocks round it; else each side is one quad on `LAID_DRUM`.
 */
export function laidDrum(
  m: Mesh,
  at: Vec3,
  r: number,
  o: { readonly from: number; readonly sides: number; readonly coursed: boolean },
): Mesh {
  const blocks = Math.round((2 * Math.PI * r) / BLOCK);
  const turn = (p: Vec3): number => dmath.atan2(p[1] - at[1], p[0] - at[0]) / (2 * Math.PI);
  return remapped(m, o.coursed ? LAID_STONE : LAID_DRUM, (ps, n) => {
    if (Math.abs(n[2]) > 0.3 || ps.some((p) => p[2] < o.from - 0.01)) return undefined;
    if (ps.some((p) => dmath.hypot(p[0] - at[0], p[1] - at[1]) < r - 0.04)) return undefined;
    const mid = turn([
      (ps[0][0] + ps[1][0] + ps[2][0]) / 3,
      (ps[0][1] + ps[1][1] + ps[2][1]) / 3,
      0,
    ]);
    // Next to the middle of its face (and above 0), so no face runs back round the drum.
    const round = (p: Vec3): number => turn(p) + Math.round(mid - turn(p)) + 1;
    if (o.coursed) return onCourses(ps, (p) => round(p) * blocks * BLOCK, o.from);
    // A lathe's first corner stands at −90°. Every side starts three pairs of courses further up.
    const place = (t: number): number => (t + 0.25) * o.sides;
    const side = Math.floor(place(mid + 1));
    const rect = stripRect(LAID_DRUM);
    return (p) => rowUv(rect, p[2] - o.from + (side % 8) * 6 * COURSE, place(round(p)) - side);
  });
}
