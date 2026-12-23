// The head's masses before its features, head-local (origin at the atlas, +X along the skull, Z
// up, left = +Y). An animal of a known family gets a loft through its measured sections
// (creature-head-profiles.ts): the crown, the steep plane of the stop, a flat-bridged, upright
// muzzle over a separate lower jaw, and the cheekbone running back from under the eye. Any other
// creature keeps the generic wedge of balls and cones. `seatEye` finds the socket on either.

import type { Vec3 } from '../core/index.ts';
import { type SculptEdit, sculptField } from '../primitives/index.ts';
import { v3 } from './creature-curve.ts';
import { type HeadStation, headLoft, sectionAt } from './creature-head-loft.ts';
import type { HeadProfile } from './creature-head-profiles.ts';
import { blob, skin } from './creature-skin.ts';

export interface Block {
  readonly L: number;
  readonly W: number;
  readonly H: number;
  /** Cranial length (head minus muzzle). */
  readonly lc: number;
  /** Muzzle tip radius and centre height. */
  readonly rt: number;
  readonly zt: number;
  /** Lip line height. */
  readonly zm: number;
  /** Forehead rise over the bridge ÷ H, cheek fur past the cheekbones ÷ W (head presets). */
  readonly stop: number;
  readonly cheek: number;
  /** The family's measured head, or null for the generic wedge. */
  readonly profile: HeadProfile | null;
}

/** The loft's sections of a measured head: the skull and upper muzzle down to the lip. */
export function headStations(l: Block, q: HeadProfile): HeadStation[] {
  const { L, W, lc, rt, zm } = l;
  const skull = q.skull.map((r): HeadStation => {
    const front = Math.max(0, r.t);
    return {
      x: r.t * lc,
      top: zm + (r.top + (r.stop ?? 0) * l.stop) * L,
      bottom: zm + r.bottom * L,
      half: (r.half + (r.cheek ?? 0) * l.cheek) * W,
      square: 0.1 + 0.3 * front * front,
      taper: r.taper ?? 0,
    };
  });
  const base = skull[skull.length - 1]?.half ?? 0.25 * W;
  const tip: HeadStation = {
    // (On a short, wide muzzle the tip is longer than half of it: the nose stays the last section.)
    x: Math.max(L - rt * 0.3, lc + 0.75 * (L - lc)),
    top: zm + q.tipTop * rt,
    bottom: zm - 0.12 * rt,
    half: q.tipHalf * rt,
    square: 0.6,
    taper: 0.2,
  };
  const mid: HeadStation = {
    x: lc + 0.5 * (L - lc),
    top: zm + q.bridge * L,
    bottom: zm - 0.02 * L,
    half: 0.46 * base + 0.54 * tip.half,
    square: 0.55,
    taper: 0.18,
  };
  return [...skull, mid, tip];
}

/** The lower jaw of a measured head: under the lip, a little inside the flews, to the chin. */
export function jawStations(l: Block, q: HeadProfile): HeadStation[] {
  const { L, lc, rt, zm } = l;
  const upper = sectionAt(headStations(l, q));
  const at = (x: number, bottom: number, inset: number, top = 0.1 * rt): HeadStation => ({
    x,
    top: zm + top,
    bottom: zm + bottom * L,
    half: upper(x)[2] * inset,
    square: 0.45,
    taper: -0.22,
  });
  const [corner, chin] = q.jaw;
  return [
    at(0.5 * lc, corner * 0.9, 0.6),
    at(0.8 * lc, corner, 0.68),
    at(lc, corner * 0.9 + chin * 0.1, 0.76),
    at(lc + 0.5 * (L - lc), 0.4 * corner + 0.6 * chin, 0.76),
    // (On the shortest muzzles the tip is longer than half of it: the chin stays the last section.)
    at(Math.max(L - 0.62 * rt, lc + 0.6 * (L - lc)), chin, 0.68),
  ];
}

export function blockOut(l: Block, coarse = false): SculptEdit[] {
  const q = l.profile;
  if (!q) return wedge(l);
  const { L, W, lc, zm } = l;
  const loft = headLoft(headStations(l, q), 0.45 * l.rt);
  if (coarse) return [loft];
  const eye = eyeGuess(l, q);
  return [
    loft,
    // Zygomatic arch: the cheekbone, from under the eye back toward the ear.
    {
      shape: 'roundCone',
      at: [eye[0] - 0.01 * L, eye[1] + 0.06 * W, eye[2] - 0.1 * L],
      to: [0.34 * lc, 0.45 * W, zm + 0.19 * L],
      size: [0.012 * L, 0.035 * L],
      blend: 0.07 * L,
      kernel: 'cubic',
    },
  ];
}

/** The tightest blend of the generic head, metres, and the most of its length it may be: on a goblin's
 *  14 cm the stop of the muzzle and the cheekbones were creases to the seam gate, which knows no small
 *  heads, and on 2 cm the whole head would swell. */
const SOFT = { least: 0.018, share: 0.125 } as const;

/** The generic head: braincase, occiput, cheekbones and the muzzle as one tapering skin. */
function wedge(l: Block): SculptEdit[] {
  const { L, W, H, lc, rt, zt } = l;
  const rs = Math.max(Math.min(0.34 * W, 0.36 * H), rt * 1.25);
  const soft = (share: number): number => Math.max(share * L, Math.min(SOFT.least, SOFT.share * L));
  return [
    blob([0.5 * lc, 0, 0.08 * H], [0.55 * lc, 0.5 * W, 0.48 * H], 0),
    blob([0.14 * lc, 0, 0.02 * H], [0.34 * lc, 0.4 * W, 0.4 * H], soft(0.1)),
    blob([0.78 * lc, 0.3 * W, -0.1 * H], [0.28 * lc, 0.2 * W, 0.24 * H], soft(0.12)),
    // Muzzle: from under the stop to the nose, the bridge lifted mid-way.
    skin(
      [
        { at: [0.82 * lc, 0, -0.04 * H], r: rs },
        { at: [lc + 0.45 * (L - lc - rt), 0, zt + 0.25 * (rs - rt)], r: (rs + rt) / 2 },
        { at: [L - rt, 0, zt], r: rt },
      ],
      { blend: soft(0.08) },
    ),
  ];
}

/** Where a measured head carries its eye: on the plane that turns from the cheek to the muzzle. */
export function eyeGuess(l: Block, q: HeadProfile, turned = 0): Vec3 {
  const [behind, off, up] = q.eye;
  return [l.lc - behind * l.L, off * l.W * (1 - 0.5 * turned), l.zm + up * l.L];
}

/** Seats the eye on the block-out: probe along −X at the eye's (y, z) to the skin, then along
 *  the aperture normal `n` back onto it, and sink 0.62 r behind the surface along `n`. A measured
 *  head says how far back its eye sits, so there only the second probe runs. */
export function seatEye(l: Block, guess: Vec3, r: number, n: Vec3): Vec3 {
  const f = sculptField(blockOut(l), { color: [1, 1, 1] }).field;
  let x = guess[0];
  if (!l.profile) {
    // (Within the 2 L the probe can walk: from 10 cm off, a songbird's never reached its head.)
    x = l.L + Math.min(0.1, l.L);
    for (let i = 0; i < 2000 && f([x, guess[1], guess[2]]) > 0; i++) x -= l.L / 1000;
  }
  let p = v3.add([x, guess[1], guess[2]], v3.mul(n, r * 3));
  if (l.profile) {
    // Outward first: the guess may lie inside the skull.
    p = [x, guess[1], guess[2]];
    for (let i = 0; i < 600 && f(p) < 0; i++) p = v3.add(p, v3.mul(n, l.L / 1000));
  }
  for (let i = 0; i < 2000 && f(p) > 0; i++) p = v3.sub(p, v3.mul(n, l.L / 1000));
  return v3.sub(p, v3.mul(n, r * 0.62));
}
