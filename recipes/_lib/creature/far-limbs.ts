// The far mesh's legs with their joints in the outline. The creature kind lays eight rings down a far
// leg wherever its own bare forms or its colour turn; it knows neither the landmarks a recipe carves
// (limb-marks.ts) nor the hair on them, so wrist and hock came out as one even pipe, and a sole's rings
// bunched up inside the foot and under the ground. Here the same rings move to the places the eye reads
// a leg by (the elbow, the drawn-in shaft, wrist or hock, the pastern), each cast on the near leg's own
// field and grown by its hair. Same vertices, same triangles.

import {
  type Bones,
  type Lod,
  type Mesh,
  type SculptEdit,
  sculptField,
  type Vec3,
} from '@developerz.ai/ts23d';
import { smoothstep, spline, v3 } from './curve.ts';
import { castRing, type LimbRing, ROUND } from './limb-rings.ts';
import { skin } from './skin.ts';

type Leg = Bones['legs'][number];

export interface FarLimbs {
  /** The near leg's landmarks, both legs (`limbMarks`), asked for at LOD1. */
  readonly marks: (b: Bones, lod: Lod) => readonly SculptEdit[];
  /** What the coat adds round the leg, metres: at the elbow or stifle, and from the wrist or hock down. */
  readonly hair: readonly [number, number];
  /** Share of its size the paw keeps on the ground (default 1): the kind's far sole is as wide as the
   *  toes over it, and under a leg with a wrist it read as a clog. */
  readonly sole?: number;
}

/** Sides of the kind's far leg. */

const SIDES = 8;
/** Vertices of its two end caps, which follow its side in the mesh. */
const CAPS = 2 * (SIDES + 1);

/** One far leg in the mesh: its first vertex and how many rings follow. */
export interface Sleeve {
  readonly first: number;
  readonly rings: number;
}

/** Every far leg of a creature-kind body: a side of whole rings (quads between them), then two fans. */
export function sleevesOf(m: Mesh): Sleeve[] {
  const n = m.positions.length / 3;
  const parent = Uint32Array.from({ length: n }, (_, i) => i);
  const root = (i: number): number => {
    let r = i;
    while (parent[r] !== r) r = parent[r] ?? r;
    parent[i] = r;
    return r;
  };
  for (let t = 0; t < m.indices.length; t += 3)
    for (const k of [1, 2]) parent[root(m.indices[t] ?? 0)] = root(m.indices[t + k] ?? 0);
  const shells: { root: number; first: number; count: number; tris: number }[] = [];
  const of = new Map<number, (typeof shells)[number]>();
  for (let i = 0; i < n; i++) {
    const r = root(i);
    const s = of.get(r);
    if (s) s.count++;
    else {
      const made = { root: r, first: i, count: 1, tris: 0 };
      of.set(r, made);
      shells.push(made);
    }
  }
  for (let t = 0; t < m.indices.length; t += 3) {
    const s = of.get(root(m.indices[t] ?? 0));
    if (s) s.tris++;
  }
  const fan = (s: (typeof shells)[number] | undefined): boolean =>
    s?.count === SIDES + 1 && s.tris === SIDES;
  return shells.flatMap((s, i) => {
    const rings = s.count / SIDES;
    const side = Number.isInteger(rings) && rings > 2 && s.tris === 2 * SIDES * (rings - 1);
    return side && fan(shells[i + 1]) && fan(shells[i + 2]) ? [{ first: s.first, rings }] : [];
  });
}

/** Where a ring sits: a span of the leg (1 = elbow or stifle → wrist or hock, 2 = from there to the
 *  foot) and how far down it. */
type Station = readonly [span: 1 | 2, t: number];

const FORE: readonly Station[] = [
  [1, 0.12],
  [1, 0.42],
  [1, 0.74],
  [1, 0.97],
  [2, 0.22],
  [2, 0.62],
];
/** The shank's thinnest place is just over the hock, whose point stands out behind it. */
const HIND: readonly Station[] = [
  [1, 0.1],
  [1, 0.42],
  [1, 0.74],
  [1, 0.98],
  [2, 0.24],
  [2, 0.62],
];
/** A sole's wrist and heel lie in the foot: every ring goes to the shaft above them. */
const SOLE: readonly Station[] = [
  [1, 0.06],
  [1, 0.22],
  [1, 0.4],
  [1, 0.58],
  [1, 0.76],
  [1, 0.92],
];

/** Samples a span of the leg's axis. */
const PER = 12;
/** The least of a span between the kind's first ring and the next. */
const CLEAR = 0.04;

/** The near leg alone, bones, muscles and landmarks, as a field. (`marks` are both legs': the other's
 *  lie out of reach.) */
function legField(l: Leg, marks: readonly SculptEdit[]): (p: Vec3) => number {
  const r = l.radii[0] ?? 0.05;
  const per = 5;
  const path = spline(l.joints, per);
  const nodes = path.map((at, i) => {
    const t = (i / (path.length - 1)) * (l.radii.length - 1);
    const k = Math.min(l.radii.length - 2, Math.floor(t));
    const [a, b] = [l.radii[k] ?? r, l.radii[k + 1] ?? r];
    return { at, r: a + (b - a) * (t - k) };
  });
  const flesh = l.muscles.map(
    (m): SculptEdit => ({
      shape: 'ellipsoid',
      at: m.at,
      size: m.r,
      blend: r * (m.fine ? 0.35 : 0.7),
      ...(m.rotate ? { rotate: m.rotate } : {}),
    }),
  );
  return sculptField([{ group: [skin(nodes, { blend: r * 0.5 }), ...flesh, ...marks], blend: 0 }], {
    color: [0, 0, 0],
  }).field;
}

/** The left leg's rings between the kind's first, about `top`, and its last. */
function ringsFor(l: Leg, o: FarLimbs, b: Bones, top: Vec3): LimbRing[] {
  const field = legField(l, o.marks(b, 1));
  const path = spline(l.joints, PER);
  // The kind's first ring is the last one under the trunk's skin: below the elbow, the rest move down.
  const gap = path.map((p) => v3.len(v3.sub(p, top)));
  const start = Math.max(0, gap.indexOf(Math.min(...gap)) / PER - 1 + CLEAR);
  const from = (t: number): number => (start < 1 ? start + t * (1 - start) : t);
  const [high, low] = o.hair;
  const stations = b.stance === 'plantigrade' ? SOLE : l.name === 'fore' ? FORE : HIND;
  return stations.map(([span, t]) =>
    castRing(field, path, (span === 1 ? 1 + from(t) : span + t) * PER, {
      stretch: PER / 4,
      max: (l.radii[span] ?? b.limbR) * 2.4,
      grown: span === 1 ? low + (high - low) * smoothstep(0.75, 0.05, t) : low,
    }),
  );
}

const at3 = (a: Float32Array, i: number): Vec3 => [
  a[i * 3] ?? 0,
  a[i * 3 + 1] ?? 0,
  a[i * 3 + 2] ?? 0,
];
const mean = (ps: readonly Vec3[]): Vec3 =>
  v3.mul(
    ps.reduce((s, p) => v3.add(s, p), [0, 0, 0] as Vec3),
    1 / ps.length,
  );

/** The far body with its legs' rings re-laid. Bind the result again (`rig.body`): they have moved along
 *  the bones. Their colours run on between the kind's own. */
export function farLimbs(body: Mesh, b: Bones, o: FarLimbs): Mesh {
  const sleeves = sleevesOf(body);
  if (sleeves.length !== 2 * b.legs.length)
    throw new Error(`far legs: ${sleeves.length} found for ${2 * b.legs.length} on the body`);
  const [positions, normals, colors] = [body.positions, body.normals, body.colors].map(
    (a) => new Float32Array(a),
  ) as [Float32Array, Float32Array, Float32Array];
  for (const { first, rings } of sleeves) {
    const old = Array.from({ length: rings }, (_, r) =>
      Array.from({ length: SIDES }, (_, j) => at3(positions, first + r * SIDES + j)),
    );
    const end = old[rings - 1] ?? [];
    const foot = mean(end);
    const leg = b.legs.reduce((p, q) =>
      Math.abs(q.foot[0] - foot[0]) < Math.abs(p.foot[0] - foot[0]) ? q : p,
    );
    const side = foot[1] < 0 ? -1 : 1;
    const [x, y, z] = mean(old[0] ?? []);
    const laid = ringsFor(leg, o, b, [x, y * side, z]);
    if (laid.length !== rings - 2)
      throw new Error(`far ${leg.name} leg: ${rings} rings, ${laid.length + 2} places for them`);
    // Which way round the kind counted, read off its last ring.
    const eighth = (p: Vec3 | undefined): number => {
      const d = v3.sub(p ?? foot, foot);
      let [best, most] = [0, -Infinity];
      ROUND.forEach(([u, v], k) => {
        const on = u * d[0] + v * d[1] * side;
        if (on > most) [best, most] = [k, on];
      });
      return best;
    };
    const from = eighth(end[0]);
    const step = (eighth(end[1]) - from + SIDES) % SIDES === 1 ? 1 : SIDES - 1;
    const rows = [
      old[0] ?? [],
      ...laid.map((r) =>
        Array.from({ length: SIDES }, (_, j): Vec3 => {
          const p = r.points[(from + step * j) % SIDES] ?? r.at;
          // (Square to a heel that lies this low, a ring's front corner went through the sole.)
          return [p[0], p[1] * side, Math.max(p[2], foot[2])];
        }),
      ),
      end,
    ];
    const heights = old.map((r) => mean(r)[2]);
    const tints = heights.map((_, r) => at3(body.colors, first + r * SIDES));
    const tint = (z: number): Vec3 => {
      const k = Math.max(
        1,
        heights.findIndex((h) => h <= z),
      );
      const [h0, h1] = [heights[k - 1] ?? 0, heights[k] ?? 0];
      const t = h0 > h1 ? Math.min(1, Math.max(0, (h0 - z) / (h0 - h1))) : 0;
      return v3.lerp(tints[k - 1] ?? [0, 0, 0], tints[k] ?? [0, 0, 0], t);
    };
    rows.forEach((row, r) => {
      const [over, under] = [
        rows[Math.max(0, r - 1)] ?? row,
        rows[Math.min(rings - 1, r + 1)] ?? row,
      ];
      const colour = r > 0 && r < rings - 1 ? tint(mean(row)[2]) : (tints[r] ?? [0, 0, 0]);
      const centre = mean(row);
      row.forEach((p, j) => {
        const i = first + r * SIDES + j;
        const [a, z] = [row[(j + 1) % SIDES] ?? p, row[(j + SIDES - 1) % SIDES] ?? p];
        const n = v3.norm(v3.cross(v3.sub(a, z), v3.sub(under[j] ?? p, over[j] ?? p)));
        // (Outward whichever way the ring runs: the right side is a mirror of the left.)
        const outward = v3.dot(n, v3.sub(p, centre)) < 0 ? v3.mul(n, -1) : n;
        positions.set(p, i * 3);
        normals.set(outward, i * 3);
        colors.set(colour, i * 3);
      });
    });
  }
  // (Behind the trunk come the legs and their paws alone.)
  for (let i = sleeves[0]?.first ?? 0; i < positions.length / 3; i++) {
    if (sleeves.some((s) => i >= s.first && i < s.first + s.rings * SIDES + CAPS)) continue;
    const [x, y, z] = at3(positions, i);
    const leg = b.legs.reduce((p, q) =>
      Math.abs(q.foot[0] - x) < Math.abs(p.foot[0] - x) ? q : p,
    );
    const k = 1 - (1 - (o.sole ?? 1)) * smoothstep(leg.footSize[2] * 0.7, 0, z);
    const mid = leg.foot[1] * Math.sign(y);
    positions.set([leg.foot[0] + (x - leg.foot[0]) * k, mid + (y - mid) * k], i * 3);
  }
  return { ...body, positions, normals, colors };
}
