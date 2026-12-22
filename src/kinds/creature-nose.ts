// The nose leather of a mammal, head-local: a pad half as wide as the muzzle's end, wider at the
// top than at the bottom, its face upright and set under the bridge line; two comma nostrils that
// open forward and run out to the pad's sides; the philtrum down to the lip. A ball as wide as the
// muzzle (what the kind had) reads as a clown's from any distance.

import type { Vec3 } from '../core/index.ts';
import type { SculptEdit } from '../primitives/index.ts';
import type { Block } from './creature-head-block.ts';

export interface NosePad {
  /** Centre of the pad and its half-sizes [along, across, up], metres. */
  readonly at: Vec3;
  readonly size: Vec3;
}

/** The pad's place: under the end of the bridge, its front the front of the head. */
export function nosePad(l: Block): NosePad {
  const { L, rt, zm } = l;
  const top = zm + (l.profile?.tipTop ?? 1.3) * rt;
  const size: Vec3 = [0.36 * rt, 0.5 * rt, 0.42 * rt];
  return { at: [L - size[0], 0, top - size[2] * 0.86], size };
}

/** Pad, leather paint, nostrils and philtrum; `res` is the sculpt cell, `fine` LOD0. */
export function noseEdits(l: Block, colour: Vec3, res: number, fine: boolean): SculptEdit[] {
  const { rt, zm } = l;
  const { at, size } = nosePad(l);
  const [a, b, c] = size;
  const p = (x: number, y: number, z: number): Vec3 => [at[0] + x * a, y * b, at[2] + z * c];
  // Broad above, narrowing to the lip: an upper block and the smaller wedge under it.
  const pad = (grow: number) => [
    {
      shape: 'superellipsoid' as const,
      at: p(0, 0, 0.18),
      size: [a * grow, b * grow, c * 0.82 * grow] as Vec3,
      power: 2.8,
    },
    {
      shape: 'ellipsoid' as const,
      at: p(-0.05, 0, -0.45),
      size: [a * 0.95 * grow, b * 0.62 * grow, c * 0.6 * grow] as Vec3,
      blend: 0.2 * c,
    },
  ];
  const out: SculptEdit[] = [
    { group: pad(1), blend: 0.1 * rt, kernel: 'cubic' },
    // Leather only on the pad, its edge crisp against the short fur.
    ...pad(1.07).map(
      (e): SculptEdit => ({
        ...e,
        op: 'paint',
        blend: Math.max(0.03 * rt, res * 0.3),
        color: colour,
      }),
    ),
  ];
  if (!fine) return out;
  // Black inside: the hole is read by its colour more than by its depth.
  const hole: Vec3 = [colour[0] * 0.25, colour[1] * 0.25, colour[2] * 0.25];
  const thin = Math.max(0.05 * rt, res * 0.35);
  out.push(
    {
      shape: 'ellipsoid',
      at: p(0.98, 0.5, 0.12),
      size: [a * 0.42, Math.max(b * 0.2, res * 0.5), Math.max(c * 0.26, res * 0.5)],
      rotate: [18, 0, 24],
      op: 'subtract',
      blend: 0.03 * rt,
      color: hole,
    },
    // The slit from the nostril round the pad's side.
    {
      shape: 'capsule',
      at: p(0.78, 0.66, 0.02),
      to: p(0.05, 1.04, -0.2),
      size: thin,
      op: 'subtract',
      blend: thin * 0.5,
      color: hole,
    },
    // Philtrum: down the middle of the pad's lower half to the lip.
    {
      shape: 'capsule',
      at: p(1.02, 0, -0.1),
      to: [at[0] + 0.55 * a, 0, zm + 0.05 * rt],
      size: thin * 0.8,
      op: 'subtract',
      blend: thin * 0.6,
      color: hole,
    },
  );
  return out;
}
