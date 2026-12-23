// The stand's deck: sawn pine boards laid across it with a gap to drain, nailed onto a dark frame that
// stands back under their ends.

import {
  box,
  hex,
  type Lod,
  lathe,
  type Mesh,
  merge,
  type Rng,
  type Vec3,
} from '@developerz.ai/ts23d';
import { asBoard } from '../_lib/wood/long-boards.ts';

/** Height of the deck's top over the ground (m). */
export const T = 0.1;
const [LENGTH, WIDTH] = [1.2, 3.4];
const BOARDS = 24;
/** Between two boards (m). */
export const GAP = 0.004;
const THICK = 0.032;
/** Old pine, silvered by the weather. */
const PINE = hex('#a89d8c');
const FRAME = hex('#2b2620');
const NAIL = hex('#4a4744');

export function deck(lod: Lod, rng: Rng): Mesh {
  const wide = (WIDTH - (BOARDS - 1) * GAP) / BOARDS;
  const out: Mesh[] = [
    // A hand's width in from the ends; its top bears the boards and closes the gaps between them.
    box({ size: [LENGTH - 0.05, WIDTH - 0.03, T - THICK], color: FRAME, strip: 'wood_weathered' }),
  ];
  for (let i = 0; i < BOARDS; i++) {
    const y = -WIDTH / 2 + wide / 2 + i * (wide + GAP);
    const tone = rng.range(0.78, 1.1);
    // The first and last give the deck its size; the others were not all sawn to it.
    const short = i === 0 || i === BOARDS - 1 ? 0 : rng.range(0, 0.008);
    const color: Vec3 = [PINE[0] * tone, PINE[1] * tone, PINE[2] * tone * rng.range(0.94, 1.02)];
    out.push(
      asBoard(
        box({
          size: [LENGTH - short, wide, THICK],
          at: [0, y, T - THICK],
          color,
          strip: 'wood_weathered',
          // With its underside: it shows from low down, where the board stands out over the frame.
          bevel: lod === 0 ? 0.003 : 0,
        }),
        i,
        wide,
        // Up the edge and over the top: the grain runs along the board on every face but its ends.
        ([x, py, z], [nx]) =>
          Math.abs(nx) > 0.9
            ? [z, (py - y) / wide + 0.5]
            : [x, (py - y) / wide + 0.5 + (Math.abs(py - y) > wide / 2 - 1e-4 ? (T - z) * 2 : 0)],
      ),
    );
    if (lod === 0)
      for (const x of [-0.46, 0.46])
        for (const dy of [-0.036, 0.036])
          out.push(
            // Its side and head: the board covers its other end.
            lathe({
              profile: [
                [0.0045, T - 0.001],
                [0.0045, T + 0.001],
                [0, T + 0.001],
              ],
              segments: 5,
              color: NAIL,
              at: [x, y + dy, 0],
            }),
          );
  }
  return merge(out);
}
