// Limbs as sculpt edits (left side; the body sculpt mirrors): each leg is a bone chain through its
// joints (spline-smoothed skin) plus the muscle masses at its root and the joint knobs (elbow
// point, hock), ending in a foot (creature-feet.ts: paws, soles, hooves, bird toes). At LOD2 the
// thin lower legs would break up at the coarse cell: only the upper arm and thigh are sculpted, and
// creature-far-legs.ts meshes the rest.

import type { Vec3 } from '../core/index.ts';
import type { SculptEdit } from '../primitives/index.ts';
import type { Bones, Limb } from './creature-bones.ts';
import { spline } from './creature-curve.ts';
import { footEdits } from './creature-feet.ts';
import { type SkinNode, skin } from './creature-skin.ts';

/** A limb chain through its joints, radii interpolated, smoothed by a spline. */
export function limbNodes(l: Limb, per: number): SkinNode[] {
  const path = spline(l.joints, per);
  const n = path.length - 1;
  return path.map((at, i) => {
    const t = (i / n) * (l.radii.length - 1);
    const k = Math.floor(t);
    const a = l.radii[Math.min(k, l.radii.length - 1)] ?? 0.05;
    const b = l.radii[Math.min(k + 1, l.radii.length - 1)] ?? a;
    return { at, r: a + (b - a) * (t - k) };
  });
}

/** One leg's sculpt edits, joined among themselves. LOD2: the chain down to the elbow or stifle and
 *  the muscle masses. */
export function legForms(b: Bones, l: Limb, lod: number, hoof: Vec3): SculptEdit[] {
  const r = l.radii[0] ?? 0.05;
  const per = lod === 0 ? 5 : 3;
  const chain = limbNodes(l, per);
  const out: SculptEdit[] = [skin(lod < 2 ? chain : chain.slice(0, per + 1), { blend: r * 0.5 })];
  // Muscles blend wide into the chain; landmarks (`fine`) stay crisp and exist only near.
  for (const m of l.muscles)
    if (lod < 2 || !m.fine)
      out.push({
        shape: 'ellipsoid',
        at: m.at,
        size: m.r,
        blend: m.fine ? r * 0.35 : r * 0.7,
        ...(m.rotate ? { rotate: m.rotate } : {}),
      });
  if (lod < 2) out.push(...footEdits(b, l, lod, hoof));
  return out;
}

/** Every leg's sculpt edits. `coat`, metres of fur, fills the join of leg and trunk, up to half
 *  the leg's radius (more webbed a fox's thigh to its belly): under a winter coat no shoulder stands
 *  out as a ball. */
export function legEdits(b: Bones, lod: number, hoof: Vec3, coat = 0): SculptEdit[] {
  return b.legs.map((l) => {
    const r = l.radii[0] ?? 0.05;
    return { group: legForms(b, l, lod, hoof), blend: r * 0.6 + Math.min(coat, r * 0.5) };
  });
}
