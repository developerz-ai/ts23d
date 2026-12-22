// The rock the three tiles are cut from: a stack of units (bottom up, hard and soft), dipped,
// folded and faulted by seed. One description drives three things, so they agree: the slope each
// unit stands at under erosion (hard units make cliffs, soft ones ledges), the colour of the bare
// faces, and the cut sides of the block.

import { fbm, gradientNoise2, hex, type Rng } from '@developerz.ai/ts23d';
import type { Geology, Unit } from '../_lib/terrain/strata.ts';

export interface Rock {
  readonly units: readonly [Unit, ...Unit[]];
  /** Rise of the beds per metre along X and Y. */
  readonly dip: readonly [number, number];
  /** Height of the folds, m, and the distance over which they turn, m. */
  readonly fold: readonly [number, number];
  /** One fault: plan point, unit normal of its line, and how far its far side dropped, m. */
  readonly fault: {
    readonly at: readonly [number, number];
    readonly normal: readonly [number, number];
    readonly drop: number;
  };
}

/** Limestone Alps: pale cliffs over marl ledges on dark slate. */
export const LIMESTONE: Rock = {
  units: [
    { thickness: 150, color: hex('#6b6d70'), stand: 1.0 },
    { thickness: 60, color: hex('#8a7a62'), stand: 0.72 },
    { thickness: 105, color: hex('#b7ae9c'), stand: 1.65 },
    { thickness: 48, color: hex('#7f7566'), stand: 0.7 },
    { thickness: 85, color: hex('#a59a86'), stand: 1.35 },
    { thickness: 40, color: hex('#94714e'), stand: 0.78 },
    { thickness: 130, color: hex('#c4bcab'), stand: 1.8 },
    { thickness: 55, color: hex('#8d8574'), stand: 0.8 },
  ],
  dip: [0.05, 0.16],
  fold: [55, 900],
  fault: { at: [-260, 0], normal: [0.94, 0.34], drop: 70 },
};

/** Dolomites: rose-grey towers on red sandstone and dark volcanic beds. */
export const DOLOMITE: Rock = {
  units: [
    { thickness: 120, color: hex('#8a5f4c'), stand: 0.95 },
    { thickness: 50, color: hex('#5f574f'), stand: 0.72 },
    { thickness: 70, color: hex('#a58f78'), stand: 1.1 },
    { thickness: 45, color: hex('#756557'), stand: 0.7 },
    { thickness: 210, color: hex('#c2b1a0'), stand: 2.1 },
    { thickness: 38, color: hex('#9a7a64'), stand: 0.68 },
    { thickness: 150, color: hex('#cbbfb0'), stand: 1.9 },
  ],
  dip: [-0.06, 0.04],
  fold: [30, 1300],
  fault: { at: [380, 0], normal: [0.8, -0.6], drop: -55 },
};

/** Crystalline high range: gneiss and granite, steeply folded with dark amphibolite. */
export const GNEISS: Rock = {
  units: [
    { thickness: 190, color: hex('#85878a'), rock: 'massive', stand: 1.35 },
    { thickness: 70, color: hex('#55585c'), stand: 1.0 },
    { thickness: 120, color: hex('#9b978f'), rock: 'massive', stand: 1.5 },
    { thickness: 55, color: hex('#6d675f'), stand: 0.85 },
    { thickness: 160, color: hex('#a6a19a'), rock: 'massive', stand: 1.6 },
    { thickness: 60, color: hex('#5f6266'), stand: 1.05 },
  ],
  dip: [0.3, -0.12],
  fold: [130, 1000],
  fault: { at: [120, 0], normal: [0.6, 0.8], drop: 90 },
};

/** The stack's foot over the tile, m: far enough down that no contact ends in the block. */
export function stackFoot(rng: Rng, r: Rock): (x: number, y: number) => number {
  const wave = fbm(gradientNoise2(rng.fork('fold')), { scale: r.fold[1], octaves: 2 });
  const { at, normal, drop } = r.fault;
  return (x, y) => {
    const past = (x - at[0]) * normal[0] + (y - at[1]) * normal[1] > 0 ? drop : 0;
    return r.dip[0] * x + r.dip[1] * y + 2 * r.fold[0] * wave(x, y) - past;
  };
}

const SOIL = hex('#6b4f36');
const FILL = hex('#a08f74');

/** The block's geology: `bedrock` is the trough the ice cut under the valley floor. */
export function geology(
  rng: Rng,
  r: Rock,
  base: number,
  bedrock: (x: number, y: number) => number,
): Geology {
  const patch = fbm(gradientNoise2(rng.fork('soil')), { scale: 180, octaves: 2 });
  return {
    base,
    units: r.units,
    foot: stackFoot(rng, r),
    // Deep on gentle ground, a skin on faces. Thicker than life (a metre or two of soil would be
    // under a pixel here), as every geological section draws it.
    soil: (x, y, slope) =>
      3 + 13 * Math.max(0, Math.min(1, (0.95 - slope) / 0.6)) * (1 + 0.5 * patch(x, y)),
    soilColor: SOIL,
    bedrock,
    fillColor: FILL,
  };
}
