// Mud in the belly fringe. What the feet throw up dries where the coat hangs lowest, behind the elbows,
// along the belly's edge and before the stifles, and glues the hair there into heavy, pointed locks. (With mud
// on the paws alone, an animal that had walked through a thaw came out of it brushed.) The spots are found on
// the animal's own skin, so the same few numbers dress a fox and a bear.

import {
  type Bones,
  type CreatureInfo,
  chainSeed,
  dmath,
  furChains,
  hairFlow,
  type Lod,
  type Mesh,
  type Rng,
  strandCells,
  type Vec3,
} from '@developerz.ai/ts23d';
import { noise3, smooth } from './wild-marks.ts';
import { mix, type WearSpec } from './wild-paint.ts';
import { type GroomLayer, groom } from './wild-parts.ts';

export interface Clots {
  /** Where along the belly, 0 behind the elbow … 1 at the stifle, and on which side (−1 its right). */
  readonly spots: readonly (readonly [along: number, side: 1 | -1, size: number])[];
  /** The dried crust. Wet, at a lock's root and round it, it is less than half as bright. */
  readonly colour: Vec3;
  /** A lock's length, and its width at the root, metres. */
  readonly length: number;
  readonly width: number;
  /** Cards per m² in the middle of a spot at LOD0, five to a lock. */
  readonly density: number;
}

/** A spot on the skin: its middle and how far it spreads, metres. */
export interface Spot {
  readonly at: Vec3;
  readonly radius: number;
}

/** The stretch of belly the fringe hangs from: the x of elbow and stifle, and the height at the withers. */
export interface Fringe {
  readonly height: number;
  readonly elbow: number;
  readonly stifle: number;
}

export function fringeOf({ height, legs }: Pick<Bones, 'height' | 'legs'>): Fringe {
  const joint = (leg: string): number => legs.find((l) => l.name === leg)?.joints[1]?.[0] ?? 0;
  return { height, elbow: joint('fore'), stifle: joint('hind') };
}

/** The middle of each spot: on the lower edge of the trunk, where the skin turns under but is still seen. */
export function clotSpots(body: Mesh, b: Fringe, o: Clots): Spot[] {
  const [elbow, stifle] = [b.elbow - 0.06 * b.height, b.stifle + 0.04 * b.height];
  const { positions: P, normals: N } = body;
  return o.spots.flatMap(([along, side, size]) => {
    const x = elbow + (stifle - elbow) * along;
    let [best, off]: [Vec3 | null, number] = [null, Infinity];
    for (let i = 0; i < P.length; i += 3) {
      const p: Vec3 = [P[i] ?? 0, P[i + 1] ?? 0, P[i + 2] ?? 0];
      if (p[1] * side <= 0 || p[2] < 0.35 * b.height) continue;
      const d = Math.abs((N[i + 2] ?? 0) + 0.55) + (4 * Math.abs(p[0] - x)) / b.height;
      if (d < off) [best, off] = [p, d];
    }
    return best ? [{ at: best, radius: size * b.height }] : [];
  });
}

const near = (spots: readonly Spot[], p: Vec3): number =>
  spots.reduce((k, { at, radius }) => {
    const d = dmath.hypot(p[0] - at[0], p[1] - at[1], (p[2] - at[2]) * 0.7) / radius;
    return Math.max(k, smooth(1, 0.35, d));
  }, 0);

/** The wet fur round the spots, as patches for the animal's wear. */
export const clotPatches = (spots: readonly Spot[], o: Clots): NonNullable<WearSpec['patches']> =>
  spots.map(({ at, radius }) => ({
    at,
    radius: radius * 1.25,
    colour: [o.colour[0] * 0.42, o.colour[1] * 0.4, o.colour[2] * 0.38],
    strength: 0.55,
  }));

/** The glued locks: cards that share a tip, hanging, wet at the root and dried pale at the point. */
export function clotLayer(lod: Lod, spots: readonly Spot[], o: Clots): GroomLayer | null {
  if (lod === 2) return null;
  return {
    name: 'clots',
    density: (p, n) =>
      (lod === 0 ? o.density : o.density / 5) * near(spots, p) * smooth(0.12, -0.3, n[2]),
    length: (p) => o.length * (0.65 + 0.7 * noise3(p[0] / 0.03, p[1] / 0.03, p[2] / 0.03, 97)),
    width: o.width * (lod === 0 ? 1 : 1.7),
    lift: 0.5,
    bend: 0.2,
    droop: 0.85,
    roll: 0.9,
    jitter: 0.12,
    clump: lod === 0 ? 5 : 2,
    fold: lod === 0 ? 1 : 0,
    segments: 2,
    sink: 0.004,
    cells: strandCells('fur_clumps', 'guard'),
    color: (p, skin) => mix(skin, o.colour, 0.6 + 0.4 * near(spots, p)),
    // Wet where it leaves the coat, dried pale at the point.
    tone: [0.4, 1.9],
  };
}

/** The glued locks over a wild animal's painted body, skinned; null on the far mesh. */
export function clotCards(
  body: Mesh,
  info: CreatureInfo,
  lod: Lod,
  rng: Rng,
  spots: readonly Spot[],
  o: Clots,
): Mesh | null {
  const layer = clotLayer(lod, spots, o);
  if (!layer) return null;
  // Heavy with mud they hang; the rest of the coat lies along the body (gravity 0.35).
  const flow = hairFlow(body, chainSeed(furChains(info.bones), { gravity: 1 }));
  return groom(body, flow, [layer], rng, undefined, (m) => info.rig.pieces(m, 'body', [0, 0, 0]));
}
