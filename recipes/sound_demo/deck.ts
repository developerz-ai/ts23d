// The stand's deck: sawn pine boards laid across it with a gap to drain, nailed onto a dark frame that
// stands back under their ends.

import {
  box,
  dmath,
  hex,
  type Lod,
  type Mesh,
  MeshBuilder,
  mappedOnto,
  merge,
  planar,
  type Rng,
  type Vec3,
} from '@developerz.ai/ts23d';
import { asBoard, boardUv, LONG_BOARDS } from '../_lib/wood/long-boards.ts';

/** Height of the deck's top over the ground (m). */
export const T = 0.1;
const [LENGTH, WIDTH] = [1.2, 3.6];
const BOARDS = 24;
/** Between two boards (m). */
export const GAP = 0.004;
const THICK = 0.032;
/** Old pine, silvered by the weather. */
const PINE = hex('#a89d8c');
const FRAME = hex('#2b2620');
const NAIL = hex('#4a4744');
/** Old oil: black where it stands, brown where the wood has drunk it. */
const OIL = hex('#1a1613');
const WIDE = (WIDTH - (BOARDS - 1) * GAP) / BOARDS;

export interface Plank {
  /** Its middle across the stand, m. */
  readonly y: number;
  readonly long: number;
  readonly color: Vec3;
}

/** The deck's planks from one end to the other, each its own shade and nearly its own length. */
export function planksOf(rng: Rng): Plank[] {
  return Array.from({ length: BOARDS }, (_, i) => {
    const tone = rng.range(0.78, 1.1);
    // The first and last give the deck its size; the others were not all sawn to it.
    const short = i === 0 || i === BOARDS - 1 ? 0 : rng.range(0, 0.008);
    return {
      y: -WIDTH / 2 + WIDE / 2 + i * (WIDE + GAP),
      long: LENGTH - short,
      color: [PINE[0] * tone, PINE[1] * tone, PINE[2] * tone * rng.range(0.94, 1.02)],
    };
  });
}

/** Oil in the wood under an engine at `y0` across the stand, in the engine's own space: every plank has
 *  drunk it as far along its grain as it would, black as far as it stood, gone a hand further. */
export function oil(lod: Lod, planks: readonly Plank[], y0: number, rng: Rng): Mesh {
  const across = lod === 0 ? [-1, -0.4, 0.4, 1] : [-1, 1];
  const steps = lod === 2 ? [-1, -0.8, 0.8, 1] : [-1, -0.86, -0.62, 0, 0.62, 0.86, 1];
  /** Where it lies: the pool from the sump, and two drips on the way to the front edge. */
  const pools = [
    { x: 0.18, y: -0.04, rx: 0.52, ry: 0.38, much: 0.96 },
    ...(lod < 2
      ? [
          { x: 0.42, y: -0.52, rx: 0.08, ry: 0.05, much: 0.95 },
          { x: 0.51, y: -0.67, rx: 0.05, ry: 0.035, much: 0.9 },
        ]
      : []),
  ];
  const out: Mesh[] = [];
  planks.forEach((plank, i) => {
    for (const pool of pools) {
      const off = (plank.y - y0 - pool.y) / (pool.ry + WIDE / 2);
      const small = pool.ry < WIDE / 2;
      // A drip falls on one plank.
      if (Math.abs(off) >= 1 || (small && Math.abs(plank.y - y0 - pool.y) > WIDE / 2)) continue;
      const own = pool.rx * (small ? 1 : Math.sqrt(1 - off * off)) * rng.range(0.78, 1.15);
      const x0 = pool.x + rng.range(-0.05, 0.05) * pool.rx;
      const much = pool.much * (small ? 1 : 1 - 0.3 * off * off);
      const b = new MeshBuilder();
      const w = small ? pool.ry * 1.6 : WIDE - 0.008;
      const rows = across.map((c, k) => {
        // Early wood drinks more than late: the ends of the stain are tongues.
        const reach = own * (small ? 1 - 0.75 * c * c : rng.range(0.82, 1.12));
        // Toward the front no further than the plank.
        const front = Math.min(reach, plank.long / 2 - 0.004 - x0);
        const wet = small && Math.abs(c) === 1 ? 0 : 1;
        return steps.map((t) => {
          const x = x0 + (t > 0 ? front : reach) * t;
          const y = plank.y + (c * w) / 2;
          const dark = much * wet * (1 - t * t * t * t * t * t) * (0.92 + 0.08 * (k % 2));
          const uv = boardUv(i, x, (y - plank.y) / WIDE + 0.5, WIDE);
          const color = [0, 1, 2].map(
            (q) => (plank.color[q] ?? 0) + ((OIL[q] ?? 0) - (plank.color[q] ?? 0)) * dark,
          );
          const [r = 0, g = 0, bl = 0] = color;
          return b.vertex({ p: [x, y - y0, 0.001], n: [0, 0, 1], uv, color: [r, g, bl] });
        });
      });
      for (let r = 0; r + 1 < rows.length; r++)
        for (let c = 0; c + 1 < steps.length; c++) {
          const [low = [], high = []] = [rows[r], rows[r + 1]];
          b.quad(low[c] ?? 0, low[c + 1] ?? 0, high[c + 1] ?? 0, high[c] ?? 0);
        }
      out.push(mappedOnto(b.build(), LONG_BOARDS));
    }
  });
  return merge(out);
}

export function deck(lod: Lod, planks: readonly Plank[]): Mesh {
  const wide = WIDE;
  const out: Mesh[] = [
    // A hand's width in from the ends; its top bears the boards and closes the gaps between them.
    box({ size: [LENGTH - 0.05, WIDTH - 0.03, T - THICK], color: FRAME, strip: 'wood_weathered' }),
  ];
  planks.forEach(({ y, long, color }, i) => {
    out.push(
      asBoard(
        box({
          size: [long, wide, THICK],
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
            // Its head alone, driven flush.
            planar({
              points: Array.from({ length: 6 }, (_, k): Vec3 => {
                const t = (k / 6) * 2 * Math.PI;
                return [x + 0.005 * dmath.cos(t), y + dy + 0.005 * dmath.sin(t), T + 0.0006];
              }),
              color: NAIL,
              strip: 'iron',
            }),
          );
  });
  return merge(out);
}
