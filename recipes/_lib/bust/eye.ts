// Bust eyes, shared by every head: the eyeball as its own part (eyeball.ts: sclera, a darker
// limbal ring, an iris of declared size, round or slit pupil, a cornea bulge) and the
// skin around it as sculpt edits — the socket sunk round the ball, upper and lower lids with real
// thickness that wrap the ball and cover a declared share of the iris, a lighter wet line on the
// lower lid, the caruncle (tear duct) at the inner corner. Both eyes converge on one gaze point;
// `eyes()` emits the parts with their yaw and finish.

import { type BuildContext, dmath, type SculptEdit } from '@developerz.ai/ts23d';
import { eyeball } from './eyeball.ts';
import { add, mul, norm, type V } from './kit.ts';

export { eyeball } from './eyeball.ts';

export interface EyeColours {
  readonly sclera: V;
  readonly iris: V;
  readonly pupil: V;
  /** Limbal ring (the dark edge of the iris); default iris × 0.35. */
  readonly limbus?: V;
  /** Lower-lid wet line. */
  readonly wet: V;
  /** Caruncle at the inner corner. */
  readonly caruncle: V;
}

export interface EyeSpec {
  /** Left eyeball centre (the right is mirrored), metres. */
  readonly centre: V;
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
  /** Upper lid lowered toward the nose, degrees (a scowl). */
  readonly scowl?: number;
  /** Where both eyes look; default 1.5 m straight ahead of the face. */
  readonly gaze?: V;
  readonly pupil?: 'round' | 'slit';
  readonly colours: EyeColours;
}

const deg = Math.PI / 180;

/** Half-height of the iris on the ball's front, and its angular radius. */
function irisOf(e: EyeSpec): { h: number; a: number } {
  const a = dmath.asin(Math.min(0.95, e.iris / e.r));
  return { h: e.r * dmath.sin(a), a };
}

/** A cap of the ball (grown by `t`) on one side of a tilted lid plane, front half only. */
function lidShell(e: EyeSpec, upper: boolean): SculptEdit {
  const [ex, ey, ez] = e.centre;
  const { h } = irisOf(e);
  const edge = upper ? h * (1 - 2 * e.upper) : -h * (1 - 2 * e.lower);
  const tilt = (e.tilt ?? 0) * deg;
  const scowl = (upper ? (e.scowl ?? 0) : 0) * deg;
  // Lid plane: through the lid edge, its normal tilted about the gaze (X) axis so the outer
  // corner (+Y) rises by `tilt` and a scowl drops the inner end.
  const ny = dmath.sin(-tilt + scowl);
  const nz = dmath.cos(-tilt + scowl);
  const n: V = upper ? [0, ny, -nz] : [0, -ny, nz];
  const at: V = [ex, ey, ez + edge];
  const r = e.r + e.lid;
  const plane = (p: V): number =>
    ((p[0] - at[0]) * n[0] + (p[1] - at[1]) * n[1] + (p[2] - at[2]) * n[2]) / dmath.norm(n);
  const pad = r + 0.01;
  return {
    group: [
      { shape: 'sphere', at: e.centre, size: r },
      {
        field: plane,
        bounds: [
          [ex - pad, ey - pad, ez - pad],
          [ex + pad, ey + pad, ez + pad],
        ],
        op: 'intersect',
        blend: e.lid * 0.6,
      },
      {
        field: (p) => ex - e.r * 0.8 - p[0],
        bounds: [
          [ex - pad, ey - pad, ez - pad],
          [ex + pad, ey + pad, ez + pad],
        ],
        op: 'intersect',
        blend: e.lid,
      },
    ],
    blend: e.lid * 1.4,
  };
}

/**
 * The skin edits round the eye, appended after the face's socket carve: both lids, the wet line
 * painted along the lower lid's margin, the caruncle. All mirrored with the sculpt.
 */
export function lidEdits(e: EyeSpec): SculptEdit[] {
  const [ex, ey, ez] = e.centre;
  const { h } = irisOf(e);
  const out: SculptEdit[] = [lidShell(e, true), lidShell(e, false)];
  // Wet line: a thin lighter band on the lower lid's upper margin, painted.
  const z = ez - h * (1 - 2 * e.lower) + e.lid * 0.3;
  const R = e.r + e.lid * 0.6;
  const pad = R + 0.004;
  out.push({
    field: (p) => {
      const d = dmath.hypot(p[0] - ex, p[1] - ey, p[2] - ez) - R;
      const front = Math.max(0, ex + e.r * 0.2 - p[0]);
      return dmath.hypot(d, p[2] - z) - e.lid * 0.45 + front;
    },
    bounds: [
      [ex - pad, ey - pad, ez - pad],
      [ex + pad, ey + pad, ez + pad],
    ],
    op: 'paint',
    blend: e.lid * 0.5,
    color: e.colours.wet,
  });
  // Caruncle: the pink knot at the inner corner, tucked against the ball.
  const inner = norm([dmath.cos(58 * deg), -dmath.sin(58 * deg), -0.08]);
  out.push({
    shape: 'ellipsoid',
    at: add(e.centre, mul(inner, e.r * 0.93)),
    size: [e.r * 0.16, e.r * 0.13, e.r * 0.2],
    blend: e.lid * 0.5,
    color: e.colours.caruncle,
  });
  return out;
}

export interface EyesOptions {
  readonly cell: number;
  /** Finish name for the glossy cornea (declare it in `defineAsset({ finishes })`). */
  readonly finish?: string;
  /** The part whose orbit seats the eyeballs (their `socket`). Default: the part each touches
   *  most, which strand cards crossing a lid can win; name the skin when the head has cards. */
  readonly host?: string;
  /** Push the balls forward by this much at coarse LODs (the coarse socket closes in). */
  readonly proud?: number;
  /** The part holding the eyes: emits a `socket` joint per eye (`eye_l_orbit`, `eye_r_orbit`)
   *  from the ball into its orbit, so QA `joints` checks the seat matches the ball. */
  readonly socketIn?: string;
  /** The upper lid's shadow on the ball (`eyeball`), 0 … 1; default 0. */
  readonly lidShadow?: number;
  /** A far LOD's ball: the iris as one bold ring round the pupil, which its few vertices hold
   *  (`eyeball`). */
  readonly far?: boolean;
  /** The iris as a part of its own on each ball, `iris_l` / `iris_r` (a `glow` rule takes whole
   *  parts, and a glowing ball has no pupil). It wears `finish`, and the ball under it none. */
  readonly ember?: boolean;
}

/** Emits `eye_l` / `eye_r` (pivot at the ball centre, yawed to converge on the gaze point) and,
 *  with `socketIn`, a `socket` joint per eye along the gaze, ball → orbit (the joints gate
 *  compares the ball with the LOCAL orbit section, not the whole head's). */
export function eyes(ctx: BuildContext, e: EyeSpec, o: EyesOptions): void {
  const ball = eyeball(e, o.cell, o.lidShadow ?? 0, o.far === true);
  const [ex, ey, ez] = e.centre;
  const gaze = e.gaze ?? [ex + 1.5, 0, ez];
  for (const [side, s] of [
    ['l', 1],
    ['r', -1],
  ] as const) {
    const at: V = [ex + (o.proud ?? 0), ey * s, ez];
    const yaw = dmath.atan2(gaze[1] - at[1], gaze[0] - at[0]);
    const name = `eye_${side}`;
    ctx.part(name, ball, {
      at,
      yaw,
      ...(o.finish && !o.ember ? { finish: o.finish } : {}),
      ...(o.host ? { connect: { as: 'socket' as const, to: o.host } } : {}),
    });
    if (o.ember)
      ctx.part(`iris_${side}`, eyeball(e, o.cell, o.lidShadow ?? 0, o.far === true, 'iris'), {
        parent: name,
        ...(o.finish ? { finish: o.finish } : {}),
        connect: { as: 'rest', to: name },
      });
    // The joint plane sits a third of a radius behind the ball's equator, inside the orbit's
    // bore (in front of the equator the lids wrap the ball and the orbit is open by design).
    const back: V = [-dmath.cos(yaw), -dmath.sin(yaw), 0];
    if (o.socketIn)
      ctx.joint(`${name}_orbit`, {
        from: name,
        to: o.socketIn,
        at: add(at, mul(back, e.r * 0.3)),
        axis: back,
        kind: 'socket',
      });
  }
}
