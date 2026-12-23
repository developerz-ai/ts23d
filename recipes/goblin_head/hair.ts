// Goblin hair: pale wisps on a warty dome. Sparse stray-strand cards rooted on the skull
// (`bustScalp`): a few long locks combed over the bald dome from the left, a vain goblin's, and two
// tufts behind the ears that stand off it, grey roots to white tips, no two alike (seeded); sparse
// wiry brows (../_lib/face/brows.ts). `WISPS` are the lines they gather on (creases.ts).

import type { Field, SculptEdit, Vec3 } from '@developerz.ai/ts23d';
import { dmath } from '@developerz.ai/ts23d';
import type { BustRecipe } from '../_lib/bust/bust.ts';
import { mix } from '../_lib/bust/hair.ts';
import type { Surface, V } from '../_lib/bust/kit.ts';
import { bustHairFields, type CardHairStyle, hugStyle } from '../_lib/face/hair-cards.ts';
import { C, H, L, SK } from './spec.ts';

/** Wisps: x from the glabella (×H), y (×H), length (×H), lean. */
export const WISPS: ReadonlyArray<readonly [number, number, number, number]> = [
  [-0.3, 0.05, 0.42, 0.2],
  [-0.42, 0.14, 0.36, 0.5],
  [-0.55, 0.08, 0.4, 0.35],
  [-0.62, 0.2, 0.3, 0.7],
  [-0.5, -0.06, 0.34, -0.3],
  [-0.7, -0.12, 0.28, -0.6],
];

/** A wisp's control line: rooted in the scalp, up off the dome, then back. */
export function wispLine(s: Surface, dx: number, dy: number, len: number, lean: number): V[] {
  const root = wispRoot(s, dx, dy);
  const n = s.normal(root);
  return [
    root,
    [
      root[0] + n[0] * len * 0.3 * H,
      root[1] + n[1] * len * 0.3 * H + lean * 0.05 * H,
      root[2] + len * 0.35 * H,
    ],
    [root[0] - len * 0.35 * H, root[1] + lean * 0.18 * H, root[2] + len * 0.55 * H],
    [root[0] - len * 0.8 * H, root[1] + lean * 0.3 * H, root[2] + len * 0.45 * H],
  ];
}

/** Where a wisp is rooted: 6 mm into the scalp under (dx, dy). */
export function wispRoot(s: Surface, dx: number, dy: number): V {
  return s.off([L.gx + dx * H, dy * H, L.crown], -0.006);
}

/** No sculpted hair under the cards: the dome stays bare skin. */
export const hairBaseEdits = (_scalp: Field, _lod: number): SculptEdit[] => [];

/** Card wisps for `cardHair` on the goblin bust `b`: a sparse crown patch and two tufts behind
 *  the ears, thin stray strands standing up and curling back. LOD1 and LOD2 (D589): the same
 *  locks, and the tufts a tenth shorter, lifted at most 0.55 rad and half pressed onto the head
 *  (`hugStyle`): twice as wide and halved in segments, LOD0's 0.75 rad lift stood them off the skull
 *  as 6 cm quills. */
export function goblinCardHair(b: BustRecipe, lod: number): CardHairStyle {
  const style = nearHair(b, lod);
  if (lod === 0) {
    // On the dome, combed back in thin groups; only the tufts behind the ears stand off it.
    const flat = hugStyle(style, { keep: ['comb_over'] });
    return { ...flat, layers: [...flat.layers, ...style.layers.filter((l) => l.name === 'tufts')] };
  }
  const over = hugStyle(style, { keep: ['comb_over'], density: 1.6 });
  const tufts = hugStyle(style, { keep: ['tufts'], lift: 0.55, hug: 0.5, length: 0.9 });
  return { ...over, layers: [...over.layers, ...tufts.layers] };
}

function nearHair(b: BustRecipe, lod: number): CardHairStyle {
  const { skin } = bustHairFields(b, lod);
  // The comb-over's roots: a strip a finger wide along the dome's left, over the ear.
  const strip: Field = (p) =>
    Math.max(
      Math.abs(p[0] - (SK.crown[0] + 0.02 * H)) - 0.2 * H,
      Math.abs(p[1] - 0.3 * H) - 0.045 * H,
      SK.crown[2] - 0.32 * H - p[2],
    );
  // Behind each ear, a hand's width above the mastoid.
  const tuft: Field = (p) =>
    dmath.hypot(
      p[0] - (SK.earBack[0] - 0.035),
      Math.abs(p[1]) - Math.abs(SK.earBack[1]) * 0.8,
      p[2] - (SK.earTop[2] + 0.01),
    ) - 0.028;
  return {
    field: skin,
    bounds: [
      [L.back - 0.03, -0.12, SK.mastoid[2]],
      [L.gx + 0.03, 0.12, SK.crown[2] + 0.03],
    ] as [Vec3, Vec3],
    cell: 0.004,
    // (Across the dome and a little back; the tufts, lower down, straight back.)
    comb: (p: Vec3): Vec3 =>
      p[2] > SK.earTop[2] + 0.05 * H
        ? [-0.3 - 0.5 * Math.max(0, SK.crown[0] - p[0]) * 10, -1, 0]
        : [-1, Math.sign(p[1]) * 0.5, 0.35],
    collide: skin,
    segments: 8,
    color: mix(C.hairRoot, C.hairTip, 0.4),
    // The lock style (D461): the wisps and tufts on its fine stray cells (on its coarse cells,
    // narrowed and doubled, they read as quills), sparse and wiry.
    locks: {},
    layers: [
      {
        name: 'comb_over',
        kind: 'wisp',
        region: strip,
        density: 23000,
        length: (p) => (0.62 + 0.9 * Math.max(0, p[2] - SK.crown[2] + 0.2 * H)) * H,
        width: 0.009,
        lift: 0.03,
        bend: 0.9,
        droop: 0,
        roll: 0.1,
        clump: 2,
        fold: 0,
        hug: 1,
        tone: [0.7, 1.2],
        tint: [1.05, 1.05, 1.12],
      },
      {
        name: 'tufts',
        kind: 'wisp',
        region: tuft,
        density: 5000,
        length: 0.05,
        width: 0.009,
        lift: 0.5,
        bend: 0.6,
        droop: 0.5,
        roll: 1,
        clump: 3,
        fold: 0.3,
        hug: 0.15,
        tone: [0.7, 1.15],
        tint: [1.05, 1.05, 1.12],
      },
    ],
  };
}
