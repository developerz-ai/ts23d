// Single scales of the right shoulder snapped in old fights: the tip is gone along a ragged line and the
// paler horn under it shows, inside the outline the sheet prints for that very scale. (Shields of horn
// laid over the shoulder looked like torn stickers: they had no scales of their own.)

import {
  dmath,
  type Lod,
  type Mesh,
  MeshBuilder,
  stripRect,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { mixRgb, smoothstep, v3 } from '../_lib/creature/curve.ts';
import { HALVES, HIDE, RANK, scaleAt, WIDTH } from './hide.ts';

/** Places on the right shoulder, seen from the side (posed, metres), and what is left of the scale
 *  lying there: the share of its length above the break. */
export const BROKEN: readonly { readonly x: number; readonly z: number; readonly keep: number }[] =
  [
    { x: 1.1, z: 1.98, keep: 0.52 },
    { x: 1.2, z: 1.72, keep: 0.6 },
    { x: 0.96, z: 1.8, keep: 0.66 },
  ];

export const CORE: Vec3 = [0.38, 0.26, 0.16];
const EDGE: Vec3 = [0.3, 0.17, 0.1];
const DEEP: Vec3 = [0.07, 0.025, 0.02];
/** Off the hide, metres: under what a gap check measures. */
const LIFT = 0.0016;
/** A scale's middle, down its length from its hidden root. */
const MIDDLE = 0.62;

interface Corner {
  readonly p: Vec3;
  readonly n: Vec3;
  /** Place on the sheet, in scale widths. */
  readonly q: Vec2;
}

/** The hide's faces round the shoulder that carry printed scales. */
function shoulderFaces(hide: Mesh): [Corner, Corner, Corner][] {
  const r = stripRect(HIDE);
  const out: [Corner, Corner, Corner][] = [];
  const corner = (v: number): Corner => ({
    p: [hide.positions[v * 3] ?? 0, hide.positions[v * 3 + 1] ?? 0, hide.positions[v * 3 + 2] ?? 0],
    n: [hide.normals[v * 3] ?? 0, hide.normals[v * 3 + 1] ?? 0, hide.normals[v * 3 + 2] ?? 0],
    q: [
      (((hide.uvs[v * 2] ?? 0) - r.u0) * r.metres) / (r.u1 - r.u0) / WIDTH,
      (((hide.uvs[v * 2 + 1] ?? 0) - r.v0) / (r.v1 - r.v0)) * (HALVES / 2),
    ],
  });
  for (let t = 0; t < hide.indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => corner(hide.indices[t + k] ?? 0));
    if (!a || !b || !c) continue;
    if (a.p[1] > -0.25 || dmath.hypot(a.p[0] - 1.08, a.p[2] - 1.75) > 0.62) continue;
    if ([a, b, c].some(({ q }) => q[1] < -0.01 || q[1] > HALVES / 2 + 0.01)) continue;
    out.push([a, b, c]);
  }
  return out;
}

/** Where on the sheet the middle of the scale on top at `q` lies. */
function middleOf(q: Vec2): Vec2 {
  const { t } = scaleAt(q[0], q[1]);
  // The rank it belongs to, from how far down the scale this is (a scale is 1.5 widths long).
  const rank = Math.round((q[0] - t * 1.5) / RANK);
  const half = (((rank % 2) + 2) % 2) / 2;
  return [rank * RANK + MIDDLE * 1.5, Math.round(q[1] - half) + half];
}

const blend = (f: readonly [Corner, Corner, Corner], w: Vec3): Corner => {
  const mix = (k: 'p' | 'n'): Vec3 =>
    [0, 1, 2].map((c) => f.reduce((s, v, i) => s + (v[k][c] ?? 0) * (w[i] ?? 0), 0)) as [
      number,
      number,
      number,
    ];
  return {
    p: mix('p'),
    n: v3.norm(mix('n')),
    q: [0, 1].map((c) => f.reduce((s, v, i) => s + (v.q[c] ?? 0) * (w[i] ?? 0), 0)) as [
      number,
      number,
    ],
  };
};

/** The point of the face's plane that the sheet's `q` lands on, near the face or not. */
function onPlane(f: readonly [Corner, Corner, Corner], q: Vec2): Vec3 | null {
  const [a, b, c] = f;
  const [ux, uy, vx, vy] = [b.q[0] - a.q[0], b.q[1] - a.q[1], c.q[0] - a.q[0], c.q[1] - a.q[1]];
  const det = ux * vy - vx * uy;
  if (Math.abs(det) < 1e-9) return null;
  const [dx, dy] = [q[0] - a.q[0], q[1] - a.q[1]];
  const [s, t] = [(dx * vy - vx * dy) / det, (ux * dy - dx * uy) / det];
  return v3.add(a.p, v3.add(v3.mul(v3.sub(b.p, a.p), s), v3.mul(v3.sub(c.p, a.p), t)));
}

/** The bare horn of every broken scale, laid on the posed hide. */
export function brokenScales(hide: Mesh, lod: Lod): Mesh {
  const faces = shoulderFaces(hide);
  const plain = stripRect('plain');
  const uv: Vec2 = [(plain.u0 + plain.u1) / 2, (plain.v0 + plain.v1) / 2];
  // Each place takes the scale whose middle lies nearest to it.
  const found = BROKEN.map((spot) => {
    let best: { at: Vec3; d: number } | null = null;
    for (const f of faces) {
      const mid = blend(f, [1 / 3, 1 / 3, 1 / 3]);
      const at = onPlane(f, middleOf(mid.q));
      if (!at) continue;
      const d = dmath.hypot(at[0] - spot.x, at[2] - spot.z);
      if (!best || d < best.d) best = { at, d };
    }
    return { ...spot, at: best?.at ?? null };
  });
  const b = new MeshBuilder();
  const cell = lod === 0 ? 0.013 : 0.03;
  for (const f of faces) {
    const long = Math.max(
      v3.len(v3.sub(f[1].p, f[0].p)),
      v3.len(v3.sub(f[2].p, f[1].p)),
      v3.len(v3.sub(f[0].p, f[2].p)),
    );
    const n = Math.max(1, Math.round(long / cell));
    const at = (i: number, j: number): Corner => blend(f, [1 - (i + j) / n, i / n, j / n]);
    const small = (x: Corner, y: Corner, z: Corner): void => {
      const mid = blend([x, y, z], [1 / 3, 1 / 3, 1 / 3]);
      const s = scaleAt(mid.q[0], mid.q[1]);
      if (s.edge < 0.035) return;
      const centre = onPlane(f, middleOf(mid.q));
      const scale = centre && found.find((k) => k.at && v3.len(v3.sub(k.at, centre)) < 0.07);
      if (!scale) return;
      const line =
        scale.keep +
        0.055 * dmath.sin(mid.q[1] * 19 + scale.x * 40) +
        0.035 * dmath.sin(mid.q[1] * 47);
      if (s.t < line) return;
      const ids = [x, y, z].map((k) => {
        const e = scaleAt(k.q[0], k.q[1]);
        // Dark in the step under the break, pale on the core, brown where it runs under the seam.
        const step = smoothstep(line + 0.09, line + 0.02, e.t);
        const rim = smoothstep(0.09, 0.03, e.edge);
        const c = mixRgb(mixRgb(CORE, EDGE, 0.75 * rim), DEEP, 0.85 * step);
        return b.vertex({ p: v3.add(k.p, v3.mul(k.n, LIFT)), n: k.n, uv, color: c });
      });
      b.tri(ids[0] ?? 0, ids[1] ?? 0, ids[2] ?? 0);
    };
    for (let i = 0; i < n; i++)
      for (let j = 0; i + j < n; j++) {
        small(at(i, j), at(i + 1, j), at(i, j + 1));
        if (i + j + 1 < n) small(at(i + 1, j), at(i + 1, j + 1), at(i, j + 1));
      }
  }
  return b.build();
}
