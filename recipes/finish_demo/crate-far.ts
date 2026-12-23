// The crate from far away, and what both its near and its far mesh are made with. Far, relief of two
// centimetres is no relief: the frame is a box in the battens' colour and everything that lies in it or
// on it is a quad a few millimetres further out: three boards and a brace to a side, four boards to the
// lid, the lettering as one bar.

import { beam, box, hex, type Mesh, merge, type Vec3 } from '@developerz.ai/ts23d';

export const PLANK = hex('#a8783f');
export const BATTEN = hex('#7d5a34');
export const STENCIL = hex('#2a2622');
/** A frame without its shadows, a step darker for them. */
const FRAME = hex('#6b4c2b');
/** Share of its box that the lettering covers with ink: the bar is as dark as that. */
const INK = 0.33;

type Face = 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom';
const FACES: readonly Face[] = ['front', 'back', 'left', 'right', 'top', 'bottom'];
/** A decal or a far quad keeps one face: 2 triangles. */
export const only = (face: Face): Face[] => FACES.filter((f) => f !== face);

export type Size = readonly [x: number, y: number, z: number];
/** Width of a batten, how far it stands proud of the boards, m. */
export const [WIDE, PROUD] = [0.06, 0.02];

/** The diagonal braces, one to a side, and the way each side looks. */
export function braces([X, Y, Z]: Size): { readonly out: Vec3; readonly mesh: Mesh }[] {
  const brace = (from: Vec3, to: Vec3, out: Vec3): { out: Vec3; mesh: Mesh } => ({
    out,
    mesh: beam({
      from,
      to,
      width: WIDE * 0.8,
      height: PROUD,
      up: out,
      color: BATTEN,
      strip: 'wood',
    }),
  });
  return [-1, 1].flatMap((s) => {
    const [x, y] = [s * (X / 2 - PROUD / 2), s * (Y / 2 - PROUD / 2)];
    return [
      brace([-(X / 2 - WIDE), y, WIDE], [X / 2 - WIDE, y, Z - WIDE], [0, s, 0]),
      brace([x, -(Y / 2 - WIDE), WIDE], [x, Y / 2 - WIDE, Z - WIDE], [s, 0, 0]),
    ];
  });
}

/** The faces of `m` that look along `out`, in one colour. */
function faces(m: Mesh, out: Vec3, color: Vec3): Mesh {
  const indices: number[] = [];
  for (let t = 0; t < m.indices.length; t += 3) {
    const v = (m.indices[t] ?? 0) * 3;
    const n = [m.normals[v] ?? 0, m.normals[v + 1] ?? 0, m.normals[v + 2] ?? 0] as const;
    if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] > 0.9)
      indices.push(...m.indices.slice(t, t + 3));
  }
  return {
    ...m,
    colors: m.colors.map((_, i) => color[i % 3] ?? 0),
    indices: Uint32Array.from(indices),
  };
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
      strip: 'wood',
      omit: ['bottom'],
    }),
  ];
  const board = (dims: Vec3, at: Vec3, face: Face, color: Vec3 = PLANK): Mesh =>
    box({ size: dims, at, color, strip: 'wood', omit: only(face) });
  // The seams are wider than life, or no pixel would see one: the frame shows through them.
  const seam = 0.01;
  const high = (Z - 2 * WIDE - 2 * seam) / 3;
  for (const s of [-1, 1])
    for (let i = 0; i < 3; i++) {
      const z = WIDE + i * (high + seam);
      out.push(
        board([layer, Y - 2 * WIDE, high], [s * (x - layer / 2), 0, z], s > 0 ? 'front' : 'back'),
        board([X - 2 * WIDE, layer, high], [0, s * (y - layer / 2), z], s > 0 ? 'left' : 'right'),
      );
    }
  const lid = [X - 2 * PROUD, Y - 2 * (PROUD + WIDE)] as const;
  const wide = (lid[0] - 3 * seam) / 4;
  for (let i = 0; i < 4; i++)
    out.push(
      board(
        [wide, lid[1], layer],
        [-lid[0] / 2 + wide / 2 + i * (wide + seam), 0, Z - layer],
        'top',
      ),
    );
  for (const b of braces(size)) out.push(faces(b.mesh, b.out, FRAME));
  const bar = ([0, 1, 2] as const).map((c) => PLANK[c] + (STENCIL[c] - PLANK[c]) * INK);
  const [long, tall] = [0.25, 0.051];
  out.push(
    board(
      [long, layer, tall],
      [-X / 2 + WIDE + 0.02 + long / 2, -(Y / 2 - layer / 2), Z - WIDE - 0.078],
      'right',
      [bar[0] ?? 0, bar[1] ?? 0, bar[2] ?? 0],
    ),
  );
  return merge(out);
}
