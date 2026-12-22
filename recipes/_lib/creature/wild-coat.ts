// The coat a wild animal grows over its painted body (wolf, fox): a dense layer of short cards, the
// clumped guard locks over it, and the few big locks of the far mesh. Cards are bound with the
// kind's own skinning (`info.rig.pieces`: rigid per card at its root), so the gait and deform gates
// see one animal. `fitted` cuts a layer's cards to the hair they stand for (the bear's and the
// tiger's grooms use it too).

import {
  CREATURE_MATERIALS,
  type CreatureInfo,
  chainSeed,
  defineMaterial,
  furChains,
  hairFlow,
  type Lod,
  type Mesh,
  type Rng,
  strandCells,
  type Vec3,
} from '@developerz.ai/ts23d';
import { type GroomLayer, groom } from './wild-parts.ts';

/** Widest a card may be ÷ its length: the strand atlas's cells are ~11:1, and on a squarer card the
 *  strands squash into a chip (D59). */
export const CARD_ASPECT = 0.5;

/**
 * A layer whose hair changes length, as cards that fit it. What covers the hide is the cards' area,
 * so they are as wide as the long hair of the trunk allows; on the short hair of the legs the same
 * card is a chip, and there it is split down its length into two of half the width. `wide` stretches
 * the cards of a farther LOD, after the cut: it must not turn them into more cards.
 */
export function fitted(z: GroomLayer, wide = 1): GroomLayer[] {
  const { length } = z;
  if (typeof length === 'number') return [{ ...z, width: z.width * wide }];
  const short = (p: Vec3, n: Vec3): boolean => length(p, n) * CARD_ASPECT < z.width;
  return [
    { ...z, width: z.width * wide, density: (p, n) => (short(p, n) ? 0 : z.density(p, n)) },
    {
      ...z,
      name: `${z.name}-short`,
      width: (z.width / 2) * wide,
      sink: Math.min(z.sink ?? SHALLOW, SHALLOW),
      lift: (z.lift ?? 0.35) + 0.06,
      density: (p, n) => (short(p, n) ? 2 * z.density(p, n) : 0),
    },
  ];
}

/** Root depth of the short cards, metres. A card is lifted off the skin by a share of its length, so at
 *  the coat's own 2–3 mm a leg's 11 mm hair lay under the hide for all but its tip. */
const SHALLOW = 0.0006;

type Length = number | ((p: Vec3, n: Vec3) => number);

export interface CoatOptions {
  /** Cards per m² at LOD0 where `where` is 1 (LOD1 grows a sixth, a little wider). */
  readonly density: number;
  /** Card length, metres. */
  readonly length: Length;
  /** Card width at the root on the long hair, metres (`fitted` halves it on the short). */
  readonly width: number;
  /** Quads along a short card (default 2); 1 for hair too short to show a bend: twice the cards at
   *  LOD0 for the same triangles. */
  readonly segments?: 1 | 2;
  /** 0..1 share of the density at a body point (0 = bare: the kind's own cards cover it). */
  readonly where: (p: Vec3, n: Vec3) => number;
  /** Root → tip tone (default [0.9, 1.22]: shadowed roots, lit tips). */
  readonly tone?: readonly [number, number];
  /** A card's colour from its root point and the skin colour there (frost on the topline's
   *  hair, a pale saddle); default the skin's colour. Short cards and guard locks both. */
  readonly color?: (p: Vec3, skin: Vec3) => Vec3;
  /**
   * Clumped guard locks over the same region (LOD0/1): longer cards sharing a tip, curved across
   * their width, lit at the tip. They are what breaks the light between the short cards.
   */
  readonly guard?: {
    readonly density: number;
    readonly length: Length;
    readonly width: number;
    readonly tone?: readonly [number, number];
  };
  /**
   * LOD2: pointed locks where the outline needs its fringe (`farOutline`). The far mesh
   * has no other cards; without this the animal's edge goes smooth at the switch.
   */
  readonly far?: {
    readonly density: number;
    readonly length: number;
    readonly width: number;
    readonly where: (p: Vec3, n: Vec3) => number;
  };
}

/** LOD1's share of the cards, and how much wider each is: the cards are as wide as their hair allows
 *  already, so there is little left to widen. */
const NEAR_FAR = { share: 0.17, wide: 1.3 } as const;

/** The layers of a coat at one LOD: the far locks alone, or guard locks over short cards. */
export function coatLayers(lod: Lod, o: CoatOptions): GroomLayer[] {
  // Lying close: the layer thickens the coat's surface, it must not bristle.
  const close = { lift: 0.24, bend: 0.65, droop: 0.06, roll: 0.5, sink: 0.002 };
  const tone = o.tone ?? [0.9, 1.22];
  if (lod === 2) {
    const { far } = o;
    if (!far) return [];
    return [
      {
        name: 'coat',
        density: (p, n) => far.density * far.where(p, n),
        length: far.length,
        width: far.width,
        // Off the skin enough to stand in the outline, and no paler than the coat: pale tips on the
        // far flank read as chips.
        lift: 0.34,
        bend: 0.45,
        droop: 0.12,
        roll: 0.4,
        sink: 0.004,
        cells: strandCells('fur_clumps', 'guard'),
        tone: [0.8, 0.96],
        segments: 1,
        pointed: true,
      },
    ];
  }
  const share = lod === 0 ? 1 : NEAR_FAR.share;
  const wide = lod === 0 ? 1 : NEAR_FAR.wide;
  const { guard, segments = 2 } = o;
  // One-quad cards come at twice the number, which LOD0 can pay for. LOD1 grows the coat a two-quad one
  // would: with a share of the doubled number it covered three quarters of the fox's hide where the
  // wolf's and the bear's cover half, and most of what one saw of the animal was cards.
  const cards = lod === 0 ? o.density : (o.density * share * segments) / 2;
  const out: GroomLayer[] = [
    {
      ...close,
      name: 'coat',
      density: (p, n) => cards * o.where(p, n),
      length: o.length,
      width: o.width,
      cells: strandCells('fur_clumps', 'fur'),
      tone,
      segments,
      ...(o.color ? { color: o.color } : {}),
    },
  ];
  if (guard)
    out.push({
      name: 'coat-guard',
      density: (p, n) => guard.density * share * o.where(p, n),
      length: guard.length,
      width: guard.width,
      lift: 0.3,
      bend: 0.6,
      droop: 0.12,
      roll: 0.7,
      clump: 4,
      fold: lod === 0 ? 0.6 : 0,
      cells: strandCells('fur_clumps', 'guard'),
      tone: guard.tone ?? [0.8, 1.4],
      sink: 0.003,
      segments: lod === 0 ? 3 : 2,
      ...(o.color ? { color: o.color } : {}),
    });
  return out.flatMap((z) => fitted(z, wide));
}

/** The coat's cards over the painted body (world space), skinned, or null where none grow. */
export function coatCards(
  body: Mesh,
  info: CreatureInfo,
  lod: Lod,
  rng: Rng,
  o: CoatOptions,
): Mesh | null {
  defineMaterial(CREATURE_MATERIALS.fur_clumps);
  const flow = hairFlow(body, chainSeed(furChains(info.bones), { gravity: 0.35 }));
  return groom(body, flow, coatLayers(lod, o), rng, undefined, (m) =>
    info.rig.pieces(m, 'body', [0, 0, 0]),
  );
}
