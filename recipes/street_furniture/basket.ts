// The cast basket round the lantern's globe (drawing LUM-005_1): four ribs rise from the foot, each
// splits in two, and every branch leans over to meet its neighbour's in an arch between the ribs; a
// second, smaller arch crowns each rib. The bar turns from a square rib to a broad leaf that flares
// out at the crowns, which is what gives the lantern its flower-like rim.

import {
  dmath,
  type Mesh,
  MeshBuilder,
  mappedOnto,
  merge,
  place,
  planar,
  stripRect,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { IN } from './inches.ts';
import { BLACK, ENAMEL } from './materials.ts';
import { faceNormals } from './turned.ts';

const rad = (d: number): number => (d * Math.PI) / 180;

/** One station of a bar: bearing (degrees), height and radius over the cap (inches), the bar's
 *  width across and depth outward (inches), and how far it leans out (degrees). */
interface Station {
  readonly deg: number;
  readonly z: number;
  readonly r: number;
  readonly wide: number;
  readonly deep: number;
  readonly lean: number;
}
const st = (deg: number, z: number, r: number, wide: number, deep: number, lean = 0): Station => ({
  deg,
  z,
  r,
  wide,
  deep,
  lean,
});

/** Half a rib and its branch, foot to crown (the drawing's silhouette gives r, its front view deg). */
const BRANCH: readonly Station[] = [
  st(4.6, 2.9, 4.45, 0.72, 0.85),
  st(3.6, 5.2, 5.75, 0.72, 0.87),
  st(3, 7.6, 7.05, 0.72, 0.87),
  st(3.1, 9.8, 7.9, 0.72, 0.87),
  st(5, 11.8, 8.45, 0.74, 0.87),
  st(8.8, 13.8, 8.72, 0.76, 0.87),
  st(14, 15.7, 8.7, 0.8, 0.95),
  st(20.5, 17.2, 8.55, 0.82, 1.1, 8),
  st(28, 18.3, 8.4, 0.9, 1.4, 20),
  st(34, 18.75, 8.35, 0.94, 1.65, 25),
  st(39.5, 19.02, 8.3, 0.95, 1.85, 30),
  st(45, 19.1, 8.3, 0.95, 1.95, 32),
];
/** Half of the small arch over a rib; it springs from the branch behind the leaves. */
const CROWN: readonly Station[] = [
  st(15, 15.9, 8.5, 0.3, 0.5),
  st(12.5, 17.3, 8.45, 0.75, 1.1, 8),
  st(7, 18.5, 8, 0.9, 1.7, 24),
  st(0, 19.15, 7.72, 0.95, 2, 32),
];
/** Leaves lapping each branch where the rib opens (LUM-005_1): bearing, height, length, width and
 *  how far the leaf slants with its branch (across per up). */
const LEAVES: readonly (readonly [number, number, number, number, number])[] = [
  [6, 12.9, 3, 0.95, 0.24],
  [10.6, 15.2, 2.8, 1.05, 0.42],
];

/** Section of the bar in its (across, outward) frame: two crisp faces falling from a ridge, straight
 *  sides, flat back. */
const SECTION: readonly Vec2[] = [
  [0, 0.5],
  [0.5, 0.3],
  [0.42, -0.5],
  [-0.42, -0.5],
  [-0.5, 0.3],
];
const FAR_SECTION: readonly Vec2[] = [
  [0, 0.5],
  [0.5, -0.4],
  [-0.5, -0.4],
];

/** `feet` closes both ends, for a bar whose ends show. */
function bar(stations: readonly Station[], section: readonly Vec2[], feet: boolean): Mesh {
  const at = (s: Station): Vec3 => [
    s.r * IN * dmath.cos(rad(s.deg)),
    s.r * IN * dmath.sin(rad(s.deg)),
    s.z * IN,
  ];
  // Every face of the section owns its two edges, so the bar's arrises stay crisp along its run.
  const S = section.length;
  const corners = section.flatMap((q, j) => [q, section[(j + 1) % S] ?? q]);
  const pos: Vec3[] = [];
  let along = 0;
  const runs: number[] = [];
  stations.forEach((s, i) => {
    const p = at(s);
    const a = at(stations[Math.max(0, i - 1)] ?? s);
    const b = at(stations[Math.min(stations.length - 1, i + 1)] ?? s);
    const t = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    const radial: Vec3 = [dmath.cos(rad(s.deg)), dmath.sin(rad(s.deg)), 0];
    const d = t[0] * radial[0] + t[1] * radial[1] + t[2] * radial[2];
    const out0 = unit([radial[0] - t[0] * d, radial[1] - t[1] * d, radial[2] - t[2] * d]);
    const side0 = cross(t, out0);
    // Lean the leaf's outer edge upward, whichever way this bar runs.
    const up = side0[2] >= 0 ? 1 : -1;
    const [c, q] = [dmath.cos(rad(s.lean)), dmath.sin(rad(s.lean)) * up];
    const out: Vec3 = [
      out0[0] * c + side0[0] * q,
      out0[1] * c + side0[1] * q,
      out0[2] * c + side0[2] * q,
    ];
    const side = cross(t, out);
    if (i > 0) {
      const o = at(stations[i - 1] ?? s);
      along += dmath.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2]);
    }
    runs.push(along);
    for (const [u, v] of corners)
      pos.push([
        p[0] + (side[0] * u * s.wide + out[0] * v * s.deep) * IN,
        p[1] + (side[1] * u * s.wide + out[1] * v * s.deep) * IN,
        p[2] + (side[2] * u * s.wide + out[2] * v * s.deep) * IN,
      ]);
  });
  const tris: [number, number, number][] = [];
  for (let i = 0; i + 1 < stations.length; i++)
    for (let j = 0; j < S; j++) {
      const [a, b] = [i * 2 * S + 2 * j, i * 2 * S + 2 * j + 1];
      tris.push([a, b, b + 2 * S], [a, b + 2 * S, a + 2 * S]);
    }
  const nrm = faceNormals(pos, tris);
  const rect = stripRect(ENAMEL);
  const mb = new MeshBuilder();
  pos.forEach((p, k) => {
    const n = unit(nrm[k] ?? [0, 0, 1]);
    const f = (k % (2 * S)) / (2 * S);
    mb.vertex({
      p,
      n,
      uv: [
        rect.u0 + ((runs[Math.floor(k / (2 * S))] ?? 0) / rect.metres) * (rect.u1 - rect.u0),
        rect.v0 + (0.2 + 0.6 * Math.min(f, 1 - f)) * (rect.v1 - rect.v0),
      ],
      color: BLACK,
    });
  });
  for (const [a, b, c] of tris) mb.tri(a, b, c);
  if (!feet) return mb.build();
  const end = (first: number): Vec3[] => section.map((_, j) => pos[first + 2 * j] ?? [0, 0, 0]);
  const ends = [end(0).reverse(), end((stations.length - 1) * 2 * S)];
  return merge([
    mb.build(),
    ...ends.map((points) => planar({ points, color: BLACK, strip: ENAMEL })),
  ]);
}

/** One pointed leaf lapped on the front of a branch: four faces off a raised midrib, a flat back. */
function leaf(deg: number, z: number, long: number, wide: number, slant: number): Mesh {
  const a = rad(deg);
  const [c, q] = [dmath.cos(a), dmath.sin(a)];
  const tilt = deg > 0 ? slant : -slant;
  const r = 8.45;
  const spot = (across: number, up: number, out: number): Vec3 => {
    const [x, y] = [r + out, across + up * tilt];
    return [(x * c - y * q) * IN, (x * q + y * c) * IN, (z + up) * IN];
  };
  const root = spot(0, -long / 2, 0.38);
  const tip = spot(0, long / 2, 0.5);
  const [left, right] = [spot(-wide / 2, -0.1 * long, 0.36), spot(wide / 2, -0.1 * long, 0.36)];
  const rib = spot(0, 0.02 * long, 0.62);
  return merge(
    [
      [root, right, rib],
      [right, tip, rib],
      [tip, left, rib],
      [left, root, rib],
      [root, left, tip],
      [root, tip, right],
    ].map((points) => planar({ points, color: BLACK, strip: ENAMEL })),
  );
}

const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (v: Vec3): Vec3 => {
  const l = dmath.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const mirror = (s: Station): Station => ({ ...s, deg: -s.deg });

/** The whole basket, its foot ring at `z` (metres). */
export function basket(lod: number, z: number): Mesh {
  const thin = (s: readonly Station[]): readonly Station[] =>
    lod === 0 ? s : s.filter((_, i) => i === s.length - 1 || i % (lod === 1 ? 2 : 6) === 0);
  const section = lod === 0 ? SECTION : FAR_SECTION;
  // A branch and its mirror image across the arch are one bar, crown in the middle.
  const half = thin(BRANCH);
  const arch = bar(
    [
      ...half,
      ...[...half]
        .reverse()
        .slice(1)
        .map((s) => ({ ...s, deg: 90 - s.deg })),
    ],
    section,
    // A rib's foot stands proud of the cup and shows from the pavement; a crown's ends are buried.
    true,
  );
  const crownHalf = thin(CROWN);
  const crown =
    lod < 2
      ? bar([...crownHalf, ...[...crownHalf].reverse().slice(1).map(mirror)], section, false)
      : null;
  const leaves =
    lod === 0
      ? merge(
          LEAVES.flatMap(([deg, h, long, wide, slant]) =>
            [deg, -deg].map((d) => leaf(d, h, long, wide, slant)),
          ),
        )
      : null;
  const out: Mesh[] = [];
  for (let k = 0; k < 4; k++) {
    if (leaves) out.push(place(leaves, { yaw: (k * Math.PI) / 2, at: [0, 0, z] }));
    out.push(place(arch, { yaw: (k * Math.PI) / 2, at: [0, 0, z] }));
    if (crown) out.push(place(crown, { yaw: (k * Math.PI) / 2, at: [0, 0, z] }));
  }
  return mappedOnto(merge(out), ENAMEL);
}
