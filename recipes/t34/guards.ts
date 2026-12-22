// Track guards: the lip along each side plate and the front mudguards as pressed-steel boxes. A
// mudguard is a level shelf carried on from the pannier's edge, closed against the glacis by an
// inner web, with a short nose and a flap hanging on a hinge rod in front of the track (Commons,
// T-34-76 RB5 and RB2). Sheet 1 cm thick at every LOD, so no edge ends in a point.

import {
  box,
  cylinder,
  type Lod,
  type Mesh,
  merge,
  prism,
  translate,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { DECK, glacisX, HULL_HALF, NOSE, PANNIER_Z } from './plan.ts';

const SHEET = 0.01;
/** The web lies on the tub's side (0.92 m), 2.5 cm inside the track. */
const INNER = 0.915;
const OUTER = 1.5;
/** Side view of the shelf's top face, from under the pannier to the hinge, then the flap's foot. */
const LINE: readonly Vec2[] = [
  [glacisX(PANNIER_Z) - 0.15, PANNIER_Z],
  [2.86, PANNIER_Z],
  [3.02, 0.955],
  [3.075, 0.7],
];

/** The mudguard on side `s` (+1 left). */
function mudguard(s: 1 | -1, lod: Lod, color: Vec3): Mesh {
  const mid = (s * (INNER + OUTER)) / 2;
  const across = (profile: Vec2[], y: number, depth: number): Mesh =>
    translate(prism({ profile, depth, plane: 'xz', color }), [0, y, 0]);
  const parts: Mesh[] = [];
  const [start, brow, hinge, foot] = LINE as [Vec2, Vec2, Vec2, Vec2];
  // Far, the shelf falls to its hinge in one run.
  const line = lod === 2 ? [start, hinge, foot] : LINE;
  // Each run of the line as a sheet: its foot sits one sheet below, square to the run.
  line.slice(1).forEach((to, i) => {
    const from = line[i] as Vec2;
    const flap = to === foot;
    const drop: Vec2 = flap ? [-SHEET, 0] : [0, -SHEET];
    parts.push(
      across(
        [from, to, [to[0] + drop[0], to[1] + drop[1]], [from[0] + drop[0], from[1] + drop[1]]],
        mid,
        OUTER - INNER,
      ),
    );
    // A folded hem stiffens the outer edge (the flap has none).
    if (!flap && lod < 2)
      parts.push(
        across(
          [from, to, [to[0], to[1] - 0.028], [from[0], from[1] - 0.028]],
          s * (OUTER - 0.004),
          0.008,
        ),
      );
  });
  // Inner web: fills the wedge between the shelf and the falling glacis.
  parts.push(
    across(
      [
        [glacisX(PANNIER_Z) - 0.02, PANNIER_Z - 0.002],
        ...(lod === 2 ? [] : [[brow[0], brow[1] - 0.002] as Vec2]),
        [hinge[0], hinge[1] - 0.002],
        [hinge[0] + 0.02, 0.86],
        [NOSE[0] - 0.02, NOSE[1] + 0.02],
      ],
      s * (INNER + SHEET / 2),
      SHEET,
    ),
  );
  if (lod < 2)
    // The rod the flap hangs on.
    parts.push(
      cylinder({
        radius: 0.012,
        length: OUTER - INNER,
        segments: lod === 0 ? 8 : 5,
        axis: 'y',
        at: [hinge[0], mid, hinge[1] - 0.004],
        color,
      }),
    );
  return merge(parts);
}

/** Both mudguards, and the narrow lip that runs the length of each side plate's foot. */
export function trackGuards(lod: Lod, color: Vec3): Mesh {
  const parts: Mesh[] = [];
  for (const s of [1, -1] as const) {
    parts.push(mudguard(s, lod, color));
    if (lod === 2) continue;
    // Runs a little way under the shelf's hem: one edge from tail to flap.
    const front = glacisX(PANNIER_Z) - 0.12;
    parts.push(
      box({
        size: [front + HULL_HALF, 0.008, 0.026],
        at: [(front - HULL_HALF) / 2, s * (OUTER - 0.004), PANNIER_Z - 0.024],
        color,
      }),
    );
  }
  return merge(parts);
}

/** The y of the sloped side plate at height z (40° plates: 1.50 m at the pannier, 1.12 at the deck). */
export const sideY = (z: number): number => OUTER - ((z - PANNIER_Z) * 0.38) / (DECK - PANNIER_Z);
