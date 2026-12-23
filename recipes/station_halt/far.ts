// The far (LOD2) brick and slates at true scale. The library's LOD2 roof and walls stretch one band
// of a strip over a whole face, so brick courses streaked down the wall like red timber planks and
// slates ran down the slope as wedges. The far walls take the mid LOD's banded faces instead
// (`mass` at LOD1: the same quads cut at every strip band); the far roof takes its two gable walls
// from the LOD1 roof and tiles its two slopes in courses. That is a few dozen triangles, paid for
// by the far windows and doors keeping only their face (`faceOnly`): the 2-5 cm sides of a glass
// or door plate on the wall are not a pixel at that distance.

import {
  dmath,
  type Mesh,
  mappedOf,
  merge,
  planar,
  type RoofMeshOptions,
  roofMesh,
  type StripId,
  stripRect,
  tiled,
  type Vec3,
} from '@developerz.ai/ts23d';

/** The triangles of `m` that `keep` accepts, as a compact mesh. */
function filterTriangles(m: Mesh, keep: (a: number, b: number, c: number) => boolean): Mesh {
  const remap = new Int32Array(m.positions.length / 3).fill(-1);
  const order: number[] = [];
  const idx: number[] = [];
  for (let t = 0; t < m.indices.length; t += 3) {
    const tri = [m.indices[t] ?? 0, m.indices[t + 1] ?? 0, m.indices[t + 2] ?? 0] as const;
    if (!keep(...tri)) continue;
    for (const v of tri) {
      if ((remap[v] ?? -1) < 0) {
        remap[v] = order.length;
        order.push(v);
      }
      idx.push(remap[v] ?? 0);
    }
  }
  const pick = (a: Float32Array, k: number): Float32Array => {
    const out = new Float32Array(order.length * k);
    for (const [i, v] of order.entries()) out.set(a.subarray(v * k, v * k + k), i * k);
    return out;
  };
  return {
    positions: pick(m.positions, 3),
    normals: pick(m.normals, 3),
    uvs: pick(m.uvs, 2),
    colors: pick(m.colors, 3),
    indices: Uint32Array.from(idx),
    ...mappedOf(m),
  };
}

/** Whether a triangle of `m` stands upright on strip `id` / lies up-facing on it. */
const on =
  (m: Mesh, id: StripId, upright: boolean) =>
  (...tri: readonly number[]): boolean => {
    const r = stripRect(id);
    const v = tri.reduce((sum, i) => sum + (m.uvs[i * 2 + 1] ?? 0) / 3, 0);
    return (
      v > r.v0 &&
      v < r.v1 &&
      tri.every((i) => {
        const nz = m.normals[i * 3 + 2] ?? 0;
        return upright ? Math.abs(nz) < 0.1 : nz > 0.5;
      })
    );
  };

/**
 * The far roof: LOD2's trims and stacks, its slopes tiled in slates, and the gable infill (the
 * brick in the end-wall planes y = ±`gableY`) taken from the LOD1 roof, which cuts brick into
 * true-scale course bands. The stacks go plain: one band up a 2 m stack is a streak, and courses
 * on two stacks cost more than the rest of the roof. `slopes` is the mean of the near slates on the
 * slope toward −X and on the one toward +X, lichen and all. The cream boards round the roof hang under
 * the slopes' edge, a quad each: the far slope has no thickness.
 */
export function farRoof(
  o: RoofMeshOptions,
  brick: StripId,
  gableY: number,
  slopes: readonly [Vec3, Vec3],
): Mesh {
  /** The near roof's thickness, upright. */
  const slab = (o.thickness ?? 0.18) / dmath.cos(((o.pitchDeg ?? 0) * Math.PI) / 180);
  const far = roofMesh(o, 2);
  const mid = roofMesh(o, 1);
  const [farBrick, midBrick, slope] = [
    on(far, brick, true),
    on(mid, brick, true),
    on(far, 'slate', false),
  ];
  const inGable =
    (m: Mesh) =>
    (...tri: readonly number[]): boolean =>
      tri.every((v) => Math.abs(Math.abs(m.positions[v * 3 + 1] ?? 0) - gableY) < 1e-3);
  const [farGable, midGable] = [inGable(far), inGable(mid)];
  const plain = stripRect('plain');
  const stacks = filterTriangles(far, (...t) => farBrick(...t) && !farGable(...t));
  return merge([
    filterTriangles(far, (...t) => !farBrick(...t) && !slope(...t)),
    { ...stacks, uvs: stacks.uvs.map((v, i) => (i % 2 ? (plain.v0 + plain.v1) / 2 : v)) },
    filterTriangles(mid, (...t) => midBrick(...t) && midGable(...t)),
    ...([-1, 1] as const).map((s) =>
      slates(filterTriangles(far, slope), s, slopes[s < 0 ? 0 : 1], o.trim ?? o.color, slab),
    ),
  ]);
}

/** One slope (s = the side it falls to) in slate courses at true scale, over the same corners, with the
 *  boards along its eave and up its two gables, `deep` metres of them, in `trim`. */
function slates(tops: Mesh, s: 1 | -1, color: Vec3, trim: Vec3, deep: number): Mesh {
  let [eave, ridge, y] = [-Infinity, Infinity, 0];
  let [eaveZ, ridgeZ] = [0, 0];
  for (let i = 0; i < tops.positions.length; i += 3) {
    if ((tops.normals[i] ?? 0) * s <= 0) continue;
    const [px, py, pz] = [
      tops.positions[i] ?? 0,
      tops.positions[i + 1] ?? 0,
      tops.positions[i + 2] ?? 0,
    ];
    if (px * s > eave) [eave, eaveZ] = [px * s, pz];
    if (px * s < ridge) [ridge, ridgeZ] = [px * s, pz];
    y = Math.max(y, Math.abs(py));
  }
  const low = (p: Vec3): Vec3 => [p[0], p[1], p[2] - deep];
  const board = (a: Vec3, b: Vec3): Mesh =>
    planar({ points: [low(a), low(b), b, a], color: trim, strip: 'plain' });
  /** A corner of the slope: at its eave or its ridge, `end` the gable. */
  const at = (up: boolean, end: number): Vec3 =>
    up ? [ridge * s, end * y, ridgeZ] : [eave * s, end * y, eaveZ];
  return merge([
    tiled({
      origin: [eave * s, -y * s, eaveZ],
      u: [0, 2 * y * s, 0],
      v: [(ridge - eave) * s, 0, ridgeZ - eaveZ],
      color,
      strip: 'slate',
      // From across the ridge one looks up under the overhang at the gables.
      doubleSided: true,
    }),
    board(at(false, -s), at(false, s)),
    board(at(false, s), at(true, s)),
    board(at(true, -s), at(false, -s)),
  ]);
}

/** Only the triangles of `m` facing `out` (a plate's front face, without its thin sides). */
export function faceOnly(m: Mesh, out: Vec3): Mesh {
  const facing = (v: number): boolean =>
    (m.normals[v * 3] ?? 0) * out[0] +
      (m.normals[v * 3 + 1] ?? 0) * out[1] +
      (m.normals[v * 3 + 2] ?? 0) * out[2] >
    0.9;
  return filterTriangles(m, (a, b, c) => facing(a) && facing(b) && facing(c));
}
