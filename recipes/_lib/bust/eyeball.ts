// The eyeball as a turned ball: rings about the gaze axis that lie ON the pupil's edge, the iris'
// and the limbus', so each is a clean circle at every LOD. Meshed from a field and coloured by
// vertex, a pupil 5 mm wide was as square as the 1.7 mm cells it fell between, and a face's focal
// point read as pixels. A slit pupil is the same ring squeezed; the iris runs from it to its rim.

import { dmath, type Mesh, MeshBuilder } from '@developerz.ai/ts23d';
import { onFineStrip } from '../face/skin-strip.ts';
import type { EyeSpec } from './eye.ts';
import type { V } from './kit.ts';

/** Pupil's share of the iris (round), and a slit's half-width and half-height, × the iris. */
const PUPIL = 0.42;
const SLIT = [0.2, 0.86] as const;

/** Iris: angular radius on the ball. */
const irisAngle = (e: EyeSpec): number => dmath.asin(Math.min(0.95, e.iris / e.r));

/** `c` darkened by the upper lid's shadow at height `h` (−1 … 1 of the radius) on the ball: from
 *  nothing a twentieth of the radius under the iris's centre line (a hair's breadth, so that no edge
 *  runs through the pupil's middle) to full a third of a radius up, where the lid's margin sits. */
function shaded(c: V, h: number, k: number): V {
  const t = Math.min(1, Math.max(0, (h + 0.05) / 0.4));
  const f = 1 - k * t * t * (3 - 2 * t);
  return [c[0] * f, c[1] * f, c[2] * f];
}

interface Ring {
  /** Angle from the gaze by the angle round it. */
  readonly at: (phi: number) => number;
  readonly color: (phi: number) => V;
}

/** The ball's rings from the pupil out to the back, for `stroma` rings across the iris and
 *  `white` across the sclera. */
function ringsOf(e: EyeSpec, stroma: number, white: number, far: boolean, rim = true): Ring[] {
  // (A far eye a few pixels wide goes blind at its true iris: drawn wider, in one flat colour round
  // the pupil, which stays: it is what looks at you.)
  const a = irisAngle(e) * (far ? 1.45 : 1);
  const c = e.colours;
  const limbus = c.limbus ?? [c.iris[0] * 0.35, c.iris[1] * 0.35, c.iris[2] * 0.35];
  const pupil = (phi: number): number =>
    e.pupil === 'slit'
      ? a / dmath.hypot(dmath.cos(phi) / SLIT[0], dmath.sin(phi) / SLIT[1])
      : a * PUPIL;
  const iris =
    (t: number) =>
    (phi: number): V => {
      // Lighter round the pupil, darker toward the rim, with radial fibres.
      const k = far
        ? 1
        : (1.05 - 0.45 * t) * (0.9 + 0.1 * dmath.sin(37 * phi) * dmath.sin(11 * phi + 1));
      return [Math.min(1, c.iris[0] * k), Math.min(1, c.iris[1] * k), Math.min(1, c.iris[2] * k)];
    };
  const out: Ring[] = [
    { at: (phi) => pupil(phi) * 0.96, color: () => c.pupil },
    ...Array.from({ length: stroma }, (_, i): Ring => {
      const t = i / (stroma - 1);
      return { at: (phi) => pupil(phi) + (a * 0.92 - pupil(phi)) * t, color: iris(t) };
    }),
    // (`rim`: the limbus as a band of its own; a coarse eye spends no triangles on it.)
    ...(rim
      ? [
          { at: () => a, color: () => limbus },
          { at: () => a * 1.06, color: () => limbus },
        ]
      : []),
  ];
  for (let i = 0; i < white; i++) {
    // (Few rings stand where the lids leave the white open; the back is inside the head.)
    const t = i / (white - 1);
    const th = a * 1.16 + (Math.PI * 0.9 - a * 1.16) * (white < 6 ? t * Math.sqrt(t) : t);
    // (A touch darker toward the back: it sits in shadow inside the socket.)
    const k = 0.75 + 0.25 * Math.max(0, dmath.cos(th));
    out.push({ at: () => th, color: () => [c.sclera[0] * k, c.sclera[1] * k, c.sclera[2] * k] });
  }
  return out;
}

/** The eyeball about its own centre, gazing +X. `cell` sets how many sides and rings it has;
 *  `lidShadow` (0 … 1) darkens its upper half the way the upper lid and its lashes shade it: a
 *  painter's must on a game eye, without which the white and the iris read as lit stickers. `far`
 *  draws the iris wider and flat, its pupil still dark. `only: 'iris'`: that ring alone, for a part
 *  that glows round a dark pupil. */
export function eyeball(e: EyeSpec, cell: number, lidShadow = 0, far = false, only?: 'iris'): Mesh {
  const r = e.r;
  const near = cell < 0.0025;
  const sides = near ? 48 : cell < 0.006 ? 24 : 6;
  const stroma = near ? 6 : cell < 0.006 ? 3 : 2;
  const all = near
    ? ringsOf(e, stroma, 9, far)
    : cell < 0.006
      ? ringsOf(e, stroma, 4, far)
      : ringsOf(e, stroma, 2, far, false);
  const rings = only ? all.slice(1, 1 + stroma) : all;
  // Cornea: a slightly smaller-radius cap over the iris, standing a little proud of the ball.
  const cr = r * 0.78;
  const cx = r - cr + r * 0.06;
  const reach = (th: number): number => {
    const q = cr * cr - cx * cx * dmath.sin(th) * dmath.sin(th);
    const cap = q > 0 ? cx * dmath.cos(th) + Math.sqrt(q) : 0;
    const k = 0.02 * r;
    const h = Math.max(k - Math.abs(cap - r), 0) / k;
    return Math.max(cap, r) + h * h * k * 0.25;
  };
  const mb = new MeshBuilder();
  const vertex = (th: number, phi: number, c: V): number => {
    // (An iris of its own lies on the ball, clear of it by a hair.)
    const d = reach(th) + (only ? 0.0003 : 0);
    const slope = (reach(th + 1e-3) - reach(Math.max(0, th - 1e-3))) / (th < 1e-3 ? 1e-3 : 2e-3);
    const [ct, st, cp, sp] = [dmath.cos(th), dmath.sin(th), dmath.cos(phi), dmath.sin(phi)];
    // Out of a surface d(θ): along the ray, less its slope round the pole.
    const nx = d * ct + slope * st;
    const nr = d * st - slope * ct;
    const l = dmath.hypot(nx, nr) || 1;
    return mb.vertex({
      p: [d * ct, d * st * cp, d * st * sp],
      n: [nx / l, (nr / l) * cp, (nr / l) * sp],
      uv: [0, 0],
      color: shaded(c, (d * st * sp) / r, lidShadow),
    });
  };
  const pole = only ? -1 : vertex(0, 0, e.colours.pupil);
  let before: number[] = [];
  for (const ring of rings) {
    const now = Array.from({ length: sides }, (_, k) => {
      const phi = (k / sides) * 2 * Math.PI;
      return vertex(ring.at(phi), phi, ring.color(phi));
    });
    for (let k = 0; k < sides; k++) {
      const k1 = (k + 1) % sides;
      const [a = 0, b = 0, c = 0, d = 0] = [before[k], before[k1], now[k1], now[k]];
      if (before.length === 0) {
        if (pole >= 0) mb.tri(pole, d, c);
      } else mb.quad(a, d, c, b);
    }
    before = now;
  }
  if (only) return onFineStrip(mb.build(), 'plain', 1);
  const back = vertex(Math.PI, 0, e.colours.sclera);
  for (let k = 0; k < sides; k++) mb.tri(back, before[(k + 1) % sides] ?? 0, before[k] ?? 0);
  return onFineStrip(mb.build(), 'plain', 1);
}
