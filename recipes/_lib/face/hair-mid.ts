// A face bust's hair at LOD1 (hair-strands.ts makes the near style). Every fourth card is left there,
// twice as wide and bent half as often: lifted off the cap as LOD0's are, they stood round a bare
// crown as bent planks. Here they lie on the cap, and most of them root behind the front hairline and
// along the parting, where no lock from further up covers the cap.

import type { CardLayer, Vec3 } from '@developerz.ai/ts23d';
import { type CardHairStyle, hugStyle } from './hair-cards.ts';
import type { HairStyle } from './hair-lines.ts';
import { gathered } from './hair-scalp.ts';
import { PARTING } from './hair-strands.ts';
import type { Stray } from './hair-stray.ts';
import type { FaceHead } from './head.ts';
import { LEFT, MIDLINE } from './landmarks.ts';

/** How many × LOD1's own share of cards a cut gets, and × that where they are gathered. A bearded
 *  head has spent its triangles on the beard. */
const SHARE = {
  short: { all: 1.75, front: 3.2 },
  bearded: { all: 0.93, front: 3.3 },
  long: { all: 1.4, front: 3.8 },
} as const;

/** The near style `near` of the cut `st` on `head`, for LOD1. The beard keeps its lift: laid on
 *  its body it is a smooth bib. */
export function midStyle(head: FaceHead, st: HairStyle, near: CardHairStyle): CardHairStyle {
  const s = head.scale;
  // (A sixth fewer and as much broader: the crown wants the triangles more.)
  const beard = near.layers
    .filter((l) => l.name.startsWith('beard') || l.name === 'moustache')
    // (A built one lies under the moustache's, hair.ts.)
    .map((l) => ({
      ...l,
      density: l.density * (l.name === 'moustache' ? 0.7 : 0.84),
      width: l.width * (l.name === 'moustache' ? 1.5 : 1.18),
    }));
  /** The near style's strays, and what stands more than `off` over the cap where `front` holds: a
   *  wide card left standing by the forehead's turn is a horn on the outline, or a tuft in the air. */
  const flat =
    (off: number, front: (root: Vec3) => boolean): Stray =>
    (p, root) =>
      near.stray?.(p, root) === true || (front(root) && (near.collide?.(p) ?? 0) > off * s);
  const brow = head.map(MIDLINE.glabella)[0] - 0.07 * s;
  if (st.cut === 'crest') {
    // (Shorter, and more of them, where the ridge turns down to the forehead.)
    const ridge = hugStyle(near, { keep: ['crest'], width: 1.5, lift: 0.08 });
    const turn = hugStyle(near, { keep: ['crest'], width: 1.4, lift: 0.03, length: 0.6 });
    const ahead = (p: Vec3): number => brow - 0.02 * s - p[0];
    return {
      ...ridge,
      bare: ahead,
      layers: [
        ...ridge.layers.flatMap((l) => gathered(l, ahead, 0, 0.66).slice(1)),
        ...turn.layers.flatMap((l) => gathered(l, ahead, 2.6, 0).slice(0, 1)),
        ...beard,
      ],
      stray: flat(0.007, (root) => root[0] > brow - 0.02 * s),
    };
  }
  if (st.cut !== 'short' && st.cut !== 'long') return near;
  const { all, front } = SHARE[beard.length > 0 ? 'bearded' : st.cut];
  const locks = hugStyle(near, {
    keep: ['hair_base', 'hair_mid', 'hair_top', 'hair_fall'],
    density: all,
    segments: 6,
  });
  const edge = hugStyle(near, { keep: ['hair_edge'], density: all, width: 1.3, length: 1.4 });
  // (The long fall's mass is a bare tube without its own locks.)
  const tail = hugStyle(near, { keep: ['hair_curtain'], density: 1.6 });
  const sides = hugStyle(near, { keep: ['hair_burn'], length: 1.4 });
  const top = head.map(LEFT.earTop)[2] + 0.05 * s;
  const gather = (p: Vec3): number =>
    Math.min(brow - p[0], Math.max(Math.abs(p[1] - PARTING * s) - 0.012 * s, top - p[2]));
  const layers = locks.layers.flatMap((l): readonly CardLayer[] =>
    l.name === 'hair_base' ? gathered(l, gather, front, 0.9) : [l],
  );
  return {
    ...locks,
    bare: gather,
    laid: { where: (p) => top - 0.02 * s - p[2], top: 0.0065 * s },
    layers: [...layers, ...edge.layers, ...sides.layers, ...tail.layers, ...beard],
    stray: flat(0.014, (root) => root[0] > brow && root[2] > top),
  };
}
