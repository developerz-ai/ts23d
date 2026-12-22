// The furred head of each family as numbers off photographs, for the head loft: heights above the
// mouth line ÷ head length (nose → occiput), read along the mouth line of side portraits; widths ÷
// the furred head's width, read off front ones.
//   canid     grey wolf and red fox side portraits (recipes/wolf and recipes/fox READMEs): crown
//             0.47–0.48, eye 0.25–0.33, bridge at the stop 0.24–0.32, chin −0.045; eyes 0.29 of
//             the ruffed width apart, 0.11–0.14 behind the stop
//   ursid     Eurasian brown bear, side and front (Wikimedia Commons "Brown bear (Ursus arctos),
//             Viiksimo" and "Eurasian brown bear … adult female head"): crown 0.5–0.55 with its fur, held level
//             to over the eyes, then the forehead drops 0.1 of the head in a tenth of its length;
//             eye 0.27, bridge 0.26–0.31, chin −0.08, jaw angle −0.17; cheeks the widest part, eyes
//             0.26 of the width apart
//   felid     the tiger's short deep head (recipes/amur_tiger README); practitioner estimate
//   ungulate  the long wedge of a horse's or deer's head, eyes on its sides; estimate
// `face.stop` raises the brow over these, `face.cheek` widens the cheeks, `face.tip` sizes the
// muzzle's end and the nose. The head loft turns the rows into metres (creature-head-block.ts).

import type { HeadPreset } from './creature-spec.ts';

/** One section of the cranium: `t` 0 at the atlas … 1 at the stop. */
export interface SkullRow {
  readonly t: number;
  /** Above the mouth line, ÷ head length. */
  readonly top: number;
  readonly bottom: number;
  /** Half-width ÷ the head's width. */
  readonly half: number;
  /** Narrower at the top, wider at the jaw, by this share of the half-width (default 0). */
  readonly taper?: number;
  /** Share of `face.stop` and `face.cheek` added to `top` and `half` here. */
  readonly stop?: number;
  readonly cheek?: number;
}

export interface HeadProfile {
  readonly skull: readonly SkullRow[];
  /** The bridge halfway down the muzzle, above the mouth line ÷ head length. */
  readonly bridge: number;
  /** Half-width of the muzzle's end, and its top over the mouth, × the tip radius. */
  readonly tipHalf: number;
  readonly tipTop: number;
  /** Underside of the lower jaw at the mouth corner and at the chin, ÷ head length. */
  readonly jaw: readonly [number, number];
  /** Eye centre: behind the stop ÷ head length, off the midline ÷ width, above the mouth ÷ length. */
  readonly eye: readonly [number, number, number];
  /** Eyeball ÷ the one the body mass gives (a bear's eyes are small for its bulk). */
  readonly ball?: number;
}

export const HEAD_PROFILES: Readonly<Record<HeadPreset, HeadProfile>> = {
  canid: {
    skull: [
      { t: -0.14, top: 0.33, bottom: -0.1, half: 0.38 },
      { t: 0.12, top: 0.44, bottom: -0.16, half: 0.45, cheek: 0.3 },
      { t: 0.42, top: 0.455, bottom: -0.16, half: 0.47, cheek: 0.25 },
      { t: 0.7, top: 0.4, bottom: -0.12, half: 0.4, taper: 0.12, stop: 0.12, cheek: 0.05 },
      { t: 0.87, top: 0.345, bottom: -0.065, half: 0.3, taper: 0.28, stop: 0.08 },
      { t: 1, top: 0.285, bottom: -0.03, half: 0.235, taper: 0.28 },
    ],
    bridge: 0.225,
    tipHalf: 0.78,
    tipTop: 1.24,
    jaw: [-0.105, -0.05],
    eye: [0.115, 0.205, 0.285],
  },
  felid: {
    skull: [
      { t: -0.12, top: 0.32, bottom: -0.12, half: 0.38 },
      { t: 0.15, top: 0.44, bottom: -0.19, half: 0.46, cheek: 0.25 },
      { t: 0.45, top: 0.48, bottom: -0.2, half: 0.48, cheek: 0.2 },
      { t: 0.75, top: 0.44, bottom: -0.16, half: 0.41, taper: 0.12, stop: 0.2 },
      { t: 0.9, top: 0.385, bottom: -0.08, half: 0.32, taper: 0.25, stop: 0.15 },
      { t: 1, top: 0.33, bottom: -0.035, half: 0.255, taper: 0.25 },
    ],
    bridge: 0.27,
    tipHalf: 1.55,
    tipTop: 1.75,
    jaw: [-0.15, -0.1],
    eye: [0.1, 0.2, 0.29],
  },
  ursid: {
    skull: [
      { t: -0.12, top: 0.34, bottom: -0.14, half: 0.4 },
      { t: 0.15, top: 0.48, bottom: -0.22, half: 0.5, cheek: 0.25 },
      { t: 0.45, top: 0.487, bottom: -0.235, half: 0.52, cheek: 0.2 },
      { t: 0.74, top: 0.465, bottom: -0.19, half: 0.43, taper: 0.15, stop: 0.08 },
      { t: 0.89, top: 0.405, bottom: -0.11, half: 0.3, taper: 0.28, stop: 0.04 },
      { t: 1, top: 0.31, bottom: -0.045, half: 0.2, taper: 0.25 },
    ],
    bridge: 0.26,
    tipHalf: 0.8,
    tipTop: 1.42,
    jaw: [-0.165, -0.08],
    eye: [0.09, 0.14, 0.275],
    ball: 0.8,
  },
  ungulate: {
    skull: [
      { t: -0.12, top: 0.24, bottom: -0.08, half: 0.34 },
      { t: 0.22, top: 0.33, bottom: -0.15, half: 0.45 },
      { t: 0.6, top: 0.34, bottom: -0.17, half: 0.48 },
      { t: 0.88, top: 0.32, bottom: -0.1, half: 0.43, stop: 0.2 },
      { t: 1, top: 0.29, bottom: -0.035, half: 0.38 },
    ],
    bridge: 0.225,
    tipHalf: 1.15,
    tipTop: 1.3,
    jaw: [-0.12, -0.055],
    eye: [0.07, 0.4, 0.23],
  },
};
