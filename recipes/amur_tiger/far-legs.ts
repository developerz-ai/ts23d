// The far mesh's legs (LOD2), whose cells would break them up: a sleeve of six rings a leg, each cast on
// the near leg's own sculpt where the eye reads a cat's leg (elbow, the belly of the forearm, the thin of
// the shaft, wrist; stifle, shank, the point of the hock, the cannon), into the paw that grows out of it
// (far-paws.ts), and dark bands on its outer faces, four triangles each, laid on the sleeve's own facets.
// Tubes with a ring per joint read as pipes, and carried no stripe.

import {
  type Field,
  type Mesh,
  MeshBuilder,
  merge,
  place,
  sculptField,
  stripRect,
  type Vec3,
} from '@developerz.ai/ts23d';
import { smoothstep, spline, v3 } from '../_lib/creature/curve.ts';
import { castRing, ROUND } from '../_lib/creature/limb-rings.ts';
import type { SkinNode } from '../_lib/creature/skin.ts';
import { heightGrade } from './coat.ts';
import { type FootSize, farPaw } from './far-paws.ts';
import { legBands } from './leg-stripes.ts';
import { foreChain, hindChain, legForms } from './legs.ts';
import { C } from './palette.ts';
import { SK } from './skeleton.ts';

const f = SK.fore;
const h = SK.hind;
const SIDES = ROUND.length;

/** The mesh with its normals read off its faces as they now lie, round every place; `was` tells the
 *  faces of a tube's side from its flat end. */
function shaded(m: Mesh): Mesh {
  const [P, N] = [m.positions, m.normals];
  const at = (a: Float32Array, i: number): Vec3 => [
    a[i * 3] ?? 0,
    a[i * 3 + 1] ?? 0,
    a[i * 3 + 2] ?? 0,
  ];
  const place = (i: number): string =>
    at(P, i)
      .map((c) => Math.round(c * 1e5))
      .join();
  const round = new Map<string, Vec3[]>();
  for (let t = 0; t < m.indices.length; t += 3) {
    const ids = [0, 1, 2].map((k) => m.indices[t + k] ?? 0) as [number, number, number];
    const [a, b, c] = ids.map((i) => at(P, i)) as [Vec3, Vec3, Vec3];
    const face = v3.cross(v3.sub(b, a), v3.sub(c, a));
    for (const i of ids) round.set(place(i), [...(round.get(place(i)) ?? []), face]);
  }
  const normals = new Float32Array(N);
  for (let i = 0; i < N.length / 3; i++) {
    const was = at(N, i);
    const mine = (round.get(place(i)) ?? []).filter((f) => v3.dot(f, was) > 0.2 * v3.len(f));
    const sum = mine.reduce(v3.add, [0, 0, 0] as Vec3);
    if (v3.len(sum) > 0) normals.set(v3.norm(sum), i * 3);
  }
  return { ...m, normals };
}

/** The part of a far leg above the elbow and stifle drawn in under the trunk's skin: what stood out
 *  of it showed as a cut tube end on the shoulder and hip. */
function underSkin(leg: Mesh, trunk: Field): Mesh {
  const positions = new Float32Array(leg.positions);
  for (let i = 0; i < positions.length; i += 3) {
    const p: [number, number, number] = [
      positions[i] ?? 0,
      positions[i + 1] ?? 0,
      positions[i + 2] ?? 0,
    ];
    const above = smoothstep(f.elbow[2] - 0.02, h.knee[2] + 0.02, p[2]);
    if (above === 0) continue;
    const y = p[1];
    for (let k = 0; k < 30 && trunk(p) > -0.01 && p[1] > 0.03; k++) p[1] -= 0.006;
    positions[i + 1] = y + (p[1] - y) * above;
  }
  return shaded({ ...leg, positions });
}

/** Samples a span of a leg's axis. */
const PER = 12;

/** Rings of a leg, joint + share of the span under it: from under the trunk's skin to over the paw. */
const RINGS = { fore: [1.02, 1.4, 1.8, 2], hind: [1.05, 1.55, 1.97, 2.45] } as const;
/** What the coat adds to the hide's outline, metres: at the elbow or stifle, and below. */
const HAIR = [0.016, 0.007] as const;

/** A leg's rings, trunk → paw, corners as `ROUND` counts them. */
function rings(leg: 'fore' | 'hind', chain: readonly SkinNode[]): Vec3[][] {
  const path = spline(
    chain.map((n) => n.at),
    PER,
  );
  const hide = sculptField([{ group: legForms(leg, 1), blend: 0 }], { color: C.orange }).field;
  const plain = (n: SkinNode | undefined, k: number): Vec3[] =>
    ROUND.map(([x, y]): Vec3 => {
      const [r, at] = [(n?.r ?? 0) * k, n?.at ?? [0, 0, 0]];
      return [at[0] + r * x, at[1] + r * y, at[2]];
    });
  return [
    // The top one tucked inside the trunk (full width, it stood out as a pale slab on shoulder and hip,
    // D480), the last inside the paw.
    plain(chain[0], 0.7),
    ...RINGS[leg].map((s) => [
      ...castRing(hide, path, s * PER, {
        stretch: PER / 4,
        max: 0.17,
        grown: HAIR[1] + (HAIR[0] - HAIR[1]) * smoothstep(1.6, 1, s),
      }).points,
    ]),
    plain(chain[chain.length - 1], 0.8),
  ];
}

const uv = (): [number, number] => {
  const rect = stripRect('plain');
  return [rect.u0 + 0.001, rect.v0 + 0.002];
};

/** The rings as one sleeve in the coat's colours, open at both ends: one lies in the trunk, the other in
 *  the paw. */
function sleeve(rows: readonly (readonly Vec3[])[], paint: (p: Vec3) => Vec3): Mesh {
  const b = new MeshBuilder();
  const at = (i: number, j: number): Vec3 =>
    rows[Math.max(0, Math.min(rows.length - 1, i))]?.[(j + SIDES) % SIDES] ?? [0, 0, 0];
  const ids = rows.map((row, i) =>
    row.map((p, j) => {
      const round = v3.sub(at(i, j + 1), at(i, j - 1));
      const n = v3.norm(v3.cross(v3.sub(at(i + 1, j), at(i - 1, j)), round));
      return b.vertex({ p, n, uv: uv(), color: paint(p) });
    }),
  );
  const id = (i: number, j: number): number => ids[i]?.[j % SIDES] ?? 0;
  for (let i = 0; i + 1 < rows.length; i++)
    for (let j = 0; j < SIDES; j++) b.quad(id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j + 1));
  return b.build();
}

/** A stripe's corners stand this far off the sleeve, and its points this deep in it, metres. */
const PROUD = 0.003;
const ROOT = 0.001;

/** The near leg's bands (stripes.ts) on the sleeve's outer and back facets, a point at either end. */
function bands(leg: 'fore' | 'hind', side: 0 | 1, rows: readonly (readonly Vec3[])[]): Mesh {
  const b = new MeshBuilder();
  /** The sleeve's edge `j` at height z, moved `off` metres outward. */
  const on = (j: number, z: number, off: number): Vec3 => {
    let i = 1;
    while (i < rows.length - 1 && (rows[i]?.[j]?.[2] ?? 0) > z) i++;
    const [a, c] = [rows[i - 1]?.[j] ?? [0, 0, 0], rows[i]?.[j] ?? [0, 0, 0]] as [Vec3, Vec3];
    const t = Math.min(1, Math.max(0, (a[2] - z) / (a[2] - c[2] || 1)));
    const [x, y] = ROUND[j] ?? [0, 1];
    return v3.add(v3.lerp(a, c, t), [x * off, y * off, 0]);
  };
  for (const { z, w, tilt } of legBands(leg, side)) {
    if (z > (leg === 'fore' ? f.elbow[2] : h.knee[2]) - 0.05) continue;
    const corner = (j: number, up: number, off: number): number => {
      const p = on(j, z + tilt * (j - 2.5) + up * w, off);
      const [x, y] = ROUND[j] ?? [0, 1];
      return b.vertex({ p, n: [x, y, 0], uv: uv(), color: heightGrade(C.stripe, p) });
    };
    // Outer front, outer, outer back, back.
    const [from, to] = [corner(1, 0.4, -ROOT), corner(4, -0.4, -ROOT)];
    const [a, c] = [corner(2, 1, PROUD), corner(2, -1, PROUD)];
    const [d, e] = [corner(3, 1, PROUD), corner(3, -1, PROUD)];
    b.tri(from, c, a);
    b.quad(c, e, d, a);
    b.tri(e, to, d);
  }
  return b.build();
}

/** Both pairs of far legs, left and right, in the coat's colours. */
export function legsLowpoly(paint: (p: Vec3, c: Vec3) => Vec3, trunk: Field): Mesh {
  const coat = (p: Vec3): Vec3 => paint(p, C.orange);
  const mirrored = (m: Mesh): Mesh => place(m, { scale: [1, -1, 1] });
  const pair = (
    leg: 'fore' | 'hind',
    chain: readonly SkinNode[],
    at: Vec3,
    size: FootSize,
  ): Mesh[] => {
    const rows = rings(leg, chain);
    const [end, above] = [chain[chain.length - 1], chain[chain.length - 2]];
    const limb = merge([
      underSkin(sleeve(rows, coat), trunk),
      ...(end && above ? [farPaw([at[0] + 0.02, at[1], 0], size, end, above, coat)] : []),
    ]);
    return [limb, bands(leg, 0, rows), mirrored(limb), mirrored(bands(leg, 1, rows))];
  };
  return merge([
    ...pair('fore', foreChain(1), f.paw, [0.088, 0.075, 0.082]),
    ...pair('hind', hindChain(1), h.paw, [0.083, 0.066, 0.078]),
  ]);
}
