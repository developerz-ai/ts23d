// The upper lashes: a dark line lying on the lid's margin from corner to corner, and lashes standing
// out of it. Paint could not do it: the lid's vertices stand millimetres apart, and hairs rooted on
// a field of the head sink into the lid. So the margin is found on the built skin itself: at each
// step across the eye, the lowest point over the pupil where skin lies in front of the ball.

import { dmath, type Mesh, MeshBuilder, type Vec3 } from '@developerz.ai/ts23d';
import { onFineStrip } from './skin-strip.ts';

export interface LashEye {
  readonly centre: Vec3;
  readonly r: number;
}

export interface LashLook {
  readonly color: Vec3;
  /** Longest lash (toward the outer corner), metres on a 12.8 mm ball. */
  readonly long?: number;
  /** Lashes per eye; 0 leaves the line alone. */
  readonly count: number;
  /** Steps of the line across the eye. */
  readonly steps: number;
}

const DEG = Math.PI / 180;

/** The way out of the ball `turn` degrees from straight ahead toward the outer corner and `up`
 *  degrees over it. */
const heading = (side: number, turn: number, up: number): Vec3 => {
  const flat = dmath.cos(up * DEG);
  return [flat * dmath.cos(turn * DEG), side * flat * dmath.sin(turn * DEG), dmath.sin(up * DEG)];
};

/** How far out of the ball's middle the lid's skin is along a direction, or undefined where the eye
 *  is open. (Out of the ball, not straight at the face: a slanted eye's lid wraps round its side.) */
function lidOver(skin: Mesh, e: LashEye): (d: Vec3) => number | undefined {
  const P = skin.positions;
  const at = (v: number): Vec3 => [
    (P[v * 3] ?? 0) - e.centre[0],
    (P[v * 3 + 1] ?? 0) - e.centre[1],
    (P[v * 3 + 2] ?? 0) - e.centre[2],
  ];
  const tris: { a: Vec3; u: Vec3; w: Vec3 }[] = [];
  for (let t = 0; t < skin.indices.length; t += 3) {
    const [a, b, c] = [
      at(skin.indices[t] ?? 0),
      at(skin.indices[t + 1] ?? 0),
      at(skin.indices[t + 2] ?? 0),
    ];
    if (Math.min(dmath.hypot(...a), dmath.hypot(...b), dmath.hypot(...c)) < e.r * 1.8)
      tris.push({ a, u: add(b, a, -1), w: add(c, a, -1) });
  }
  return (d) => {
    let best: number | undefined;
    for (const { a, u, w } of tris) {
      const h = cross(d, w);
      const det = dot(u, h);
      if (Math.abs(det) < 1e-14) continue;
      const p = -dot(a, h) / det;
      if (p < 0 || p > 1) continue;
      const q = cross([-a[0], -a[1], -a[2]], u);
      const s = dot(d, q) / det;
      if (s < 0 || p + s > 1) continue;
      const far = dot(w, q) / det;
      if (far > e.r * 0.995 && far < e.r * 2 && (best === undefined || far > best)) best = far;
    }
    return best;
  };
}

/** The upper lid's margin, inner corner → outer: the way out of the ball to each point of it. */
function marginOf(over: (d: Vec3) => number | undefined, side: number, steps: number): Margin[] {
  /** Up from under the eye until skin follows open eye; where it is nowhere open, no lid. */
  const at = (turn: number): Margin | undefined => {
    let open = false;
    for (let up = -30; up < 60; up += 0.75) {
      const far = over(heading(side, turn, up));
      if (far !== undefined && open) return { turn, up, far };
      open = far === undefined;
    }
    return undefined;
  };
  // Outward both ways from the middle, to the corners: there the next find is no lid but the cheek
  // or the nose, and the line would jump to it.
  const step = 155 / steps;
  const first = at(5);
  if (!first) return [];
  const run = (way: 1 | -1): Margin[] => {
    const found: Margin[] = [];
    let from = first;
    for (let turn = 5 + way * step; turn > -80 && turn < 85; turn += way * step) {
      const next = at(turn);
      if (!next || Math.abs(next.up - from.up) > 1.3 * step) break;
      found.push(next);
      from = next;
    }
    return found;
  };
  return [...run(-1).reverse(), first, ...run(1)];
}
interface Margin {
  readonly turn: number;
  readonly up: number;
  readonly far: number;
}

/** The upper lid's margin on `skin`, inner corner → outer. */
export function lidMargin(skin: Mesh, e: LashEye, steps: number): Vec3[] {
  const side = Math.sign(e.centre[1]) || 1;
  return marginOf(lidOver(skin, e), side, steps).map((m) =>
    add(e.centre, heading(side, m.turn, m.up), m.far),
  );
}

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const unit = (v: Vec3): Vec3 => {
  const l = dmath.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** How far the line stands off the lid, metres: the lid is round between the ribbon's edges, and
 *  closer the ribbon sinks into it. */
const LIFT = 0.0007;

/** The lashes of both eyes on `skin`; an eye with no open lid gets none. */
export function lashes(skin: Mesh, eyes: readonly LashEye[], o: LashLook): Mesh | undefined {
  const mb = new MeshBuilder();
  let any = false;
  for (const e of eyes) {
    const side = Math.sign(e.centre[1]) || 1;
    const over = lidOver(skin, e);
    const margin = marginOf(over, side, o.steps);
    if (margin.length < 3) continue;
    any = true;
    const k = e.r / 0.0128;
    const last = margin.length - 1;
    const vertex = (p: Vec3, n: Vec3, color: Vec3): number =>
      mb.vertex({ p, n, uv: [0, 0], color });
    const line = margin.map((m) => add(e.centre, heading(side, m.turn, m.up), m.far + LIFT * k));
    // The line: a ribbon on the lid's own skin, a millimetre and a half high, thin at the corners.
    const ring = margin.map((m, i) => {
      const high = (0.0005 + 0.0012 * dmath.sin(Math.PI * (0.12 + (0.8 * i) / last))) * k;
      const [n, d] = [m.up - 1.5, m.up + high / m.far / DEG].map((up) => heading(side, m.turn, up));
      if (!n || !d) return [0, 0] as const;
      const top = add(e.centre, d, (over(d) ?? m.far) + LIFT * k);
      return [vertex(line[i] ?? top, n, o.color), vertex(top, d, o.color)] as const;
    });
    ring.slice(1).forEach((b, i) => {
      const a = ring[i] ?? b;
      if (side > 0) mb.quad(a[0], b[0], b[1], a[1]);
      else mb.quad(a[1], b[1], b[0], a[0]);
    });
    // The lashes: out of the line and up, fanned away from the nose, longest past the middle.
    for (let i = 0; i < o.count; i++) {
      const t = (i + 0.5) / o.count;
      const f = t * last;
      const j = Math.min(last - 1, Math.floor(f));
      const [a, b] = [line[j], line[j + 1]];
      if (!a || !b) continue;
      const root = add(a, add(b, a, -1), f - j);
      const long = (o.long ?? 0.009) * k * (0.45 + 0.55 * dmath.sin(Math.PI * (0.15 + 0.65 * t)));
      const fan = side * (-0.35 + 1.25 * t);
      const out = unit([1, fan, 0.05]);
      const mid = add(root, out, long * 0.55);
      const tip = add(mid, unit([0.75, fan, 0.8]), long * 0.5);
      const w = 0.0005 * k;
      const across: Vec3 = [-fan * w, w, 0];
      for (const n of [unit([0.3, 0, 1]), unit([0.3, 0, -1])]) {
        const [r0, r1] = [
          vertex(add(root, across, -1), n, o.color),
          vertex(add(root, across), n, o.color),
        ];
        const [m0, m1] = [
          vertex(add(mid, across, -0.7), n, o.color),
          vertex(add(mid, across, 0.7), n, o.color),
        ];
        const end = vertex(tip, n, o.color);
        if (n[2] > 0) {
          mb.quad(r0, m0, m1, r1);
          mb.tri(m0, end, m1);
        } else {
          mb.quad(r1, m1, m0, r0);
          mb.tri(m1, end, m0);
        }
      }
    }
  }
  return any ? onFineStrip(mb.build(), 'plain', 1) : undefined;
}
