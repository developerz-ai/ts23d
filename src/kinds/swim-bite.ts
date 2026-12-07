// The white shark bite, in the order Tricas & McCosker filmed it [TM84]: snout lift, lower jaw
// depression, upper jaw (palatoquadrate) protrusion, lower jaw elevation, snout drop. Upper jaw
// protrusion and lower jaw elevation run together, the compressive phase, until the jaws meet; both
// are retracted in the recovery phase that follows [W01]. The head pitches up about the joint behind the cranium and
// the snout folds up on top of that; the trunk behind stays where it was.

import type { Clip, Vec3 } from '../core/index.ts';
import { dmath } from '../core/index.ts';
import type { PlanLink } from './body-plan-types.ts';
import { bakeChainClip } from './chain-bake.ts';
import { hingeGroups, ramp } from './chain-drivers.ts';
import { type ChainField, linkSpans } from './chain-field.ts';
import { chainById, type SwimRig } from './swim-rig.ts';

const DEG = Math.PI / 180;
/** Bite length: mean 0.99 s (0.75–1.71 s) at about 3.5 m [TM84]; scaled with length (design). */
const BITE_SECONDS_PER_M = 0.99 / 3.5;
/** Upper-jaw protrusion covers 26 % of the gape distance as the jaws close: lemon shark [M97]. The
 *  jaws meet there; the lower jaw closes the rest. */
export const PROTRUSION_SHARE = 0.26;
/** Protrusion never exceeds 18 % of head length: lemon shark [WM98]. */
export const PROTRUSION = 0.18;
/** Protrusion runs forward and down (anteroventral) in sharks [W01]; the angle below the cranial
 *  axis is design. */
export const PROTRUSION_DROP = 45 * DEG;
/** Head length when the recipe gives none, share of L (design). */
const HEAD_SHARE = 0.2;
/** Gape of the lower jaw: no opened source gives an angle (design). */
export const GAPE = 35 * DEG;
/** The snout rises 30–40° above the body axis [TM84 via EM]: the low end, half of it the cranium
 *  pitching on the trunk, half the snout folding on the cranium (the split is design). */
export const SNOUT_LIFT = 30 * DEG;
const CRANIUM_SHARE = 0.5;

/**
 * Phase windows as shares of the bite. The jaw opens in 0.14 s of the 0.99 s bite [TM84 via EM];
 * the rest of the timing keeps the filmed order [TM84] and the phases [W01] (design within that).
 */
export const BITE_PHASES = {
  snoutUp: [0, 0.22],
  jawDown: [0.06, 0.2],
  protrude: [0.26, 0.6],
  jawUp: [0.3, 0.6],
  retract: [0.6, 0.85],
  snoutDown: [0.62, 0.95],
} as const;

type Window = readonly [number, number];

/** The pitch sign that swings the link's tail downward. */
function downward(link: PlanLink): 1 | -1 {
  const [p, h, e] = [link.pitch, link.bone.head, link.bone.tail];
  const d = [e[0] - h[0], e[1] - h[1]];
  return p[0] * (d[1] ?? 0) - p[1] * (d[0] ?? 0) <= 0 ? 1 : -1;
}

/** Rotates (dx, dz) nose-up by `a` (counter-clockwise in the x–z plane, +X forward). */
const noseUp = (d: readonly [number, number], a: number): [number, number] => {
  const [c, s] = [dmath.cos(a), dmath.sin(a)];
  return [d[0] * c - d[1] * s, d[0] * s + d[1] * c];
};

const xz = (a: Vec3, c: Vec3): [number, number] => [c[0] - a[0], c[2] - a[2]];

/**
 * The head lifting `A(t)` nose-up while the trunk stays where it was. Three or more links: the
 * root turns the whole head A, joint 1 takes the fold back off the cranium, joint 2 the rest, and
 * the root slides so joint 2 (behind the cranium) stays put. Two links: the head link lifts on
 * its own and joint 1 takes all of it back, held in place. One link has no joint behind the head.
 */
function headLift(rig: SwimRig, A: (t: number) => number): ChainField | null {
  const [l0, l1, l2] = rig.body.links;
  if (!l0 || !l1) return null;
  const sign = downward(l0);
  const C = (t: number): number => (l2 ? A(t) * CRANIUM_SHARE : 0);
  const [p0, p1, p2] = [l0.bone.head, l1.bone.head, l2?.bone.head ?? l1.bone.head];
  const offset = (t: number): Vec3 => {
    const r1 = noseUp(xz(p0, p1), A(t));
    const r2 = noseUp(xz(p1, p2), C(t));
    const [want, got] = [xz(p0, p2), [r1[0] + r2[0], r1[1] + r2[1]]];
    return [want[0] - (got[0] ?? 0), 0, want[1] - (got[1] ?? 0)];
  };
  const m = linkSpans(rig.body).map((s) => s.mid);
  const [m0, m1, m2] = [m[0] ?? 0, m[1] ?? 0.5, m[2] ?? 1];
  return {
    ...hingeGroups(
      [],
      [
        { s: (m0 + m1) / 2, width: m1 - m0, angle: (t) => -sign * (A(t) - C(t)) },
        ...(l2 ? [{ s: (m1 + m2) / 2, width: m2 - m1, angle: (t: number) => -sign * C(t) }] : []),
      ],
    ),
    base: (t) => ({ pitch: sign * A(t), offset: offset(t) }),
  };
}

/** The bite, or null without jaw chains or with a body under two links. */
export function biteClip(rig: SwimRig): Clip | null {
  const jaw = rig.jaw;
  if (!jaw) return null;
  const T = BITE_SECONDS_PER_M * rig.L;
  const on = (w: Window) => (t: number) => ramp(t, w[0] * T, w[1] * T);
  const b = BITE_PHASES;
  const snout = (t: number): number => on(b.snoutUp)(t) - on(b.snoutDown)(t);
  const lower = chainById(rig.plan, jaw.lower);
  const lowerLink = lower.links[0];
  if (!lowerLink) return null;
  const upper = jaw.upper ? chainById(rig.plan, jaw.upper) : null;
  // The jaw apparatus swings forward on its suspension: both jaws ride out together. The upper
  // jaw also turns down about the jaw joint, so when the lower jaw has risen to the same angle the
  // two sit exactly as at rest, the upper teeth inside the lower lip, and go home together.
  const [h, e] = [lowerLink.bone.head, lowerLink.bone.tail];
  const jawLength = dmath.hypot(e[0] - h[0], e[1] - h[1], e[2] - h[2]);
  const headLength = jaw.headLength ?? HEAD_SHARE * rig.L;
  const share = upper ? PROTRUSION_SHARE : 0;
  const reach = Math.min(
    (share * jawLength * dmath.sin(GAPE)) / dmath.sin(PROTRUSION_DROP),
    PROTRUSION * headLength,
  );
  const meet = dmath.asin((reach * dmath.sin(PROTRUSION_DROP)) / jawLength);
  const ahead = reach * dmath.cos(PROTRUSION_DROP);
  const gape = (t: number): number =>
    GAPE * on(b.jawDown)(t) - (GAPE - meet) * on(b.jawUp)(t) - meet * on(b.retract)(t);
  const protrude = (t: number): number => on(b.protrude)(t) - on(b.retract)(t);
  const upperLink = upper?.links[0];
  /** Where the upper jaw's root goes when turned `a` jaw-down about the lower jaw's joint. */
  const aboutJoint = (a: number): Vec3 => {
    if (!upperLink) return [0, 0, 0];
    const d = upperLink.bone.head;
    const [dx, dz] = [d[0] - h[0], d[2] - h[2]];
    const [c, s] = [dmath.cos(a), dmath.sin(a)];
    return [dx * c + dz * s - dx, 0, -dx * s + dz * c - dz];
  };
  const head = headLift(rig, (t) => SNOUT_LIFT * snout(t));
  if (!head) return null;
  return bakeChainClip({
    name: 'bite',
    plan: rig.plan,
    seconds: T,
    loop: false,
    cycles: 4,
    drives: [
      { chain: rig.body, field: head },
      {
        chain: lower,
        field: {
          base: (t) => ({
            pitch: downward(lowerLink) * gape(t),
            offset: [ahead * protrude(t), 0, 0] as Vec3,
          }),
        },
      },
      ...(upper && upperLink
        ? [
            {
              chain: upper,
              field: {
                base: (t: number) => {
                  const turn = aboutJoint(meet * protrude(t));
                  return {
                    pitch: downward(upperLink) * meet * protrude(t),
                    offset: [ahead * protrude(t) + turn[0], 0, turn[2]] as Vec3,
                  };
                },
              },
            },
          ]
        : []),
    ],
  });
}
