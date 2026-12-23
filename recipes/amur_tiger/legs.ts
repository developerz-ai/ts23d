// Legs (left; the body sculpt mirrors): the bone chains through the real pivots, then the muscle
// masses a big cat is read from. Fore leg: steep scapula, shoulder forward, elbow back and tucked
// against the chest, a heavy vertical forearm (the grappling arm), short pastern sloping forward.
// Hind leg: high hip, stifle forward, long tibia back to the hock, near-vertical metatarsus —
// digitigrade, the hock at ~⅓ of the leg's height. Paws are paws.ts.

import {
  type Field,
  type Mesh,
  merge,
  place,
  type SculptEdit,
  type Vec3,
} from '@developerz.ai/ts23d';
import { smoothstep, spline, v3 } from '../_lib/creature/curve.ts';
import { tubeMesh } from '../_lib/creature/lowpoly.ts';
import { type SkinNode, skin } from '../_lib/creature/skin.ts';
import { type FootSize, farPaw } from './far-paws.ts';
import { C } from './palette.ts';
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
      size: [0.132, 0.076, 0.182],
      rotate: [0, -40, 0],
      blend: 0.07,
    },
    // Hamstrings: the back of the haunch, ischium down to below the stifle.
    {
      shape: 'ellipsoid',
      at: [-0.7, 0.107, 0.66],
      size: [0.114, 0.077, 0.172],
      rotate: [0, 20, 0],
      blend: 0.07,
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

/** Both legs and their paws (left; the sculpt mirrors). */
export function legEdits(lod: number): SculptEdit[] {
  return [
    { group: [...foreLeg(lod), ...hindLeg(lod)], blend: 0.08 },
    ...(lod < 2 ? pawEdits(lod) : []),
  ];
}

/** The mesh with its normals read off its faces as they now lie, round every place; `was` tells the
 *  faces of a tube's side from its flat end. */
function shaded(m: Mesh): Mesh {
  const [P, N] = [m.positions, m.normals];
  const at = (a: Float32Array, i: number): Vec3 => [
    a[i * 3] ?? 0,
    a[i * 3 + 1] ?? 0,
    a[i * 3 + 2] ?? 0,
  ];
  const place = (i: number): string =>
    at(P, i)
      .map((c) => Math.round(c * 1e5))
      .join();
  const round = new Map<string, Vec3[]>();
  for (let t = 0; t < m.indices.length; t += 3) {
    const ids = [0, 1, 2].map((k) => m.indices[t + k] ?? 0) as [number, number, number];
    const [a, b, c] = ids.map((i) => at(P, i)) as [Vec3, Vec3, Vec3];
    const face = v3.cross(v3.sub(b, a), v3.sub(c, a));
    for (const i of ids) round.set(place(i), [...(round.get(place(i)) ?? []), face]);
  }
  const normals = new Float32Array(N);
  for (let i = 0; i < N.length / 3; i++) {
    const was = at(N, i);
    const mine = (round.get(place(i)) ?? []).filter((f) => v3.dot(f, was) > 0.2 * v3.len(f));
    const sum = mine.reduce(v3.add, [0, 0, 0] as Vec3);
    if (v3.len(sum) > 0) normals.set(v3.norm(sum), i * 3);
  }
  return { ...m, normals };
}

/** The part of a far leg above the elbow and stifle drawn in under the trunk's skin: what stood out
 *  of it showed as a cut tube end on the shoulder and hip. */
function underSkin(leg: Mesh, trunk: Field): Mesh {
  const positions = new Float32Array(leg.positions);
  for (let i = 0; i < positions.length; i += 3) {
    const p: [number, number, number] = [
      positions[i] ?? 0,
      positions[i + 1] ?? 0,
      positions[i + 2] ?? 0,
    ];
    const above = smoothstep(f.elbow[2] - 0.02, h.knee[2] + 0.02, p[2]);
    if (above === 0) continue;
    const y = p[1];
    for (let k = 0; k < 30 && trunk(p) > -0.01 && p[1] > 0.03; k++) p[1] -= 0.006;
    positions[i + 1] = y + (p[1] - y) * above;
  }
  return shaded({ ...leg, positions });
}

/** Far LOD: both legs as tubes on the same chains + paw blobs, left and right (the sculpt keeps
 *  only the upper-leg muscles at LOD2; thin limbs would break up at its coarse cell). */
export function legsLowpoly(paint: (p: Vec3, c: Vec3) => Vec3, trunk: Field): Mesh {
  const tube = (nodes: SkinNode[]): Mesh =>
    tubeMesh(
      // The top node (shoulder, hip) tucked inside the trunk: at full width the tube's flat top
      // stood proud of the far body as a pale slab on the shoulder and hip (D480).
      // The last one tapers inside the paw.
      nodes.map((n, i) => ({
        at: n.at,
        r: n.r * (i === 0 ? 0.7 : i === nodes.length - 1 ? 0.8 : 1.12),
      })),
      {
        // Eight sides: six read as a faceted stick beside the sculpted trunk.
        sides: 8,
        colors: nodes.map((n) => paint([n.at[0], n.at[1] + n.r, n.at[2]], C.orange)),
      },
    );
  const paw = (at: Vec3, size: FootSize, chain: SkinNode[]): Mesh[] => {
    const [end, above] = [chain[chain.length - 1], chain[chain.length - 2]];
    const coat = (p: Vec3): Vec3 => paint(p, C.orange);
    return end && above ? [farPaw([at[0] + 0.02, at[1], 0], size, end, above, coat)] : [];
  };
  const [fore, hind] = [foreChain(1), hindChain(1)];
  const grown = merge([
    underSkin(merge([tube(fore), tube(hind)]), trunk),
    ...paw(f.paw, [0.088, 0.075, 0.082], fore),
    ...paw(h.paw, [0.083, 0.066, 0.078], hind),
  ]);
  // One colour per ring painted the leg's white inner face orange (and the far legs, seen
  // from inside, dark): every vertex takes the coat at its own point instead.
  const both = merge([grown, place(grown, { scale: [1, -1, 1] })]);
  const colors = new Float32Array(both.colors);
  for (let i = 0; i < colors.length; i += 3) {
    const p: Vec3 = [
      both.positions[i] ?? 0,
      both.positions[i + 1] ?? 0,
      both.positions[i + 2] ?? 0,
    ];
    // (The paws are painted by their corners already, the gap between the toes darker.)
    if (p[2] > 0.13) colors.set(paint(p, C.orange), i);
  }
  return { ...both, colors };
}
