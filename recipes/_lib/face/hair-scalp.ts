// The scalp's strand-card layers, shared by every bust with combed hair: a dark base of broad cards
// lying flat, the combed locks over it, longer ones over the crown, and a hairline of fine pointed
// locks. All of them lie on the head: hair lifted a few degrees off a skull, card by card, is a halo
// of wire. The outline is broken by the locks' own tips, not by strays.

import type { CardLayer, Field, Vec3 } from '@developerz.ai/ts23d';

export interface ScalpHair {
  /** Where the cap's hair grows (≤ 0), and where only long locks do (default the same). */
  readonly hairline: Field;
  readonly grown?: Field;
  /** Where the crown's longer locks root. */
  readonly crown: Field;
  /** 1 on the forehead and the temples, 0 from the ears back. */
  readonly front: Field;
  /** A lock's length at its root, metres. */
  readonly length: Field;
  /** The hair in front of the ears (./sideburn.ts). */
  readonly burn?: Field;
  /** Head scale. */
  readonly s: number;
  /** Long hair, drawn back: fewer, broader locks. */
  readonly long?: boolean;
  /** The locks' tint over the hair's colour. */
  readonly tint: Vec3;
}

/** `layer` with `more` × its locks where `place` is ≤ 0 and `less` × elsewhere: at a far LOD the few
 *  there are go to where no lock lies further up to cover the cap (behind the front hairline, along
 *  a parting); spread evenly they leave a bare disc there. */
export const gathered = (
  layer: CardLayer,
  place: Field,
  more: number,
  less: number,
): readonly [CardLayer, CardLayer] => [
  {
    ...layer,
    name: `${layer.name}_front`,
    density: layer.density * more,
    region: (p) => Math.max(layer.region(p), place(p)),
  },
  {
    ...layer,
    density: layer.density * less,
    region: (p) => Math.max(layer.region(p), -place(p)),
  },
];

export function scalpLayers(o: ScalpHair): CardLayer[] {
  const { hairline, front, length, s, tint, burn } = o;
  const long = o.long === true;
  const grown = o.grown ?? hairline;
  const k = (p: Vec3): number => Math.min(1, Math.max(0, -hairline(p) / (0.02 * s)));
  return [
    {
      name: 'hair_base',
      // The under layer itself: the lock style's dark mass cells, no under-layer of its own.
      kind: 'mass',
      // (From a finger inside the line in front: its cards are broad and square at the root, and on
      // the line itself they cut a zigzag of torn paper across the forehead.)
      region: (p) => hairline(p) + 0.011 * s * front(p),
      density: long ? 3000 : 3800,
      length: (p) => length(p) * 0.75,
      width: 0.026 * s,
      lift: long ? 0.02 : 0.025,
      bend: 0.9,
      droop: 0.08,
      roll: 0.05,
      fold: 0,
      // The under layer: dark at the root, so the mass has depth under the locks. (Root to tip
      // within a card, not card against card: a spread between neighbours reads as straw.)
      tone: [0.6, 0.85],
      hug: 1,
    },
    {
      name: 'hair_mid',
      kind: 'hair',
      region: (p) => grown(p) + 0.006 * s * front(p),
      density: long ? 3300 : 4200,
      length,
      width: (long ? 0.02 : 0.018) * s,
      // (Laid along the comb, little roll: cards turned every which way off the cap read as
      // chopped straw at portrait distance; lying in one flow they read as combed hair.)
      lift: long ? 0.035 : 0.045,
      bend: 0.85,
      droop: 0.1,
      roll: 0.1,
      fold: 0.55,
      clump: 3,
      tone: [0.62, 1],
      tint,
      hug: 1,
      under: 0,
      fly: 0,
    },
    {
      name: 'hair_top',
      kind: 'hair',
      region: o.crown,
      density: long ? 800 : 1200,
      length: (p) => length(p) * 1.15,
      width: (long ? 0.015 : 0.013) * s,
      lift: 0.05,
      bend: 0.8,
      droop: 0.12,
      roll: 0.14,
      fold: 0.6,
      clump: 2,
      tone: [0.7, 1.08],
      tint,
      // (Hugging the cap: at 0.85 a long top lock rooted where the crown turns down ran on
      // straight and stood out of the temple past the silhouette.)
      hug: 1,
      under: 0,
      // (No lifted flyaways: a top lock's own length, lifted, stood straight out of the temple
      // past the silhouette.)
      fly: 0,
    },
    // The hairline: the hair grows out of the skin, no cap edge.
    {
      name: 'hair_edge',
      // (Pointed locks a few millimetres wide, laid flat: loose single hairs there read as wire,
      // and lifted they stood round the head like a wreath.)
      kind: 'hair',
      region: (p) => Math.max(hairline(p) - 0.002 * s, -hairline(p) - 0.02 * s),
      density: long ? 12000 : 14000,
      length: (p) => (0.024 + 0.012 * k(p)) * s,
      width: 0.009 * s,
      lift: 0.02,
      bend: 0.8,
      droop: 0.05,
      roll: 0.06,
      fold: 0,
      tone: [0.62, 0.95],
      hug: 1,
      under: 0,
      fly: 0,
    },
    // In front of the ears: short pointed locks lying down the cheek, their roots up under the
    // temple's hair.
    ...(burn
      ? [
          {
            name: 'hair_burn',
            kind: 'hair' as const,
            region: (p: Vec3) => Math.max(burn(p), -hairline(p) - 0.01 * s),
            density: 15000,
            length: (p: Vec3) => (0.013 + 0.35 * Math.min(0.02, Math.max(0, -burn(p)))) * s,
            width: 0.0095 * s,
            lift: 0.03,
            bend: 0.9,
            droop: 0,
            roll: 0.05,
            fold: 0,
            tone: [0.6, 0.92] as const,
            hug: 1,
            under: 0,
            fly: 0,
          },
        ]
      : []),
  ];
}
