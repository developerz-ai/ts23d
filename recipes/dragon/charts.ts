// Lays the hide on the sculpt: UVs that run with the animal, tailward down the neck and trunk, down
// the legs and out along the tail, a whole number of scales round every section. A scale is then as
// wide as its limb allows: small on the neck, big on the chest and thigh, as on a real lizard.
//
// The sculpt's own UVs are flat projections that turn wherever the surface does, which a grain hides
// and rows of scales do not.

import {
  dmath,
  type Mesh,
  mappedOnto,
  stripRect,
  type UvRect,
  type Vec3,
} from '@developerz.ai/ts23d';
import { spline, v3 } from '../_lib/creature/curve.ts';
import { HALVES, HIDE, RANK, SCUTES, WIDTH } from './hide.ts';
import { tailPath, tailRadius, trunkLine } from './lines.ts';
import { SK } from './skeleton.ts';

/** A limb to lay scales round: its centre line in flow order, its girth, how many scales go round.
 *  A leg's line starts thin inside the trunk: its rows end where the trunk's take over, not in a
 *  star on the shoulder. */
interface Limb {
  readonly path: readonly Vec3[];
  readonly radius: readonly number[];
  readonly scales: number;
  /** The direction the count starts from, never along the limb. */
  readonly from: Vec3;
  /** Left limb, laid on both sides by |y|. */
  readonly paired: boolean;
}

interface Chart extends Limb {
  readonly tangent: readonly Vec3[];
  /** Scale widths from the start to each node. */
  readonly run: readonly number[];
}

function chart(l: Limb): Chart {
  const node = (i: number): Vec3 => l.path[Math.max(0, Math.min(l.path.length - 1, i))] as Vec3;
  const run = [0];
  for (let i = 1; i < l.path.length; i++) {
    const r = ((l.radius[i - 1] ?? 0.1) + (l.radius[i] ?? 0.1)) / 2;
    const width = (2 * Math.PI * r) / l.scales;
    run.push((run[i - 1] ?? 0) + v3.len(v3.sub(node(i), node(i - 1))) / width);
  }
  return {
    ...l,
    run,
    tangent: l.path.map((_, i) => v3.norm(v3.sub(node(i + 1), node(i - 1)))),
  };
}

/** `radii` at evenly spaced fractions of a path of `n` nodes. */
const girth = (radii: readonly number[], n: number): number[] =>
  Array.from({ length: n }, (_, i) => {
    const x = (i / (n - 1)) * (radii.length - 1);
    const k = Math.min(radii.length - 2, Math.floor(x));
    return (radii[k] ?? 0) + ((radii[k + 1] ?? 0) - (radii[k] ?? 0)) * (x - k);
  });

const limb = (points: readonly Vec3[], radii: readonly number[], scales: number): Chart => {
  const path = spline(points, 6);
  const radius = girth(radii, path.length);
  return chart({ path, radius, scales, from: [0, 1, 0], paired: true });
};

/** Scales round each limb per LOD: the far meshes' long triangles need bigger ones to hold a whole. */
const ROUND = {
  trunk: [18, 14, 8],
  fore: [9, 7, 4],
  hind: [10, 8, 4],
  tail: [14, 10, 6],
  head: [26, 18, 9],
  jaw: [22, 14, 7],
  wing: [8, 6, 4],
  thumb: [5, 4, 3],
} as const;

const [F, H] = [SK.fore, SK.hind];

/** The body's charts: neck and trunk in one, then the two legs. */
export function bodyCharts(lod: 0 | 1 | 2): Chart[] {
  return [
    chart({
      ...trunkLine(),
      scales: ROUND.trunk[lod],
      from: [0, 0, 1],
      paired: false,
    }),
    limb(
      [[0.98, 0.5, 2.05], F.shoulder, F.elbow, F.wrist, F.palm, [1.65, 0.86, 0.08]],
      [0.02, 0.3, 0.22, 0.17, 0.18, 0.15],
      ROUND.fore[lod],
    ),
    limb(
      [[-1.3, 0.42, 2.0], H.hip, H.knee, H.hock, H.ball, [-0.6, 0.8, 0.08]],
      [0.02, 0.36, 0.22, 0.14, 0.15, 0.13],
      ROUND.hind[lod],
    ),
  ];
}

/** The tail's chart, world space. */
export function tailCharts(lod: 0 | 1 | 2): Chart[] {
  const path = tailPath();
  const radius = path.map((_, i) => tailRadius(i / (path.length - 1)));
  return [chart({ path, radius, scales: ROUND.tail[lod], from: [0, 0, 1], paired: false })];
}

/** The skull's chart, world space, and the jaw's in its hinge's frame. */
export function headCharts(lod: 0 | 1 | 2): Chart[] {
  const { joint, cranium, eye, nose } = SK.head;
  const path = spline(
    [joint, cranium, [eye[0], 0, eye[2] - 0.12], nose, [nose[0] + 0.2, 0, nose[2]]],
    5,
  );
  const radius = girth([0.3, 0.32, 0.26, 0.15, 0.12], path.length);
  return [chart({ path, radius, scales: ROUND.head[lod], from: [0, 0, 1], paired: false })];
}
export function jawCharts(lod: 0 | 1 | 2): Chart[] {
  const path: Vec3[] = [
    [-0.25, 0, -0.02],
    [0.4, 0, -0.02],
    [1, 0, -0.02],
    [1.4, 0, -0.02],
  ];
  const radius = [0.27, 0.22, 0.13, 0.1];
  return [chart({ path, radius, scales: ROUND.jaw[lod], from: [0, 0, 1], paired: false })];
}

/** A wing's arm: `path` from the shoulder to the wrist, world space, and its `thumb` from there. */
export const wingCharts = (
  lod: 0 | 1 | 2,
  path: readonly Vec3[],
  girthAt: (t: number) => number,
  thumb: readonly [Vec3, Vec3],
): Chart[] => [
  chart({
    path,
    radius: path.map((_, i) => girthAt(i / (path.length - 1))),
    scales: ROUND.wing[lod],
    from: [1, 0, 0],
    paired: false,
  }),
  // The thumb points off the arm's end: on the arm's own rows it was one long streak.
  chart({
    path: [0, 0.5, 1].map((t) => v3.lerp(thumb[0], thumb[1], t)),
    radius: [0.05, 0.045, 0.04],
    scales: ROUND.thumb[lod],
    from: [0, 0, 1],
    paired: false,
  }),
];

interface Laid {
  /** Scale widths along, half widths round, metres outside the limb's girth. */
  readonly u: number;
  readonly h: number;
  readonly out: number;
}

/** Where a point lies on a chart. Past either end of the line the count runs on as it ended: held at the
 *  last node, a foot's sole and a wrist's knuckle drew one rank of scales out to streaks. */
function lay(c: Chart, p0: Vec3): Laid {
  const p: Vec3 = c.paired ? [p0[0], Math.abs(p0[1]), p0[2]] : p0;
  let [best, k, f, past] = [Number.POSITIVE_INFINITY, 0, 0, 0];
  for (let i = 0; i + 1 < c.path.length; i++) {
    const a = c.path[i] as Vec3;
    const ab = v3.sub(c.path[i + 1] as Vec3, a);
    const raw = v3.dot(v3.sub(p, a), ab) / (v3.dot(ab, ab) || 1);
    const t = Math.max(0, Math.min(1, raw));
    const d = v3.len(v3.sub(p, v3.add(a, v3.mul(ab, t))));
    const end = (i === 0 && raw < 0) || (i + 2 === c.path.length && raw > 1);
    if (d < best) [best, k, f, past] = [d, i, t, end ? raw - t : 0];
  }
  const mix = (q: readonly number[]): number => (q[k] ?? 0) + ((q[k + 1] ?? 0) - (q[k] ?? 0)) * f;
  const [ta, tb] = [c.tangent[k] as Vec3, c.tangent[k + 1] as Vec3];
  const along = v3.norm(v3.add(v3.mul(ta, 1 - f), v3.mul(tb, f)));
  const x = v3.norm(v3.sub(c.from, v3.mul(along, v3.dot(c.from, along))));
  const y = v3.cross(along, x);
  const a = c.path[k] as Vec3;
  const rel = v3.sub(p, v3.add(a, v3.mul(v3.sub(c.path[k + 1] as Vec3, a), f)));
  const turn = dmath.atan2(v3.dot(rel, y), v3.dot(rel, x)) / (2 * Math.PI);
  const beyond = past * ((c.run[k + 1] ?? 0) - (c.run[k] ?? 0));
  return { u: mix(c.run) + beyond, h: turn * 2 * c.scales, out: best - mix(c.radius) };
}

/** U for metres along the strip, V for a share of its height (kept off the next strip's pixels). */
const uOf = (r: UvRect, metres: number): number => r.u0 + (metres / r.metres) * (r.u1 - r.u0);
const vOf = (r: UvRect, share: number): number => r.v0 + (0.01 + 0.98 * share) * (r.v1 - r.v0);

export interface Skin {
  /** The belly's plates: how much of one a point is on, and its place along them in plates. */
  readonly plates?: (p: Vec3) => { readonly w: number; readonly u: number };
  /** What has no scales (gums, tongue, claws, the tail's spade): it keeps the sculpt's own UVs. */
  readonly bare?: (p: Vec3, n: Vec3) => boolean;
}

/**
 * The mesh with the hide laid on it. Each triangle goes to the chart whose limb it lies on and to one
 * place on the strip; corners two triangles put in different places are split, none is moved.
 */
export function hided(mesh: Mesh, charts: readonly Chart[], skin: Skin = {}): Mesh {
  const [hide, scutes] = [stripRect(HIDE), stripRect(SCUTES)];
  const P = mesh.positions;
  const vec = (a: Float32Array, i: number): Vec3 => [
    a[i * 3] ?? 0,
    a[i * 3 + 1] ?? 0,
    a[i * 3 + 2] ?? 0,
  ];
  const at = (i: number): Vec3 => vec(P, i);
  const n = P.length / 3;
  const laid = charts.map((c) => Array.from({ length: n }, (_, i) => lay(c, at(i))));
  const { plates, bare } = skin;
  const belly = Array.from({ length: n }, (_, i) => plates?.(at(i)) ?? { w: 0, u: 0 });
  const corner = new Map<string, number>();
  const from: number[] = [];
  const uvs: number[] = [];
  const put = (i: number, key: string, u: number, v: number): number => {
    const id = `${i}:${key}`;
    const had = corner.get(id);
    if (had !== undefined) return had;
    corner.set(id, from.length);
    uvs.push(u, v);
    return from.push(i) - 1;
  };
  const indices = new Uint32Array(mesh.indices.length);
  for (let t = 0; t < indices.length; t += 3) {
    const tri = [0, 1, 2].map((k) => mesh.indices[t + k] ?? 0);
    const mean = (f: (i: number) => number): number => tri.reduce((s, i) => s + f(i), 0) / 3;
    if (bare && tri.filter((i) => bare(at(i), vec(mesh.normals, i))).length > 1) {
      tri.forEach((i, k) => {
        indices[t + k] = put(i, 'bare', mesh.uvs[i * 2] ?? 0, mesh.uvs[i * 2 + 1] ?? 0);
      });
      continue;
    }
    if (mean((i) => belly[i]?.w ?? 0) > 0.5) {
      const us = tri.map((i) => belly[i]?.u ?? 0);
      // Throat and trunk count their plates apart: a triangle on the border keeps to one count.
      const jump = Math.max(...us) - Math.min(...us) > 4;
      tri.forEach((i, k) => {
        const u = (jump ? us[0] : us[k]) ?? 0;
        // Across the belly from its middle, where the count round the limb starts over. The plates are
        // the same all the way, but on one line of the sheet they had no direction to be lit in.
        const { h } = laid[0]?.[i] ?? { h: 0 };
        const turn = h / (2 * (charts[0]?.scales ?? 1));
        const v = vOf(scutes, turn > 0 ? turn : 1 + turn);
        indices[t + k] = put(i, jump ? `p${t}` : 'p', uOf(scutes, u * 0.16), v);
      });
      continue;
    }
    const outs = laid.map((l) => mean((i) => l[i]?.out ?? 0));
    const c = outs.indexOf(Math.min(...outs));
    const round = 2 * (charts[c]?.scales ?? 1);
    const h0 = laid[c]?.[tri[0] ?? 0]?.h ?? 0;
    // Round the back of the limb the count jumps by a whole turn: take it out.
    const hs = tri.map((i) => {
      const h = laid[c]?.[i]?.h ?? 0;
      return h + round * Math.round((h0 - h) / round);
    });
    const [lo, hi] = [Math.min(...hs), Math.max(...hs)];
    // Whole steps down into the strip; the same ones as its neighbours' where that fits.
    const even = 2 * Math.floor(lo / 2);
    const step = hi - even <= HALVES ? even : Math.floor(lo);
    const high = Math.max(HALVES, hi - step);
    tri.forEach((i, k) => {
      const u = (laid[c]?.[i]?.u ?? 0) + (((step % 2) + 2) % 2) * RANK;
      const h = hs[k] ?? 0;
      const key = `${c}:${step}:${Math.round(h - (laid[c]?.[i]?.h ?? 0))}:${high > HALVES ? t : ''}`;
      indices[t + k] = put(i, key, uOf(hide, u * WIDTH), vOf(hide, (h - step) / high));
    });
  }
  const pick = (a: Float32Array): Float32Array => {
    const out = new Float32Array(from.length * 3);
    from.forEach((i, k) => {
      out.set(a.subarray(i * 3, i * 3 + 3), k * 3);
    });
    return out;
  };
  const laidOn: Mesh = {
    ...mesh,
    positions: pick(P),
    normals: pick(mesh.normals),
    colors: pick(mesh.colors),
    uvs: new Float32Array(uvs),
    indices,
  };
  return mappedOnto(laidOn, HIDE, SCUTES);
}
