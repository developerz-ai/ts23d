// The yard's stock: palette of the site's materials, and what its timber is made of: square bars, round
// poles with their lashings, floors laid from separate boards, a torn deck section, a pallet.

import {
  applyAffine,
  boundsOf,
  box,
  cylinder,
  dmath,
  frame,
  type Lod,
  type Mesh,
  merge,
  place,
  type Rng,
  sweep,
  translate,
  type Vec3,
} from '@developerz.ai/ts23d';
import { ARRIS } from './plan.ts';

export const WOOD: Vec3 = [0.23, 0.14, 0.08];
/** Scaffold: weathered poles, fresh pine planks and pallets, hemp lashings, lime mortar. */
export const POLE: Vec3 = [0.27, 0.24, 0.2];
export const PLANK: Vec3 = [0.55, 0.42, 0.27];
export const ROPE: Vec3 = [0.6, 0.52, 0.36];
export const MORTAR: Vec3 = [0.62, 0.6, 0.55];
/** Ash tool handles. */
export const ASH: Vec3 = [0.42, 0.27, 0.14];
/** The wheelbarrow's painted steel tray. */
export const BARROW: Vec3 = [0.22, 0.3, 0.24];
/** Grit and dust drifted over the ruin (pale salt-flat dust). */
export const GRIT: Vec3 = [0.36, 0.33, 0.27];
export const CHAR: Vec3 = [0.05, 0.04, 0.035];
/** Wood ash over a burnt ruin: pale grey, cooler than the salt grit. */
export const ASH_GREY: Vec3 = [0.3, 0.29, 0.27];
/** A roof piece burnt through: charred slate, no team paint left. */
export const CHAR_SLATE: Vec3 = [0.07, 0.065, 0.06];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const unit = (a: Vec3): Vec3 => {
  const l = dmath.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/**
 * How deep (m) anything is pressed into the bare ground, z = 0. Every render stands on the asset's lowest
 * point: one block sunk 12 cm left the whole hall and its yard hovering over the floor by as much.
 */
export const PRESS = 0.015;
/** Drop a mesh so its lowest point rests on `floor`. */
export const settle = (m: Mesh, floor: number): Mesh =>
  translate(m, [0, 0, floor - boundsOf(m).min[2]]);

/** A square-section bar (board, beam, rail) from a to b, `w` wide and `h` deep, faces kept level. */
export function bar(a: Vec3, b: Vec3, w: number, h: number, color: Vec3, extra = 0): Mesh {
  const d = sub(b, a);
  const len = dmath.hypot(d[0], d[1], d[2]);
  const x = unit(d);
  const up: Vec3 = Math.abs(x[2]) > 0.95 ? [1, 0, 0] : [0, 0, 1];
  const y = unit(cross(up, x));
  const z = cross(x, y);
  const mid: Vec3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  return applyAffine(
    box({ size: [len + extra, w, h], at: [0, 0, -h / 2], color }),
    frame(x, y, z, mid),
  );
}

/** A round pole from a to b (LOD2: a square bar), with extra rings in its lowest metre so mud
 *  and damp can climb the foot. */
export function pole(lod: Lod, a: Vec3, b: Vec3, r: number, color: Vec3): Mesh {
  if (lod === 2) return bar(a, b, r * 2, r * 2, color);
  const at = (t: number): Vec3 => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
  const len = dmath.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const feet = lod === 0 && len > 1.5 ? [0.25, 0.6, 1.0].map((m) => m / len) : [];
  return sweep({
    section: { radius: r, segments: lod === 0 ? 10 : 6 },
    path: [a, ...feet.map(at), b],
    color,
    caps: true,
  });
}

/**
 * Where a pole leaning over a wall's top arris `at` really touches: near, the blocks are chamfered, and
 * a pole of 45° or more meets the chamfer's lower edge (at 40°, the flattest a breach gives, it goes 4 mm
 * into the upper one).
 */
export const bearing = (lod: Lod, at: Vec3): Vec3 =>
  lod === 0 ? [at[0], at[1], at[2] - ARRIS] : at;

/**
 * A pole leaning from `foot` on the ground over an arris (a wall's top edge) at `rest`: its skin, not
 * its axis, bears on the stone, and it runs on `over` metres past it.
 */
export function leaningPole(lod: Lod, foot: Vec3, rest: Vec3, over: number, r: number): Mesh {
  const up = unit(sub(rest, foot));
  const out = cross(up, unit(cross([0, 0, 1], up)));
  const reach = dmath.hypot(...sub(rest, foot));
  // The rim of its cut foot, not its axis, stands on the ground.
  const lift = r * dmath.hypot(up[0], up[1]) - PRESS;
  const at = (t: number): Vec3 => [
    foot[0] + up[0] * t + out[0] * r,
    foot[1] + up[1] * t + out[1] * r,
    foot[2] + up[2] * t + out[2] * r,
  ];
  return pole(lod, at((lift - out[2] * r) / up[2]), at(reach + over), r, POLE);
}

/** Board stock of the site: width × thickness and the gap between neighbours (m). */
const STOCK = { w: 0.235, t: 0.045, gap: 0.016 } as const;

/**
 * A floor of separate boards in its own frame: `len` along X, `across` along Y, top at z = 0. Boards
 * butt end to end over the bearers `joints` (positions along X), each row over other ones than its
 * neighbour, so no end hangs in the air; each has its own tone and lies a few millimetres up or
 * down. The grain (strip U) runs along them. LOD1 a few wide sheets, LOD2 one slab.
 */
export function boards(
  lod: Lod,
  len: number,
  across: number,
  rng: Rng,
  joints: readonly number[] = [],
): Mesh {
  if (lod === 2) return box({ size: [len, across, STOCK.t], at: [0, 0, -STOCK.t], color: PLANK });
  const near = lod === 0;
  const n = Math.max(1, Math.round(across / (near ? STOCK.w : 0.55)));
  const w = across / n;
  // A break over the last bearer would leave a stub that only one end holds.
  const inner = near ? joints.filter((x) => Math.abs(x) < len / 2 - 1) : [];
  const out: Mesh[] = [];
  for (let i = 0; i < n; i++) {
    const breaks = inner.filter((_, j) => (j + i) % 2 === 0);
    const ends = [-len / 2, ...breaks, len / 2];
    for (let j = 0; j + 1 < ends.length; j++) {
      const [x0, x1] = [ends[j] ?? 0, ends[j + 1] ?? 0];
      const k = near ? rng.range(0.68, 1.08) : 0.92;
      out.push(
        place(
          box({
            size: [x1 - x0 - (near ? 0.012 : 0), w - (near ? STOCK.gap : 0), STOCK.t],
            at: [0, 0, -STOCK.t + (near ? rng.range(-0.008, 0.002) : 0)],
            color: [PLANK[0] * k, PLANK[1] * k, PLANK[2] * k],
          }),
          {
            at: [(x0 + x1) / 2, -across / 2 + (i + 0.5) * w, 0],
            yaw: near ? rng.range(-0.004, 0.004) : 0,
          },
        ),
      );
    }
  }
  return merge(out);
}

/** A deck section `w` wide torn loose from a to b: three or four boards still held by two battens. */
export function tornDeck(lod: Lod, a: Vec3, b: Vec3, w: number, rng: Rng): Mesh {
  const d = sub(b, a);
  const len = dmath.hypot(...d);
  const x = unit(d);
  const y = unit(cross([0, 0, 1], x));
  const z = cross(x, y);
  const parts = [boards(lod, len, w, rng)];
  if (lod < 2)
    for (const s of [-0.32, 0.3])
      parts.push(
        box({ size: [0.09, w * 0.96, 0.05], at: [len * s, 0, -STOCK.t - 0.045], color: POLE }),
      );
  const mid: Vec3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  return applyAffine(merge(parts), frame(x, y, z, mid));
}

/** A pallet, 1.4 × 1.1 m and 14 cm high about its base centre: five deck boards on three bearers. */
export function pallet(lod: Lod, rng: Rng): Mesh {
  if (lod === 2) return box({ size: [1.4, 1.1, 0.14], color: PLANK });
  const out: Mesh[] = [-0.6, 0, 0.6].map((x) =>
    box({ size: [0.1, 1.1, 0.1], at: [x, 0, 0], color: POLE }),
  );
  const n = lod === 0 ? 5 : 3;
  for (let i = 0; i < n; i++) {
    const k = rng.range(0.72, 1.05);
    out.push(
      box({
        size: [1.4, 1.1 / n - 0.05, 0.04],
        at: [0, -0.55 + (1.1 * (i + 0.5)) / n, 0.1],
        color: [PLANK[0] * k, PLANK[1] * k, PLANK[2] * k],
      }),
    );
  }
  return merge(out);
}

/** A hemp lashing wound round a pole at a ledger node. */
export const lashing = (at: Vec3): Mesh =>
  cylinder({ radius: 0.085, length: 0.16, segments: 8, at, color: ROPE });
