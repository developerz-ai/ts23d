// Legs (left; the body sculpt mirrors): the bone chains through the real pivots, then the muscle
// masses a big cat is read from. Fore leg: steep scapula, shoulder forward, elbow back and tucked
// against the chest, a heavy vertical forearm (the grappling arm), short pastern sloping forward.
// Hind leg: high hip, stifle forward, long tibia back to the hock, near-vertical metatarsus —
// digitigrade, the hock at ~⅓ of the leg's height. Paws are paws.ts.

import type { SculptEdit, Vec3 } from '@developerz.ai/ts23d';
import { spline } from '../_lib/creature/curve.ts';
import { type SkinNode, skin } from '../_lib/creature/skin.ts';
import { pawEdits } from './paws.ts';
import { SK } from './skeleton.ts';

/** A limb chain through landmarks with radii per landmark, smoothed by a spline. */
export function limb(pts: readonly Vec3[], radii: readonly number[], per: number): SkinNode[] {
  const path = spline(pts, per);
  const n = path.length - 1;
  return path.map((at, i) => {
    const t = (i / n) * (radii.length - 1);
    const k = Math.floor(t);
    const a = radii[Math.min(k, radii.length - 1)] ?? 0.05;
    const b = radii[Math.min(k + 1, radii.length - 1)] ?? a;
    return { at, r: a + (b - a) * (t - k) };
  });
}

const f = SK.fore;
const h = SK.hind;

/** Bone + flesh chain of the fore leg: shoulder → elbow → wrist → top of the paw. */
export const foreChain = (per: number): SkinNode[] =>
  limb(
    [f.shoulder, f.elbow, f.wrist, [f.paw[0] - 0.01, f.paw[1], 0.075]],
    // The grappling arm: a male Amur's forearm is as thick as the upper arm almost to the wrist.
    [0.09, 0.082, 0.057, 0.056],
    per,
  );

/** Hind leg: hip → stifle → hock → top of the paw. */
export const hindChain = (per: number): SkinNode[] =>
  limb([h.hip, h.knee, h.hock, [h.paw[0] - 0.01, h.paw[1], 0.075]], [0.1, 0.066, 0.04, 0.044], per);

/** Fore leg muscles (left). */
function foreLeg(lod: number): SculptEdit[] {
  const out: SculptEdit[] = [
    ...(lod < 2 ? [skin(foreChain(lod === 0 ? 5 : 3), { blend: 0.05 })] : []),
    // Deltoid / shoulder point: the front of the shoulder joint.
    { shape: 'ellipsoid', at: [0.585, 0.137, 0.66], size: [0.07, 0.06, 0.08], blend: 0.05 },
    // Triceps: the big mass behind the upper arm, shoulder blade to the elbow, running out into the
    // forearm (short and blunt, it stood on the shoulder as a ball).
    {
      shape: 'ellipsoid',
      at: [0.465, 0.14, 0.54],
      size: [0.09, 0.055, 0.16],
      rotate: [0, -26, 0],
      blend: 0.11,
    },
    // Forearm: extensors in front-outside, flexors behind; heavy, tapering to the wrist.
    {
      shape: 'ellipsoid',
      at: [0.44, 0.137, 0.335],
      size: [0.084, 0.075, 0.165],
      rotate: [0, -14, 0],
      blend: 0.05,
    },
    {
      shape: 'ellipsoid',
      at: [0.415, 0.132, 0.36],
      size: [0.055, 0.057, 0.105],
      rotate: [0, -14, 0],
      blend: 0.04,
    },
  ];
  if (lod < 2)
    // Elbow point (olecranon) behind, and the wrist knob.
    out.push(
      { shape: 'sphere', at: [0.37, 0.142, 0.455], size: 0.045, blend: 0.04 },
      { shape: 'ellipsoid', at: [0.47, 0.122, 0.15], size: [0.045, 0.048, 0.04], blend: 0.03 },
    );
  return out;
}

/** Hind leg muscles (left). */
function hindLeg(lod: number): SculptEdit[] {
  const out: SculptEdit[] = [
    ...(lod < 2 ? [skin(hindChain(lod === 0 ? 5 : 3), { blend: 0.05 })] : []),
    // Thigh: quadriceps in front of the femur, hip to stifle.
    {
      shape: 'ellipsoid',
      at: [-0.54, 0.122, 0.62],
      size: [0.142, 0.088, 0.186],
      rotate: [0, -40, 0],
      blend: 0.07,
    },
    // Hamstrings: the back of the haunch, ischium down to below the stifle.
    {
      shape: 'ellipsoid',
      at: [-0.7, 0.107, 0.65],
      size: [0.13, 0.088, 0.182],
      rotate: [0, 20, 0],
      blend: 0.07,
    },
    // The breeches: from the point of the buttock down the back of the thigh to the calf. Without them the
    // haunch ended as a flap, with daylight under it.
    {
      shape: 'ellipsoid',
      at: [-0.715, 0.112, 0.545],
      size: [0.085, 0.066, 0.14],
      rotate: [0, 14, 0],
      blend: 0.09,
    },
    // Gastrocnemius: the calf behind the tibia, tapering into the Achilles tendon.
    {
      shape: 'ellipsoid',
      at: [-0.63, 0.132, 0.4],
      size: [0.06, 0.048, 0.1],
      rotate: [0, 50, 0],
      blend: 0.05,
    },
    {
      shape: 'capsule',
      at: [-0.665, 0.127, 0.37],
      to: [-0.76, 0.112, 0.26],
      size: 0.022,
      blend: 0.055,
    },
  ];
  if (lod < 2)
    out.push(
      // Stifle (kneecap) and the hock point (calcaneus) standing out behind.
      { shape: 'sphere', at: [-0.455, 0.152, 0.505], size: 0.04, blend: 0.035 },
      { shape: 'sphere', at: [-0.76, 0.112, 0.26], size: 0.026, blend: 0.045 },
    );
  return out;
}

/** One leg's bones and muscles (left), without its paw. */
export const legForms = (leg: 'fore' | 'hind', lod: number): SculptEdit[] =>
  leg === 'fore' ? foreLeg(lod) : hindLeg(lod);

/** Both legs and their paws (left; the sculpt mirrors). */
export function legEdits(lod: number): SculptEdit[] {
  return [
    { group: [...foreLeg(lod), ...hindLeg(lod)], blend: 0.08 },
    ...(lod < 2 ? pawEdits(lod) : []),
  ];
}
