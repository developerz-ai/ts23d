// The jaws: a lower jaw whose skin is the head's own underside, filling the mouth pocket and dropping
// about its hinge, and an upper jaw (gum arc and teeth) hidden behind the lip until the bite throws
// it forward. Teeth are built once
// and placed along the mouth arc, large in front, smaller toward the corners.

import { dmath, type Mesh, MeshBuilder, merge, stripRect, type Vec3 } from '@developerz.ai/ts23d';
import {
  clamp,
  cross,
  even,
  loft,
  mix,
  mixRgb,
  noise,
  norm,
  scale,
  smooth,
  stations,
  sub,
} from '../_lib/body-plan-kit.ts';
import {
  angleAtWidth,
  arcX,
  axisZ,
  COLOUR,
  MOUTH,
  plainPoint,
  tOf,
  undersideZ,
  X_HINGE,
  X_MOUTH,
} from './anatomy.ts';
import { SKIN } from './material.ts';
import { aboutHinge, jawEdgeY, REST_GAPE, TUCK_BAND } from './mouth-skin.ts';
import { skinColour } from './skin-colour.ts';

type Lod = 0 | 1 | 2;

const JAW_DEPTH = 0.082;
/** Upper tooth tips stop this far above the lower jaw's skin at rest. */
const LIP_CLEAR = 0.004;
/** How far the jaw's skin sinks under the cheek and throat where it ends. */
const TUCK = 0.012;
/** The jaw runs back past the hinge, tucked inside the throat, where it closes. */
export const JAW_REAR = X_HINGE - 0.06;

/**
 * A point of the lower jaw (closed, as built; the rest gape is laid on by `followJaw`) at x, y:
 * its skin is the head's own surface 1.5 mm proud, tucked 1.2 cm under the cheek past the mouth
 * pocket's sides and under the throat behind the hinge; its floor stands `JAW_DEPTH` inside it,
 * thinning to nothing at the lip's edge `edge` (the ring's half-width at x) so floor meets skin there.
 */
export function jawPoint(x: number, y: number, floor: boolean, edge = jawEdgeY(x)): Vec3 {
  const t = tOf(x);
  const p = plainPoint(t, angleAtWidth(t, y));
  const q: Vec3 = [p[0], y < 0 ? -p[1] : p[1], p[2]];
  const inward = norm([0, -q[1], axisZ(t) - q[2]]);
  const tuck = Math.max(
    smooth(MOUTH.half, MOUTH.half + TUCK_BAND, Math.abs(y)),
    smooth(X_HINGE + 0.02, X_HINGE - 0.04, x),
  );
  let d = TUCK * tuck - 0.0015;
  if (floor) {
    const r = Math.abs(y) / Math.max(1e-4, edge);
    // Thin at the chin and inside the throat, full depth between.
    const ends =
      (1 - smooth(X_HINGE + 0.04, JAW_REAR, x) * 0.6) *
      mix(0.35, 1, smooth(X_MOUTH, X_MOUTH - 0.08, x));
    d += JAW_DEPTH * ends * Math.sqrt(Math.max(0, 1 - dmath.pow(clamp(r), 6)));
  }
  return [q[0] + inward[0] * d, q[1] + inward[1] * d, q[2] + inward[2] * d];
}

/** The lower jaw's ring at x, angle a: skin over 0..π, floor over π..2π. */
export function jawRing(x: number, a: number): Vec3 {
  // The rear closes on a rounded end inside the throat, not a flat cap.
  const close = Math.sqrt(Math.max(0.0025, 1 - dmath.pow(smooth(X_HINGE, JAW_REAR, x), 2)));
  const edge = jawEdgeY(x) * close;
  return jawPoint(x, edge * dmath.cos(a), a > Math.PI + 1e-9, edge);
}

/**
 * Height of the lower jaw's top at rest gape over (x, y): the highest place its ring (skin or
 * floor) crosses y, over rings from 1 cm behind to 1 cm ahead of x (the gape moves it a little
 * forward). `jawPoint` pushes the floor inward, so its own z is not the top over y.
 */
export function jawTopZ(x: number, y: number): number {
  let top = -Infinity;
  const steps = 180;
  for (const xr of [x - 0.01, x - 0.005, x, x + 0.005, x + 0.01]) {
    let prev = aboutHinge(jawRing(xr, 0), REST_GAPE);
    for (let j = 1; j <= steps; j++) {
      const p = aboutHinge(jawRing(xr, (j / steps) * 2 * Math.PI), REST_GAPE);
      if ((prev[1] - y) * (p[1] - y) <= 0 && prev[1] !== p[1])
        top = Math.max(top, mix(prev[2], p[2], (y - prev[1]) / (p[1] - prev[1])));
      prev = p;
    }
  }
  return top;
}

export function lowerJaw(lod: Lod): Mesh {
  const front = X_MOUTH - 0.006;
  const [rings, sides] = lod === 0 ? [26, 36] : lod === 1 ? [12, 14] : [4, 6];
  return loft({
    // Extra rings where the rear closes, so the rounded end has room to turn.
    us: stations([...even(0.012, 1, rings), 0.9, 0.95]),
    sides,
    strip: SKIN,
    metres: [0.4, 0.8],
    stripHeight: 3,
    point: (u, a) => jawRing(mix(front, JAW_REAR, u), a),
    // On the lip's edge, where skin turns into floor, the faces disagree: the normal lies flat.
    // Behind the hinge the edge is tucked away and closes on the rear; it keeps its own.
    shade: (n, u, a) =>
      Math.abs(dmath.sin(a)) > 1e-6 || mix(front, JAW_REAR, u) < X_HINGE
        ? n
        : norm([n[0], n[1], 0]),
    color: (p, n, _u, a) =>
      a > Math.PI + 1e-9
        ? mixRgb(COLOUR.belly, COLOUR.mouth, smooth(-0.2, 0.3, n[2]))
        : skinColour(p),
  });
}

/** One tooth: a flat triangular blade, root at the origin, point along +Z, face toward +X. */
function tooth(root: Vec3, tip: Vec3, face: Vec3, width: number): Mesh {
  const rect = stripRect('plastic');
  const uv: [number, number] = [rect.u0 + 0.1, (rect.v0 + rect.v1) / 2];
  const up = sub(tip, root);
  const side = norm(cross(up, face));
  const f = norm(face);
  const b = new MeshBuilder();
  const w = width / 2;
  const t = width * 0.16;
  const pts: Vec3[] = [
    [root[0] + side[0] * w, root[1] + side[1] * w, root[2] + side[2] * w],
    [root[0] + f[0] * t, root[1] + f[1] * t, root[2] + f[2] * t],
    [root[0] - side[0] * w, root[1] - side[1] * w, root[2] - side[2] * w],
    [root[0] - f[0] * t, root[1] - f[1] * t, root[2] - f[2] * t],
  ];
  const face3 = (a: Vec3, c: Vec3, d: Vec3): void => {
    const raw = cross(sub(c, a), sub(d, a));
    const mid: Vec3 = [
      (a[0] + c[0] + d[0]) / 3,
      (a[1] + c[1] + d[1]) / 3,
      (a[2] + c[2] + d[2]) / 3,
    ];
    const outward =
      raw[0] * (mid[0] - root[0]) + raw[1] * (mid[1] - root[1]) + raw[2] * (mid[2] - root[2]);
    const [q, r] = outward >= 0 ? [c, d] : [d, c];
    const n = norm(outward >= 0 ? raw : [-raw[0], -raw[1], -raw[2]]);
    const color = COLOUR.tooth;
    const i = b.vertex({ p: a, n, uv, color });
    const j = b.vertex({ p: q, n, uv, color });
    const k = b.vertex({ p: r, n, uv, color });
    b.tri(i, j, k);
  };
  pts.forEach((p, i) => {
    face3(p, pts[(i + 1) % 4] ?? p, tip);
  });
  return b.build();
}

const toothSize = (k: number): number => mix(0.052, 0.024, dmath.pow(Math.abs(k), 1.3));

function arcNormal(y: number): Vec3 {
  return norm([1, (2 * MOUTH.depth * y) / (MOUTH.half * MOUTH.half), 0]);
}

function row(count: number, make: (k: number) => Mesh): Mesh[] {
  return Array.from({ length: count }, (_, i) => make(count > 1 ? (2 * i) / (count - 1) - 1 : 0));
}

export function lowerTeeth(lod: Lod): Mesh[] {
  if (lod === 2) return [];
  return row(lod === 0 ? 25 : 11, (k) => {
    const y = k * MOUTH.half * 0.86;
    const x = arcX(y) - 0.035;
    // Rooted 1.5 cm into the jaw's floor.
    const root = jawPoint(x, y, true);
    const z = root[2] - 0.015;
    const s = toothSize(k) * 0.9;
    return tooth([x, y, z], [x + 0.008, y, z + s], arcNormal(y), s * 0.72);
  });
}

const GUM_SPAN = MOUTH.half * 0.96;

/** The gum's cross-section at y: centre x, z and half-depth rx, half-height rz (thinning to its ends). */
function gumAt(y: number): [number, number, number, number] {
  const u = y / GUM_SPAN;
  const x = arcX(y) - 0.03;
  const taper = (1 - 0.42 * u * u) * Math.sqrt(Math.max(0.01, 1 - dmath.pow(u, 10)));
  return [x, undersideZ(x, y) + MOUTH.pocket * 0.68, 0.036 * taper, 0.027 * taper];
}

export function upperTeeth(lod: Lod): Mesh[] {
  if (lod === 2) return [];
  const rows = lod === 0 ? [0, 1] : [0];
  return rows.flatMap((r) =>
    row(lod === 0 ? 27 : 13, (k) => {
      const y = k * MOUTH.half * 0.9;
      // Rooted in the gum: the two rows close in where it thins toward the mouth corners.
      const [gx, , rx] = gumAt(y);
      const x = clamp(arcX(y) - 0.012 - r * 0.042, gx - 0.6 * rx, gx + 0.6 * rx);
      const z = undersideZ(x, y) + MOUTH.pocket * 0.62;
      const s = toothSize(k) * (r === 0 ? 1 : 0.72);
      const drop = MOUTH.pocket * 0.62 + (r === 0 ? 0.024 : -0.012);
      // Down past the upper lip into the resting gape, but never into the lower jaw: a tip stops
      // `LIP_CLEAR` over the lower jaw's top under it (the floor, or the lip's rim at the corners).
      const tipZ = Math.max(z - Math.max(s, drop), jawTopZ(x + 0.004, y) + LIP_CLEAR);
      if (z - tipZ >= s) return tooth([x, y, z], [x + 0.004, y, tipZ], arcNormal(y), s * 0.85);
      // Too little room to hang straight at its own size (the corners, the rear row over the
      // thick middle of the floor): it leans into the mouth, as replacement teeth fold, root
      // still in the gum, until its tip clears the lower jaw.
      const n = arcNormal(y);
      for (let deg = 5; deg <= 85; deg += 5) {
        const a = (deg * Math.PI) / 180;
        const back = s * dmath.sin(a);
        const tip: Vec3 = [x - n[0] * back, y - n[1] * back, z - s * dmath.cos(a)];
        if (tip[2] >= jawTopZ(tip[0], tip[1]) + LIP_CLEAR)
          return tooth([x, y, z], tip, n, s * 0.85);
      }
      throw new Error(`upper tooth at y ${y.toFixed(3)} cannot clear the lower jaw at any lean`);
    }),
  );
}

/** Gum of the upper jaw: a fleshy band, scalloped over each tooth, paler at the tooth line. */
export function upperGum(lod: Lod): Mesh {
  const [rings, sides] = lod === 0 ? [108, 12] : lod === 1 ? [16, 6] : [3, 6];
  const teeth = 13;
  return loft({
    us: even(-1, 1, rings),
    sides,
    strip: 'plastic',
    point: (u, a) => {
      const y = u * GUM_SPAN;
      const [x, z, rx, rz] = gumAt(y);
      return [x + rx * dmath.cos(a), y, z + rz * dmath.sin(a)];
    },
    color: (p, _n, u, a) => {
      // Paler over each tooth, darker in the sockets between them.
      const over = lod === 0 ? 0.55 + 0.45 * dmath.pow(dmath.cos(u * teeth * Math.PI), 2) : 1;
      const low = smooth(0.1, -0.7, dmath.sin(a)) * over;
      const vein = 0.92 + 0.14 * noise(p[1] * 60, u * 9, 4);
      return scale(mixRgb(COLOUR.gumDeep, COLOUR.gum, low), vein);
    },
  });
}

/** The palate behind the gum: what fills the gap when the jaw is thrown forward. */
export function palate(lod: Lod): Mesh {
  const [rings, sides] = lod === 0 ? [14, 18] : lod === 1 ? [5, 8] : [3, 6];
  const front = X_MOUTH - 0.045;
  return loft({
    us: even(0.01, 1, rings),
    sides,
    strip: SKIN,
    metres: [0.3, 0.6],
    stripHeight: 3,
    point: (u, a) => {
      const x = front - u * 0.26;
      const half = MOUTH.half * 0.86 * Math.sqrt(clamp((X_MOUTH - x) / MOUTH.depth, 0.04, 1));
      const nose = 1 - smooth(0, 0.16, u);
      const close = Math.sqrt(
        Math.max(0.01, (1 - dmath.pow(smooth(0.7, 1, u), 2)) * (1 - nose * nose)),
      );
      const y = half * close * dmath.cos(a);
      return [x, y, undersideZ(x, y) + MOUTH.pocket * 0.82 + 0.014 * close * dmath.sin(a)];
    },
    color: (_p, _n, u) => mixRgb(COLOUR.gumDeep, COLOUR.palate, smooth(0, 0.5, u)),
  });
}

export const upperJaw = (lod: Lod): Mesh => merge([palate(lod), upperGum(lod), ...upperTeeth(lod)]);
export const lowerJawFull = (lod: Lod): Mesh => merge([lowerJaw(lod), ...lowerTeeth(lod)]);
