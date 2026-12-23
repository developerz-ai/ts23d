// How the dropship's skin is put together, drawn on it at LOD0: lap joints along the hull, a row of
// fasteners either side of every joint, the escape hatch with its rescue marks, and the dirt that
// has a cause: water runs from the sills, the roof boxes and the hinges. Real transports of this size
// (the V-22 and CH-47 of the dossier) are riveted sheet on frames, a frame every half metre or so.

import { dmath, type Mesh, merge, planar, type Rng, text, type Vec3 } from '@developerz.ai/ts23d';

/** A point of the skin: face `k` of the section (0 at the starboard belly), at `x`, `t` of the way up. */
export type Skin = (k: number, x: number, t: number) => Vec3;

/** Two sheets of skin meet along here, from one point to another. */
export interface Joint {
  readonly k: number;
  readonly from: readonly [x: number, t: number];
  readonly to: readonly [x: number, t: number];
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3, k: number): Vec3 => [
  a[0] + b[0] * k,
  a[1] + b[1] * k,
  a[2] + b[2] * k,
];
const cross = (u: Vec3, v: Vec3): Vec3 => [
  u[1] * v[2] - u[2] * v[1],
  u[2] * v[0] - u[0] * v[2],
  u[0] * v[1] - u[1] * v[0],
];
const unit = (v: Vec3): Vec3 => {
  const l = dmath.norm(v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** Outward normal of a skin face at `x`, `t` of the way up. */
function outOf(skin: Skin, k: number, x: number, t: number): Vec3 {
  const p = skin(k, x, t);
  const n = unit(
    cross(sub(skin(k, x + 0.01, t), p), sub(skin(k, x, t < 0.5 ? t + 0.01 : t - 0.01), p)),
  );
  // The section's middle lies inboard of every face of it.
  return n[1] * p[1] + n[2] * (p[2] - 2.8) >= 0 ? n : [-n[0], -n[1], -n[2]];
}
/** Its normal half way along a joint. */
const facing = (skin: Skin, j: Joint): Vec3 =>
  outOf(skin, j.k, (j.from[0] + j.to[0]) / 2, (j.from[1] + j.to[1]) / 2);

/** A flat outline on the skin, `off` metres proud, facing out whichever way its points run. */
export function decal(points: readonly Vec3[], out: Vec3, color: Vec3, off = 0.002): Mesh {
  const [a = out, b = out, c = out] = points;
  const n = cross(sub(b, a), sub(c, a));
  const lifted = points.map((p) => add(p, out, off));
  const outward = n[0] * out[0] + n[1] * out[1] + n[2] * out[2] >= 0;
  return planar({ points: outward ? lifted : lifted.reverse(), color });
}

/** The joint as a dark line 2.5 cm across. */
export function lap(skin: Skin, j: Joint, color: Vec3): Mesh {
  const a = skin(j.k, ...j.from);
  const b = skin(j.k, ...j.to);
  const out = facing(skin, j);
  const side = unit(cross(out, sub(b, a)));
  const h = 0.0125;
  const edges = [add(a, side, -h), add(b, side, -h), add(b, side, h), add(a, side, h)];
  return decal(edges, out, color);
}

/** Where the heads along a joint sit: a row `aside` metres to each side named, `pitch` apart. */
export function heads(
  skin: Skin,
  j: Joint,
  aside: readonly number[],
  pitch: number,
): { readonly at: Vec3; readonly out: Vec3 }[] {
  const a = skin(j.k, ...j.from);
  const b = skin(j.k, ...j.to);
  const out = facing(skin, j);
  const run = sub(b, a);
  const side = unit(cross(out, run));
  const n = Math.max(1, Math.round(dmath.norm(run) / pitch));
  return aside.flatMap((d) =>
    Array.from({ length: n }, (_, i) => ({ at: add(add(a, run, (i + 0.5) / n), side, d), out })),
  );
}

/** Domed heads 3.2 cm across, four faces each, their rims 2 mm in the skin. */
export function drive(at: readonly { readonly at: Vec3; readonly out: Vec3 }[], color: Vec3): Mesh {
  const [r, sunk, tall] = [0.016, -0.002, 0.008];
  return merge(
    at.flatMap(({ at: p, out }) => {
      const u = unit(cross(out, Math.abs(out[0]) > 0.9 ? [0, 1, 0] : [1, 0, 0]));
      const v = cross(out, u);
      const rim = [u, v, unit(add([0, 0, 0], u, -1)), unit(add([0, 0, 0], v, -1))].map((d) =>
        add(add(p, d, r), out, sunk),
      );
      const top = add(p, out, tall);
      return rim.map((q, i) => planar({ points: [q, rim[(i + 1) % 4] ?? q, top], color }));
    }),
  );
}

/** Dirty water down one face from `x`, `t`: wide at the source, drawn to a point `length` lower and
 *  a little aft of it. */
export function run(
  skin: Skin,
  rng: Rng,
  src: { readonly k: number; readonly x: number; readonly t: number; readonly length: number },
  color: Vec3,
): Mesh {
  const foot = skin(src.k, src.x, 0);
  const head = skin(src.k, src.x, 1);
  const [low, high] = foot[2] < head[2] ? [0, 1] : [1, 0];
  const tall = dmath.norm(sub(head, foot));
  const len = Math.min(src.length * rng.range(0.6, 1), Math.abs(src.t - low) * tall * 0.96);
  const w = rng.range(0.018, 0.045);
  const aft = rng.range(0.01, 0.05);
  const end = src.t - ((high - low) * len) / tall;
  return decal(
    [
      skin(src.k, src.x + w / 2, src.t),
      skin(src.k, src.x - w / 2, src.t),
      skin(src.k, src.x - w * 0.15 - aft, end),
      skin(src.k, src.x + w * 0.15 - aft, end),
    ],
    outOf(skin, src.k, src.x, (src.t + end) / 2),
    color,
    0.003,
  );
}

export interface Hatch {
  /** Fore and aft edge, foot and head, on a vertical face at `y`. */
  readonly x: readonly [number, number];
  readonly z: readonly [number, number];
  readonly y: number;
}

/** An escape hatch marked as military transports mark theirs: the joint round it, yellow corners,
 *  a pull handle behind a flap and the word a rescuer looks for. */
export function escapeHatch(
  h: Hatch,
  look: { readonly joint: Vec3; readonly mark: Vec3; readonly flap: Vec3 },
): Mesh {
  const s = Math.sign(h.y);
  const out: Vec3 = [0, s, 0];
  const [x0, x1] = h.x;
  const [z0, z1] = h.z;
  const rect = (a: number, b: number, c: number, d: number, color: Vec3): Mesh =>
    decal(
      [
        [a, h.y, c],
        [b, h.y, c],
        [b, h.y, d],
        [a, h.y, d],
      ],
      out,
      color,
    );
  const w = 0.03;
  const [arm, thick] = [0.16, 0.045];
  const parts = [
    rect(x0, x1, z0, z0 + w, look.joint),
    rect(x0, x1, z1 - w, z1, look.joint),
    rect(x0, x0 + w, z0 + w, z1 - w, look.joint),
    rect(x1 - w, x1, z0 + w, z1 - w, look.joint),
    // Pull handle's flap, with the arrow that says which way.
    rect(x1 - 0.3, x1 - 0.12, (z0 + z1) / 2 - 0.05, (z0 + z1) / 2 + 0.05, look.flap),
    decal(
      [
        [x1 - 0.36, h.y, (z0 + z1) / 2 - 0.05],
        [x1 - 0.36, h.y, (z0 + z1) / 2 + 0.05],
        [x1 - 0.46, h.y, (z0 + z1) / 2],
      ],
      out,
      look.mark,
    ),
    text('RESCUE', {
      origin: [(x0 + x1) / 2, h.y, z1 + 0.05],
      along: [-s, 0, 0],
      height: 0.09,
      align: 'centre',
      color: look.mark,
      segments: 1,
      font: 'sans',
      weight: 0.18,
    }),
  ];
  for (const [x, dx] of [
    [x0 + w, 1],
    [x1 - w, -1],
  ] as const)
    for (const [z, dz] of [
      [z0 + w, 1],
      [z1 - w, -1],
    ] as const)
      parts.push(
        rect(x, x + dx * arm, z, z + dz * thick, look.mark),
        rect(x, x + dx * thick, z + dz * thick, z + dz * arm, look.mark),
      );
  return merge(parts);
}
