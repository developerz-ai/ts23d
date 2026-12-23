// The sound demo's pine crate: battened, planks over a dark core, mud splashed up its lowest boards. Its
// frame and its boards' seams survive at LOD2. Origin = base centre.

import {
  type BoxOptions,
  box,
  cylinder,
  hex,
  type Lod,
  type Mesh,
  merge,
} from '@developerz.ai/ts23d';
import { stainOn, wallOf } from '../_lib/finish/stains.ts';
import { board } from '../_lib/wood/board.ts';
import { boardUv, LONG_BOARDS } from '../_lib/wood/long-boards.ts';
import { threeBoards } from './boards.ts';

const MUD = hex('#4a3a28');
const IRON = hex('#2c2b29');
const PINE = hex('#d7ad78');
const BATTEN = hex('#a68159');
/** Far battens a shade deeper: at LOD2 the frame is flat quads, so value alone carries it. */
const BATTEN_FAR = hex('#6d5035');
const CORE = hex('#2e2216');

type Face = NonNullable<BoxOptions['omit']>[number];
const FACES: readonly Face[] = ['front', 'back', 'left', 'right', 'top', 'bottom'];
/** A flat batten keeps only its outward face: 2 triangles. */
const only = (face: Face): Face[] => FACES.filter((f) => f !== face);

/** The crate's battens: how wide, and how far the planks lie inside of them; and the planks' thickness, m. */
const [WIDE, PROUD, PLANK] = [0.05, 0.02, 0.018];
/** Height of one of its three planks to a side. */
const boardOf = (H: number): number => (H - PLANK - 2 * 0.004) / 3;
/** Which board of the pile plank `row` of a side is: no two neighbours are the same. */
const plankAt = (row: number, side: number, turned: boolean): number =>
  row + (side > 0 ? 0 : 4) + (turned ? 8 : 0);
/** How high damp and mud climb across a side, m: over the bottom batten, and no two the same. */
export const MUD_TOPS = [0.18, 0.125, 0.155, 0.105, 0.145, 0.115, 0.17] as const;

/** The weathered `crate` with mud splashed up its lowest planks, in the colour those have by then. */
export function muddied(
  crate: Mesh,
  [L, W, H]: readonly [number, number, number],
  lod: 0 | 1,
): Mesh {
  const tops = lod === 0 ? MUD_TOPS : [0.18, 0.12, 0.17];
  const faces = [false, true].flatMap((turned) => {
    const [deep, wide] = turned ? [W, L] : [L, W];
    const w = wide - 2 * WIDE;
    return ([1, -1] as const).map((side) => ({
      ...wallOf({ x: deep / 2 - PROUD + 0.001, side, w, h: boardOf(H), turned }, LONG_BOARDS, PINE),
      // The grain of the plank beneath.
      uv: (a: number, z: number) =>
        boardUv(
          plankAt(0, side, turned),
          turned ? -a * side : a * side,
          z / boardOf(H),
          boardOf(H),
        ),
    }));
  });
  const wide = [W, W, L, L];
  return merge([
    crate,
    ...faces.map((f, i) => stainOn(crate, f, (wide[i] ?? L) - 2 * WIDE, tops, MUD, WIDE - 0.004)),
  ]);
}

/** Battened crate L × W × H: plank faces over a dark core, edge battens, nail heads (LOD0). */
export function crateMesh(lod: Lod, [L, W, H]: readonly [number, number, number]): Mesh {
  const [b, bt, t] = [WIDE, PROUD, PLANK];
  let cut = 20;
  const bat = (size: [number, number, number], at: [number, number, number]): Mesh =>
    board(
      { size, at, color: lod === 2 ? BATTEN_FAR : BATTEN, bevel: lod === 0 ? 0.003 : 0 },
      cut++,
    );
  const corners: Mesh[] = [];
  for (const sx of [-1, 1])
    for (const sy of [-1, 1])
      corners.push(bat([b, b, H], [(sx * (L - b)) / 2, (sy * (W - b)) / 2, 0]));
  // LOD2: three painted boards to a side and on the lid, the four corner battens, and top and bottom
  // battens as flat quads a shade darker, so frame and seams still read.
  if (lod === 2) {
    const [x, y] = [L / 2 - bt, W / 2 - bt];
    const strips: Mesh[] = [
      threeBoards(
        [
          [x, -y, H],
          [x, y, H],
          [-x, y, H],
          [-x, -y, H],
        ],
        [0, 0, 1],
        W,
        L / 3,
        PINE,
      ),
    ];
    for (const s of [1, -1] as const) {
      const [fx, fy] = [s * x, s * y];
      strips.push(
        threeBoards(
          [
            [fx, -fy, 0],
            [fx, fy, 0],
            [fx, fy, H],
            [fx, -fy, H],
          ],
          [s, 0, 0],
          W,
          H / 3,
          PINE,
        ),
        threeBoards(
          [
            [fx, fy, 0],
            [-fx, fy, 0],
            [-fx, fy, H],
            [fx, fy, H],
          ],
          [0, s, 0],
          L,
          H / 3,
          PINE,
        ),
      );
    }
    for (const z of [0, H - b])
      for (const s of [-1, 1]) {
        strips.push(
          box({
            size: [0.002, W - 2 * b, b],
            at: [s * (L / 2 - bt + 0.001), 0, z],
            color: BATTEN_FAR,
            strip: 'plain',
            omit: only(s > 0 ? 'front' : 'back'),
          }),
          box({
            size: [L - 2 * b, 0.002, b],
            at: [0, s * (W / 2 - bt + 0.001), z],
            color: BATTEN_FAR,
            strip: 'plain',
            omit: only(s > 0 ? 'left' : 'right'),
          }),
        );
      }
    return merge([...corners, ...strips]);
  }
  const out: Mesh[] = [
    box({ size: [L - 2 * (bt + t), W - 2 * (bt + t), H - t], color: CORE, strip: 'plain' }),
    ...corners,
  ];
  // Plank faces: three a side, 4 mm seams over the dark core.
  const ph = boardOf(H);
  for (let i = 0; i < 3; i++) {
    const z = i * (ph + 0.004);
    for (const s of [-1, 1])
      out.push(
        board(
          { size: [t, W - 2 * b, ph], at: [s * (L / 2 - bt - t / 2), 0, z], color: PINE },
          plankAt(i, s, false),
        ),
        board(
          { size: [L - 2 * b, t, ph], at: [0, s * (W / 2 - bt - t / 2), z], color: PINE },
          plankAt(i, s, true),
        ),
      );
  }
  // Lid: three boards across the full top.
  const lw = (L - 2 * 0.004) / 3;
  for (let i = 0; i < 3; i++)
    out.push(
      board(
        {
          size: [lw, W - 2 * bt, t],
          at: [-L / 2 + lw / 2 + i * (lw + 0.004), 0, H - t],
          color: PINE,
        },
        16 + i,
      ),
    );
  // Top and bottom battens on every face.
  for (const z of [0, H - t - b])
    for (const s of [-1, 1]) {
      out.push(bat([bt, W - 2 * b, b], [s * (L / 2 - bt / 2), 0, z]));
      out.push(bat([L - 2 * b, bt, b], [0, s * (W / 2 - bt / 2), z]));
    }
  if (lod === 0)
    for (const z of [b / 2, H - t - b / 2])
      for (const s of [-1, 1])
        for (const e of [-1, 1]) {
          const nail = (at: [number, number, number], axis: 'x' | 'y'): Mesh =>
            cylinder({ radius: 0.005, length: 0.004, segments: 4, color: IRON, at, axis });
          out.push(nail([s * (L / 2 + 0.001), e * (W / 2 - b - 0.03), z], 'x'));
          out.push(nail([e * (L / 2 - b - 0.03), s * (W / 2 + 0.001), z], 'y'));
        }
  return merge(out);
}
