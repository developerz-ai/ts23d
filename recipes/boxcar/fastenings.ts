// What holds the car together, drawn small: bolt heads down the posts where the boards are drawn up
// to them, and rivet rows where the end sheets lap and meet the corner angles. Four faces each: at
// 3 cm across they are read as rows, not as heads.

import {
  lathe,
  type Mesh,
  merge,
  place,
  type Rng,
  type StripId,
  type Vec3,
} from '@developerz.ai/ts23d';

/** One head: where its middle sits on the steel, and the way it faces. */
export interface Head {
  readonly at: Vec3;
  readonly out: 'x' | 'y';
  readonly way: 1 | -1;
}

/** Bolts down the posts at |x| `posts`, one to every second board from `z0` to `z1`. */
export function boltRows(
  posts: readonly number[],
  y: number,
  z: { readonly from: number; readonly to: number; readonly step: number },
): Head[] {
  const heads: Head[] = [];
  for (const way of [-1, 1] as const)
    for (const d of [-1, 1])
      for (const x of posts)
        for (let k = 0; z.from + k * z.step <= z.to; k++)
          // Staggered to either flange of the post, as the holes are punched.
          heads.push({
            at: [d * x + (k % 2 ? 0.022 : -0.022), way * y, z.from + k * z.step],
            out: 'y',
            way,
          });
  return heads;
}

/** Rivets of the end sheets, down both corner angles. */
export function endRivets(
  x: number,
  half: number,
  z: { readonly from: number; readonly to: number; readonly step: number },
): Head[] {
  const heads: Head[] = [];
  for (const way of [-1, 1] as const)
    for (const y of [-half, half])
      for (let k = 0; z.from + k * z.step <= z.to; k++)
        heads.push({ at: [way * x, y, z.from + k * z.step], out: 'x', way });
  return heads;
}

/** The heads as one mesh: most in the paint, one in three rusted through it. */
export function drive(
  rng: Rng,
  heads: readonly Head[],
  look: { readonly paint: Vec3; readonly rust: Vec3; readonly strip: StripId },
): Mesh {
  const head = (out: 'x' | 'y', way: 1 | -1, color: Vec3): Mesh => {
    const cone: [number, number][] = [
      [0.02, -way * 0.002],
      [0, way * 0.011],
    ];
    return lathe({
      // Read backwards on the far side, or it turns inside out.
      profile: way < 0 ? cone.reverse() : cone,
      segments: 4,
      axis: out,
      color,
      strip: look.strip,
      caps: false,
    });
  };
  return merge(
    heads.map((h) =>
      place(head(h.out, h.way, rng.next() < 0.33 ? look.rust : look.paint), { at: h.at }),
    ),
  );
}
