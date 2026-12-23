// A creature's eye: its measures (`EyeSpec`) and the eyeball, a turned ball gazing +X whose rings lie
// ON the edges of the pupil, the iris and the limbus, so each stays a clean curve at every LOD
// (meshed from a field, a wolf's pupil was as square as the cells it fell between). A slit pupil is
// the same ring squeezed. A cornea stands a little proud. The lids are creature-lids.ts.

import type { Mesh, Vec3 } from '../core/index.ts';
import { dmath, MeshBuilder } from '../core/index.ts';
import { stripRect } from '../material/index.ts';
import { v3 } from './creature-curve.ts';

export interface EyeColours {
  readonly sclera: Vec3;
  readonly iris: Vec3;
  readonly pupil: Vec3;
  /** Limbal ring (the dark edge of the iris); default iris × 0.35. */
  readonly limbus?: Vec3;
  /** The bare rim of the lids. */
  readonly rim: Vec3;
}

export interface EyeSpec {
  /** Left eyeball centre (the right is mirrored), metres. */
  readonly centre: Vec3;
  /** Eyeball radius (human ≈ 0.012). */
  readonly r: number;
  /** Iris radius measured on the ball (human ≈ 0.0058, an 11.7 mm iris). */
  readonly iris: number;
  /** Share of the iris the upper / lower lid covers at rest (human ≈ 0.25 / 0.12). */
  readonly upper: number;
  readonly lower: number;
  /** Lid thickness, metres (human ≈ 0.002). */
  readonly lid: number;
  /** Lid-line tilt, degrees: + lifts the outer corner (almond / elf), − droops it. */
  readonly tilt?: number;
  /** Where the left eye looks (the right mirrors); default 1.5 m straight ahead of the face. */
  readonly gaze?: Vec3;
  /** Yaw of the lid opening off +X toward the eye's own side, degrees (90° − orbit convergence:
   *  cat ≈ 25, dog ≈ 40, horse ≈ 65; default 0). */
  readonly aperture?: number;
  readonly pupil?: 'round' | 'slit';
  readonly colours: EyeColours;
}

/** Pupil ÷ iris: a round one, and a slit's half-width and half-height. */
const PUPIL = 0.46;
const SLIT = [0.16, 0.86] as const;

/** Angular radius of the iris on the ball. */
export const irisAngle = (e: EyeSpec): number => dmath.asin(Math.min(0.95, e.iris / e.r));

interface Ring {
  /** Angle from the gaze at the angle round it. */
  readonly at: (phi: number) => number;
  readonly color: Vec3;
}

function ringsOf(e: EyeSpec, stroma: number, white: number): Ring[] {
  const a = irisAngle(e);
  const c = e.colours;
  const limbus = c.limbus ?? v3.mul(c.iris, 0.35);
  const pupil = (phi: number): number =>
    e.pupil === 'slit'
      ? a / dmath.hypot(dmath.cos(phi) / SLIT[0], dmath.sin(phi) / SLIT[1])
      : a * PUPIL;
  const out: Ring[] = [{ at: (phi) => pupil(phi) * 0.96, color: c.pupil }];
  for (let i = 0; i < stroma; i++) {
    // Lighter round the pupil, darker toward the rim.
    const t = i / Math.max(1, stroma - 1);
    const lit = v3.mul(c.iris, 1.1 - 0.4 * t);
    out.push({
      at: (phi) => pupil(phi) + (a * 0.92 - pupil(phi)) * t,
      color: [Math.min(1, lit[0]), Math.min(1, lit[1]), Math.min(1, lit[2])],
    });
  }
  out.push({ at: () => a, color: limbus }, { at: () => a * 1.06, color: limbus });
  for (let i = 0; i < white; i++) {
    const th = a * 1.16 + (Math.PI * 0.9 - a * 1.16) * (i / Math.max(1, white - 1));
    out.push({
      at: () => th,
      color: v3.mul(c.sclera, 0.75 + 0.25 * Math.max(0, dmath.cos(th))),
    });
  }
  return out;
}

/** The eyeball about its own centre, gazing +X. */
export function eyeball(e: EyeSpec, lod: 0 | 1): Mesh {
  const r = e.r;
  // (A slit needs a corner at its top and its bottom, so its sides come in fours.)
  const sides = lod === 0 ? 28 : e.pupil === 'slit' ? 16 : 14;
  const rings = lod === 0 ? ringsOf(e, 4, 5) : ringsOf(e, 2, 3);
  // Cornea: a slightly smaller-radius cap over the iris, standing a little proud of the ball.
  const cr = r * 0.78;
  const cx = r - cr + r * 0.06;
  const reach = (th: number): number => {
    const q = cr * cr - cx * cx * dmath.sin(th) * dmath.sin(th);
    return Math.max(q > 0 ? cx * dmath.cos(th) + Math.sqrt(q) : 0, r);
  };
  const rect = stripRect('plain');
  const uv: [number, number] = [rect.u0 + 0.001, rect.v0 + 0.002];
  const b = new MeshBuilder();
  const vertex = (th: number, phi: number, color: Vec3): number => {
    const d = reach(th);
    const h = 1e-3;
    const slope = (reach(th + h) - reach(Math.max(0, th - h))) / (th < h ? h : 2 * h);
    const [ct, st, cp, sp] = [dmath.cos(th), dmath.sin(th), dmath.cos(phi), dmath.sin(phi)];
    const [nx, nr] = [d * ct + slope * st, d * st - slope * ct];
    return b.vertex({
      p: [d * ct, d * st * cp, d * st * sp],
      n: v3.norm([nx, nr * cp, nr * sp]),
      uv,
      color,
    });
  };
  const pole = vertex(0, 0, e.colours.pupil);
  const back = vertex(Math.PI, 0, v3.mul(e.colours.sclera, 0.75));
  let before: number[] = [];
  for (const ring of rings) {
    const now = Array.from({ length: sides }, (_, k) => {
      const phi = (k / sides) * 2 * Math.PI;
      return vertex(ring.at(phi), phi, ring.color);
    });
    for (let k = 0; k < sides; k++) {
      const k1 = (k + 1) % sides;
      if (before.length === 0) b.tri(pole, now[k] ?? 0, now[k1] ?? 0);
      else b.quad(before[k] ?? 0, now[k] ?? 0, now[k1] ?? 0, before[k1] ?? 0);
    }
    before = now;
  }
  for (let k = 0; k < sides; k++) b.tri(back, before[(k + 1) % sides] ?? 0, before[k] ?? 0);
  return b.build();
}
