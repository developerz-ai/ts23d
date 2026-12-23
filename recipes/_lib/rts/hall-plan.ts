// The few sizes of the Warden Hall that a scene needs to dress it from afar (rts_faction/far-hall.ts). They
// are the hall's own, from recipes/rts_barracks (plan.ts, roof.ts, walls.ts); metres, hall front +X. The
// scene's test holds what is drawn from them against the hall as it is built, so the two cannot part.

import { dmath, type Vec3 } from '@developerz.ai/ts23d';

const PLINTH = 0.6;
/** Height of one course of blocks. */
const COURSE = 0.5;
const HALF = { x: 5, y: 7 } as const;
const EAVES = PLINTH + 9 * COURSE;

export const HALL_PLAN = {
  /** Half the depth and half the width, to the middle of the walls. */
  half: HALF,
  wall: 0.5,
  plinth: PLINTH,
  course: COURSE,
  eaves: EAVES,
  ridge: EAVES + HALF.y * dmath.tan((26 * Math.PI) / 180),
  /** The gate in the front: half its width, and the top of its opening. */
  gate: { half: 2, top: PLINTH + 7 * COURSE },
  /** Bays on the front and back, and on a side between them. */
  bays: { front: 7, side: 5 },
  window: { wide: 0.8, high: 1.2, foot: PLINTH + 4 * COURSE + 0.05, surround: 0.2 },
  /** The round window: height of its middle, its stone ring and its glass, radii. */
  round: { z: EAVES + 1.25, ring: 0.84, glass: 0.62 },
  /** The two towers on the back corners. */
  tower: { x: -HALF.x, y: HALF.y, r: 1.8, height: 7.2 },
} as const;

/** The hall's framing timber, and the lamplight behind its panes. */
export const HALL_TIMBER: Vec3 = [0.3, 0.19, 0.1];
export const HALL_LAMPLIGHT: Vec3 = [0.62, 0.3, 0.06];
