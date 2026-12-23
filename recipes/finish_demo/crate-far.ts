// The crate from far away, and what both its near and its far mesh are made with. Far, relief of two
// centimetres is no relief: the frame is a box in the battens' colour and everything that lies in it or
// on it is a quad a few millimetres further out: three boards and a brace to a side, four boards to the
// lid, the lettering as one bar.

import {
  box,
  dmath,
  hex,
  type Mesh,
  merge,
  planar,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { board } from '../_lib/wood/board.ts';
import { asBoard } from '../_lib/wood/long-boards.ts';
import { sawn } from './sawn.ts';

export const PLANK = hex('#c99755');
export const BATTEN = hex('#977148');
export const STENCIL = hex('#2a2622');
/** A frame without its shadows, a step darker for them. */
const FRAME = hex('#81603c');
/** Share of its box that the lettering covers with ink: the bar is as dark as that. */
const INK = 0.33;

type Face = 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom';
const FACES: readonly Face[] = ['front', 'back', 'left', 'right', 'top', 'bottom'];
/** A decal or a far quad keeps one face: 2 triangles. */
export const only = (face: Face): Face[] => FACES.filter((f) => f !== face);

export type Size = readonly [x: number, y: number, z: number];
/** Width of a batten, how far it stands proud of the boards, m. */
export const [WIDE, PROUD] = [0.06, 0.02];
/** Which board of the pile plank `row` of a side is: no two neighbours are the same. */
export const plankAt = (row: number, side: 1 | -1, turned: boolean): number =>
  row + (side > 0 ? 0 : 4) + (turned ? 8 : 0);

/**
 * The diagonal braces, one to a side. Each is sawn to fit into its frame of
 * battens, corner to corner: as a plain beam its square ends stuck through the posts. `far`: its face
 * alone, cut along the posts.
 */
export function braces([X, Y, Z]: Size, far = false): Mesh[] {
  const half = WIDE * 0.4;
  /** `at`: a point of the face `along` it (towards +X or +Y) and up; `turn`: that runs leftwards. */
  const brace = (long: number, out: Vec3, turn: boolean, at: (along: number) => Vec2): Mesh => {
    const [a, low, high] = [long / 2 - WIDE, WIDE, Z - WIDE];
    const run = dmath.hypot(2 * a, high - low);
    const [cos, sin] = [(2 * a) / run, (high - low) / run];
    /** Its grain runs along it. */
    const no = long > X ? 40 : 41;
    const grained = (m: Mesh): Mesh =>
      sawn(
        asBoard(m, no, 2 * half, (p) => {
          const [u, z] = [out[0] === 0 ? p[0] : p[1], p[2] - Z / 2];
          return [u * cos + z * sin, 0.5 + (z * cos - u * sin) / (2 * half)];
        }),
        no,
      );
    // What the ends of its two long edges stand off the frame's corner, along the foot and up the post.
    const [foot, post] = [(half * run) / (high - low), (half * run) / (2 * a)];
    const corners = (
      [
        [-a + foot, low],
        [a, high - post],
        [a, high],
        [a - foot, high],
        [-a, low + post],
        [-a, low],
      ] as const
    ).map(([u, z]): Vec3 => [...at(u), z]);
    if (far) {
      const slant = (
        [
          [-a, low],
          [a, high - 2 * post],
          [a, high],
          [-a, low + 2 * post],
        ] as const
      ).map(([u, z]): Vec3 => [...at(u), z]);
      const [q0 = out, q1 = out, q2 = out, q3 = out] = slant;
      return grained(planar({ points: turn ? [q1, q0, q3, q2] : slant, color: FRAME }));
    }
    const [p0 = out, p1 = out, p2 = out, p3 = out, p4 = out, p5 = out] = corners;
    const face = turn ? [p1, p0, p5, p4, p3, p2] : [p0, p1, p2, p3, p4, p5];
    const back = (p: Vec3): Vec3 => [p[0] - out[0] * PROUD, p[1] - out[1] * PROUD, p[2]];
    const [f0 = out, f1 = out, , f3 = out, f4 = out] = face;
    const [g3, g4] = turn ? [p4, p3] : [f3, f4];
    const edge = (p: Vec3, q: Vec3): Vec3[] => [q, p, back(p), back(q)];
    return merge(
      [face, edge(f0, f1), edge(g3, g4)].map((points) =>
        grained(planar({ points, color: BATTEN })),
      ),
    );
  };
  return ([-1, 1] as const).flatMap((s) => [
    brace(X, [0, s, 0], s > 0, (u) => [u, (s * Y) / 2]),
    brace(Y, [s, 0, 0], s < 0, (u) => [(s * X) / 2, u]),
  ]);
}

/** The crate at LOD2: 52 triangles. */
export function farCrate(size: Size): Mesh {
  const [X, Y, Z] = size;
  /** Between two layers, m: more than the depth buffer takes for one plane at the switch. */
  const layer = 0.002;
  const [x, y] = [X / 2 - layer, Y / 2 - layer];
  const out: Mesh[] = [
    box({
      size: [X - 4 * layer, Y - 4 * layer, Z - layer],
      color: FRAME,
      strip: 'plain',
      omit: ['bottom'],
    }),
  ];
  let cut = 0;
  const flat = (size: Vec3, at: Vec3, face: Face, color: Vec3 = PLANK): Mesh =>
    board({ size, at, color, omit: only(face) }, cut++);
  // The seams are wider than life, or no pixel would see one: the frame shows through them.
  const seam = 0.01;
  const high = (Z - 2 * WIDE - 2 * seam) / 3;
  for (const s of [-1, 1])
    for (let i = 0; i < 3; i++) {
      const z = WIDE + i * (high + seam);
      out.push(
        flat([layer, Y - 2 * WIDE, high], [s * (x - layer / 2), 0, z], s > 0 ? 'front' : 'back'),
        flat([X - 2 * WIDE, layer, high], [0, s * (y - layer / 2), z], s > 0 ? 'left' : 'right'),
      );
    }
  const lid = [X - 2 * PROUD, Y - 2 * (PROUD + WIDE)] as const;
  const wide = (lid[0] - 3 * seam) / 4;
  for (let i = 0; i < 4; i++)
    out.push(
      flat(
        [wide, lid[1], layer],
        [-lid[0] / 2 + wide / 2 + i * (wide + seam), 0, Z - layer],
        'top',
      ),
    );
  out.push(...braces(size, true));
  out.push(stencilBar(size, 0));
  return merge(out);
}

/** The lettering as one bar as dark as the letters are together, `deep` metres behind the face. */
export function stencilBar([X, Y, Z]: Size, deep: number): Mesh {
  const ink = (c: 0 | 1 | 2): number => PLANK[c] + (STENCIL[c] - PLANK[c]) * INK;
  const [long, tall] = [0.25, 0.051];
  return board(
    {
      size: [long, 0.002, tall],
      at: [-X / 2 + WIDE + 0.02 + long / 2, -(Y / 2 - deep - 0.0005), Z - WIDE - 0.078],
      color: [ink(0), ink(1), ink(2)],
      omit: only('right'),
    },
    1,
  );
}
