// The Brinehound's upper hull: a welded box over the tracks with its long edges ground to a bevel, which
// is what catches the light along the deck and down the glacis. The front ends in a blunt nose plate.

import {
  dmath,
  type Lod,
  type Mesh,
  MeshBuilder,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { BONE, BONE_EDGE } from '../_lib/rts/style.ts';
import { TRACK_W, TRACK_Y } from './running.ts';

/** Height of the hull's roof (m). */
export const DECK = 1.42;
/** Half its width, over the tracks. */
export const HALF_W = TRACK_Y + TRACK_W / 2 + 0.03;
/** The glacis line in XZ: from the deck's crease down to where it would end in a blade. */
export const CREASE = { x: 1.55, z: DECK } as const;
export const FOOT = { x: 2.62, z: 0.93 } as const;
/** How far the bevel takes the edge back, on the deck and on the side alike. */
export const BEVEL = 0.05;

const NOSE = 2.48;
const UNDER = 0.93;
/** The upper hull's open underside, nose to tail: the lower hull closes it between the tracks. */
export const SOLE = { front: NOSE, tail: -2.62, z: UNDER } as const;
/** The hull's outline in XZ from the nose's foot over the deck to the tail's. */
const OUTLINE: readonly Vec2[] = [
  [NOSE, UNDER],
  [NOSE, FOOT.z + ((FOOT.x - NOSE) * (CREASE.z - FOOT.z)) / (FOOT.x - CREASE.x)],
  [CREASE.x, CREASE.z],
  [-2.3, DECK],
  [-2.62, 1.12],
  [-2.62, UNDER],
];

/** Which corners of the outline are ground back. Far, the bevel runs out over the glacis and the tail. */
const GROUND: Record<Lod, readonly number[]> = {
  0: [1, 1, 1, 1, 1, 1],
  1: [1, 1, 1, 1, 1, 1],
  2: [0, 0, 1, 1, 0, 0],
};

/** `OUTLINE` with every corner moved `by[i]` metres inwards; its two feet stay on the underside. */
function inset(by: readonly number[]): Vec2[] {
  const last = OUTLINE.length - 1;
  const inward = (i: number): Vec2 => {
    const [a, b] = [OUTLINE[i] ?? [0, 0], OUTLINE[i + 1] ?? [0, 0]];
    const l = dmath.hypot(b[0] - a[0], b[1] - a[1]);
    return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
  };
  return OUTLINE.map(([x, z], i) => {
    const d = by[i] ?? 0;
    if (i === 0) return [x - d, z];
    if (i === last) return [x + d, z];
    const [p, q] = [inward(i - 1), inward(i)];
    const k = d / (1 + p[0] * q[0] + p[1] * q[1]);
    return [x + (p[0] + q[0]) * k, z + (p[1] + q[1]) * k];
  });
}

/** Deck, glacis, nose and tail, both sides and the bevels between; open underneath (`undersides`). */
export function upperHull(lod: Lod): Mesh {
  const b = new MeshBuilder();
  const back = GROUND[lod].map((g) => g * BEVEL);
  const side = inset(back);
  /** A flat face through `ps`, counter-clockwise from outside; corners that coincide count once. */
  const face = (all: readonly Vec3[], color: Vec3): void => {
    const ps = all.filter((p, i) => {
      const q = all[(i + 1) % all.length] ?? p;
      return dmath.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > 1e-6;
    });
    const [o, p, q] = ps;
    if (!o || !p || !q) return;
    const e: Vec3 = [p[0] - o[0], p[1] - o[1], p[2] - o[2]];
    const f: Vec3 = [q[0] - o[0], q[1] - o[1], q[2] - o[2]];
    const c: Vec3 = [
      e[1] * f[2] - e[2] * f[1],
      e[2] * f[0] - e[0] * f[2],
      e[0] * f[1] - e[1] * f[0],
    ];
    const l = dmath.hypot(c[0], c[1], c[2]);
    const n: Vec3 = [c[0] / l, c[1] / l, c[2] / l];
    const ids = ps.map((at) => b.vertex({ p: at, n, uv: [0, 0], color }));
    for (let i = 1; i + 1 < ids.length; i++) b.tri(ids[0] ?? 0, ids[i] ?? 0, ids[i + 1] ?? 0);
  };
  /** The same face on both sides of the hull: `at(s)` runs counter-clockwise on the left (+Y) one. */
  const both = (at: (s: 1 | -1) => Vec3[], color: Vec3): void => {
    face(at(1), color);
    face(at(-1).reverse(), color);
  };
  for (let i = 0; i + 1 < OUTLINE.length; i++) {
    const [[ax, az], [bx, bz]] = [OUTLINE[i] ?? [0, 0], OUTLINE[i + 1] ?? [0, 0]];
    const [[cx, cz], [dx, dz]] = [side[i] ?? [0, 0], side[i + 1] ?? [0, 0]];
    const [wa, wb] = [HALF_W - (back[i] ?? 0), HALF_W - (back[i + 1] ?? 0)];
    face(
      [
        [ax, -wa, az],
        [ax, wa, az],
        [bx, wb, bz],
        [bx, -wb, bz],
      ],
      BONE,
    );
    both(
      (s) => [
        [ax, s * wa, az],
        [cx, s * HALF_W, cz],
        [dx, s * HALF_W, dz],
        [bx, s * wb, bz],
      ],
      BONE_EDGE,
    );
  }
  both((s) => side.map(([x, z]): Vec3 => [x, s * HALF_W, z]).reverse(), BONE);
  return b.build();
}

/** What is seen from below between the hull proper and the fender's edge: two plain strips. */
export function fenderUndersides(inner: number, color: Vec3): Mesh {
  const b = new MeshBuilder();
  const [front, tail] = [OUTLINE[0]?.[0] ?? 0, OUTLINE.at(-1)?.[0] ?? 0];
  for (const s of [1, -1]) {
    const ids = (
      [
        [front, inner],
        [tail, inner],
        [tail, HALF_W],
        [front, HALF_W],
      ] as const
    ).map(([x, y]) => b.vertex({ p: [x, s * y, UNDER], n: [0, 0, -1], uv: [0, 0], color }));
    const [i, j, k, l] = s > 0 ? ids : ids.reverse();
    b.quad(i ?? 0, j ?? 0, k ?? 0, l ?? 0);
  }
  return b.build();
}

/** `m` far off, without the level face at height `z` that another part covers. */
export function uncovered(lod: Lod, m: Mesh, z: number): Mesh {
  if (lod < 2) return m;
  const kept: number[] = [];
  for (let t = 0; t < m.indices.length; t += 3) {
    const tri = [...m.indices.slice(t, t + 3)];
    if (tri.some((v) => Math.abs((m.positions[v * 3 + 2] ?? 0) - z) > 1e-4)) kept.push(...tri);
  }
  return { ...m, indices: Uint32Array.from(kept) };
}

/** What is left of the far plates' tone under the mud, the rain runs and the dust that near have corners
 *  to lie on: by part, red, green and blue. */
const FAR_TONE: Readonly<Record<string, Vec3>> = {
  hull: [0.78, 0.73, 0.68],
  prow: [0.66, 0.56, 0.46],
  skirts: [0.7, 0.58, 0.45],
};
/** The tail under the two stacks, black with their soot near. */
const SOOTED: Vec3 = [0.06, 0.052, 0.045];

/** A far plate of the hull as dirty as it is near: fouled all over, its faces that look astern sooted. */
export function fouled(name: string, m: Mesh): Mesh {
  const tone = FAR_TONE[name];
  if (!tone) return m;
  const colors = m.colors.map((c, i) => {
    const k = i % 3;
    const v = i - k;
    const fallen = name === 'hull' && (m.normals[v] ?? 0) < -0.5 ? 0.85 : 0;
    return c * (tone[k] ?? 1) * (1 - fallen) + (SOOTED[k] ?? 0) * fallen;
  });
  return { ...m, colors };
}
