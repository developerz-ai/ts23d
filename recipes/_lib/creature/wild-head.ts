// The velvet of a mammal's face (`Wild.groom` head layers, head-local: +X to the nose, origin at the
// atlas): short cards over the skull, muzzle and ears, so the face between the kind's sparse guard
// hairs reads as fur and not as painted plastic. Wolf and fox share it; the bear grooms its own.

import {
  type CreatureInfo,
  dmath,
  headComb,
  isBareSkin,
  type Lod,
  onEar,
  strandCells,
  type Vec3,
} from '@developerz.ai/ts23d';
import { type EarFur, earFur } from './wild-ears.ts';
import { grizzle, smooth } from './wild-paint.ts';
import type { GroomLayer } from './wild-parts.ts';

export interface FaceFur {
  /** Cards per m² of face at LOD0; LOD1 grows `MID` of them. */
  readonly density: number;
  /** Card length on the muzzle and over the crown, metres. */
  readonly length: readonly [number, number];
  /** Card width, metres. */
  readonly width: number;
  /** LOD1's share of the cards (default `MID`'s): a small head has fewer to begin with. */
  readonly mid?: number;
  /** How far each hair's value strays from the skin under it (default 0.22, ± share). */
  readonly grizzle?: number;
  /** The hair in its ears (wild-ears.ts). */
  readonly ears?: EarFur;
}

/** LOD1's share of the cards, how much wider and longer each is, one quad to a card: some three hundred on a wolf.
 *  (With none the head was a smooth clay skull before a shaggy neck.) */
const MID = { share: 0.26, wide: 2, long: 1.25 } as const;

/**
 * Two layers off the kind's bare skin (nose leather, eye rims, lips): the velvet itself, combed back
 * from the nose and out over the cheeks so the hair's lie draws the face's planes, and longer
 * grizzled locks over the forehead, crown and cheeks. The ears wear the kind's own nap.
 */
export function faceFur(
  info: CreatureInfo,
  lod: Lod,
  o: FaceFur,
): { head: GroomLayer[]; comb: (p: Vec3) => Vec3 } {
  const l = info.head;
  const bare = (p: Vec3): boolean => isBareSkin(info.bare, p);
  const comb = (p: Vec3): Vec3 =>
    headComb(info.bare, p, [-1, Math.sign(p[1]) * (0.35 + 0.25 * crownward(p)), -0.1]);
  // LOD1's cards are as long as the eye is wide: rooted on its dark lids one lay over the brow as a black dash.
  const { centre, r } = l.eye;
  const open = (p: Vec3): number => {
    const off = dmath.hypot(p[0] - centre[0], Math.abs(p[1]) - centre[1], p[2] - centre[2]);
    return lod === 0 ? 1 : smooth(2 * r, 2.8 * r, off);
  };
  /** 0 on the muzzle … 1 behind the eyes. */
  const crownward = (p: Vec3): number => smooth(l.lc * 1.05, l.lc * 0.55, p[0]);
  if (lod === 2) return { head: [], comb };
  const mid = lod === 1 ? { ...MID, share: o.mid ?? MID.share } : { share: 1, wide: 1, long: 1 };
  const [muzzle, crown] = [o.length[0] * mid.long, o.length[1] * mid.long];
  const density = o.density * mid.share;
  const width = o.width * mid.wide;
  const grain = grizzle(o.grizzle ?? 0.22);
  const velvet = {
    width,
    bend: 0.6,
    droop: 0.02,
    cells: strandCells('fur_clumps', 'fur'),
    sink: 0.0015,
    segments: lod === 0 ? 2 : 1,
    // The muzzle's fur is short, pale and close: at the crown's lit tips its hairs stood on the cream
    // as white dashes.
    color: (p: Vec3, skin: Vec3): Vec3 => {
      const k = 0.86 + 0.14 * crownward(p);
      return grain(p, [skin[0] * k, skin[1] * k, skin[2] * k]);
    },
  };
  return {
    head: [
      {
        ...velvet,
        name: 'face-velvet',
        density: (p) => (bare(p) ? 0 : density * open(p) * (1 - onEar(info.bare, p))),
        length: (p) => muzzle + (crown - muzzle) * crownward(p),
        lift: 0.42,
        roll: 0.4,
        // Lit tips on roots at the skin's own value: a dark root shows its square end as a chip.
        tone: [0.9, 1.4],
      },
      {
        ...velvet,
        name: 'face-locks',
        density: (p) =>
          bare(p) ? 0 : 0.35 * density * open(p) * crownward(p) * (1 - onEar(info.bare, p)),
        length: () => crown * 1.35,
        width: width * 1.3,
        lift: 0.36,
        roll: 0.7,
        clump: 3,
        cells: strandCells('fur_clumps', 'guard'),
        tone: [0.9, 1.45],
      },
      ...(o.ears ? earFur(info, lod, o.ears) : []),
    ],
    comb,
  };
}
