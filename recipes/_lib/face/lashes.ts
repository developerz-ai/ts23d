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
  /** Longest lash (over the outer half), metres on a 12.8 mm ball (default 3.6 mm). */
  readonly long?: number;
  /** Lashes per eye; 0 leaves the line alone. */
  readonly count: number;
  /** Steps of the line across the eye. */
  readonly steps: number;
  /** A rim along the lower lid as well, in this colour: the skin's own edge there is a saw of the
   *  cells it was meshed in, white teeth of the ball between them. */
  readonly lower?: { readonly color: Vec3; readonly steps: number };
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
  /** Per triangle near the ball: a corner and the two edges from it (flat: a head's lashes ask
   *  this some ten thousand times). */
  const tris: number[] = [];
  for (let t = 0; t < skin.indices.length; t += 3) {
    const [a, b, c] = [
      at(skin.indices[t] ?? 0),
      at(skin.indices[t + 1] ?? 0),
      at(skin.indices[t + 2] ?? 0),
    ];
    if (Math.min(dmath.hypot(...a), dmath.hypot(...b), dmath.hypot(...c)) < e.r * 1.8)
      tris.push(...a, ...add(b, a, -1), ...add(c, a, -1));
  }
  const T = Float64Array.from(tris);
  return (d) => {
    let best: number | undefined;
    const [dx, dy, dz] = d;
    for (let t = 0; t < T.length; t += 9) {
      const ux = T[t + 3] ?? 0;
      const uy = T[t + 4] ?? 0;
      const uz = T[t + 5] ?? 0;
      const wx = T[t + 6] ?? 0;
      const wy = T[t + 7] ?? 0;
      const wz = T[t + 8] ?? 0;
      const hx = dy * wz - dz * wy;
      const hy = dz * wx - dx * wz;
      const hz = dx * wy - dy * wx;
      const det = ux * hx + uy * hy + uz * hz;
      if (Math.abs(det) < 1e-14) continue;
      const ax = T[t] ?? 0;
      const ay = T[t + 1] ?? 0;
      const az = T[t + 2] ?? 0;
      const p = -(ax * hx + ay * hy + az * hz) / det;
      if (p < 0 || p > 1) continue;
      const qx = -ay * uz + az * uy;
      const qy = -az * ux + ax * uz;
      const qz = -ax * uy + ay * ux;
      const s = (dx * qx + dy * qy + dz * qz) / det;
      if (s < 0 || p + s > 1) continue;
      const far = (wx * qx + wy * qy + wz * qz) / det;
      if (far > e.r * 0.995 && far < e.r * 2 && (best === undefined || far > best)) best = far;
    }
    return best;
  };
}

/** A lid's margin, inner corner → outer: the way out of the ball to each point of it. `lid`: 1 the
 *  upper, −1 the lower. */
function marginOf(
  over: (d: Vec3) => number | undefined,
  side: number,
  steps: number,
  lid: 1 | -1 = 1,
): Margin[] {
  /** Across the eye until skin follows open eye; where it is nowhere open, no lid. */
  const at = (turn: number): Margin | undefined => {
    let open = false;
    for (let to = -30; to < 60; to += 0.75) {
      const up = to * lid;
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

const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mul = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (v: Vec3): Vec3 => {
  const l = dmath.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** How far the line stands off the lid, metres: the lid is round between the ribbon's edges, and
 *  closer the ribbon sinks into it. */
const LIFT = 0.0007;
/** The longest lash, metres on a 12.8 mm ball. */
const LONG = 0.0036;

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
    // The line: a ribbon on the lid's own skin, a millimetre high, thin at the corners.
    const ring = margin.map((m, i) => {
      const high = (0.0003 + 0.0008 * dmath.sin(Math.PI * (0.05 + (0.8 * i) / last))) * k;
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
    if (o.lower) lowerRim(mb, e, over, o.lower);
    // The lashes: out of the line and up along the lid, a little off it, fanned to both sides, the
    // longest over the outer half. (Straight out of the face they crossed its outline in the hero.)
    for (let i = 0; i < o.count; i++) {
      const t = (i + 0.5) / o.count;
      const f = t * last;
      const j = Math.min(last - 1, Math.floor(f));
      const [a, b] = [margin[j], margin[j + 1]];
      if (!a || !b) continue;
      const at = (key: keyof Margin): number => a[key] + (b[key] - a[key]) * (f - j);
      const long =
        (o.long ?? LONG) *
        k *
        (0.35 + 0.65 * dmath.sin(Math.PI * (0.02 + 0.75 * t))) *
        (1 - 0.45 * Math.max(0, (t - 0.72) / 0.28)) *
        (i % 3 === 1 ? 0.8 : 1);
      /** `rise` of its length up the lid and `off` over it. */
      const point = (rise: number, off: number, fan: number): { p: Vec3; d: Vec3 } => {
        const d = heading(side, at('turn') + fan, at('up') + (rise * long) / at('far') / DEG);
        // (Up to a lid's thickness: past the lid the ray finds the brow.)
        const lid = Math.min(over(d) ?? 0, at('far') * 1.12);
        return { p: add(e.centre, d, Math.max(lid, at('far')) + LIFT * k + off * long), d };
      };
      const fan = (t - 0.4) * 14;
      const [root, mid, tip] = [
        point(0, 0, 0),
        point(0.32, 0.3, fan * 0.4),
        point(0.85, 0.42, fan),
      ];
      const w = 0.00014 * k;
      const along = add(tip.p, root.p, -1);
      const across = unit(cross(along, mid.d));
      const out = unit(cross(across, along));
      for (const way of [1, -1]) {
        // (Each face its own way out, leaning a little to the front.)
        const n = unit(add(mul(mid.d, 0.3), out, way));
        const [r, l, m, q] = [
          vertex(root.p, n, o.color),
          vertex(add(mid.p, across, -w), n, o.color),
          vertex(tip.p, n, o.color),
          vertex(add(mid.p, across, w), n, o.color),
        ];
        if (way > 0) mb.quad(q, m, l, r);
        else mb.quad(l, m, q, r);
      }
    }
  }
  return any ? onFineStrip(mb.build(), 'plain', 1) : undefined;
}

/** The lower lid's rim: a band from just over the skin's edge down onto the lid, along the edge's
 *  smoothed line, so that it covers the edge's teeth. */
function lowerRim(
  mb: MeshBuilder,
  e: LashEye,
  over: (d: Vec3) => number | undefined,
  o: { readonly color: Vec3; readonly steps: number },
): void {
  const side = Math.sign(e.centre[1]) || 1;
  const k = e.r / 0.0128;
  let line = marginOf(over, side, o.steps, -1);
  if (line.length < 5) return;
  for (let pass = 0; pass < 3; pass++)
    line = line.map((m, i) => {
      const [a, b] = [line[i - 1] ?? m, line[i + 1] ?? m];
      return {
        turn: m.turn,
        up: (a.up + 2 * m.up + b.up) / 4,
        far: (a.far + 2 * m.far + b.far) / 4,
      };
    });
  // (Not into the corners: past them it lay over the tear duct as a flake.)
  line = line.slice(1, -1);
  const last = line.length - 1;
  const ring = line.map((m, i) => {
    // (Thin at the corners.)
    const wide = 0.35 + 0.65 * dmath.sin((Math.PI * i) / last);
    const [n, d] = [heading(side, m.turn, m.up + 4 * wide), heading(side, m.turn, m.up - 5 * wide)];
    const low = Math.min(over(d) ?? m.far, m.far * 1.12) + LIFT * 0.4 * k;
    const put = (h: Vec3, far: number): number =>
      mb.vertex({ p: add(e.centre, h, far), n: h, uv: [0, 0], color: o.color });
    return [put(n, Math.max(m.far, e.r * 1.05)), put(d, low)] as const;
  });
  ring.slice(1).forEach((b, i) => {
    const a = ring[i] ?? b;
    if (side > 0) mb.quad(a[1], b[1], b[0], a[0]);
    else mb.quad(a[0], b[0], b[1], a[1]);
  });
}
