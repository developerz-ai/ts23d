// One wheel corner as engine-ready nodes. Front: `steer_<id>` (sway about Z at the kingpin,
// ±8°) carries the upright, caliper and `wheel_<id>` (spin about Y: tyre, rim, disc). Rear: the
// same without the steering pivot. Meshes are authored in the wheel's local frame (axle along Y,
// outer face +Y) and mirrored for the right side so the outer face always points outboard.

import type { BuildContext, Lod, Mesh, Rng, Vec3 } from '@developerz.ai/ts23d';
import { dmath, merge } from '@developerz.ai/ts23d';
import type { Corner } from '../chassis/points.ts';
import { C } from '../lib/colors.ts';
import { mirrorY, rod, shift, sub, tube } from '../lib/geo.ts';
import { brakeDust, tinted, tyreDust } from '../lib/wear.ts';
import { caliper, caliperBracket, disc } from './brakes.ts';
import { rim } from './rim.ts';
import { tyre } from './tyre.ts';

/** Tyre + disc in the local wheel frame (left-hand: outer face +Y). The rim is a named child
 *  part that merges into the wheel's draw (one draw per spinning wheel). */
export function wheelMesh(lod: Lod, c: Corner): Mesh {
  const rubber = tyreDust(
    tyre(lod, c.tyre, c.rimWidth / 2 + 0.002),
    c.tyre.rim,
    c.tyre.rim + c.tyre.side,
  );
  // Far: darker than the rim's lip, lighter than the black arch behind it, or the tyre reads as
  // part of the arch opening and the car seems to stand on bare rims.
  if (lod === 2) return tinted(rubber, (_p, k) => [k[0] * 0.8, k[1] * 0.8, k[2] * 0.8]);
  return merge([rubber, disc(lod, c.disc)]);
}

/** The rim under its brake dust: the front axle does most of the braking, so it is dirtier. Both
 *  sides of an axle take the same seeded blotches (the right wheel is the left one mirrored). */
export const rimMesh = (lod: Lod, c: Corner, rng: Rng): Mesh =>
  brakeDust(
    rim(lod, { r: c.tyre.rim, width: c.rimWidth }),
    c.tyre.rim,
    // Far, the rim is one dished disc: lighter dust keeps it apart from the black tyre.
    (c.front ? 0.95 : 0.7) * (lod === 2 ? 0.45 : 1),
    rng.fork(c.front ? 'brake_dust_front' : 'brake_dust_rear'),
  );

/** Upright (knuckle), hub and caliper in the local wheel frame, left-hand. */
export function uprightMesh(lod: Lod, c: Corner): Mesh {
  if (lod === 2)
    return caliper(lod, { disc: c.disc, pistons: 4, at: c.caliperAt, color: C.caliperRed });
  if (lod === 1) {
    // Mid: what shows through the spokes — the caliper on its bracket and the hub.
    const cal1 = {
      disc: c.disc,
      pistons: c.front ? (6 as const) : (4 as const),
      at: c.caliperAt,
      color: C.caliperRed,
    };
    const y = c.disc.y + c.disc.thick / 2 + 0.03;
    return merge([
      caliper(lod, cal1),
      caliperBracket(cal1),
      rod([0, c.disc.y - 0.05, 0], [0, y, 0], 0.095, C.alloyCast, 'aluminium', 8),
    ]);
  }
  const w = c.wheel;
  const s = c.side;
  // Ball joints in the local (left-hand) frame.
  const loc = (p: Vec3): Vec3 => {
    const d = sub(p, w);
    return [d[0], d[1] * s, d[2]];
  };
  const ub = loc(c.upperBj);
  const lb = loc(c.lowerBj);
  const te = loc(c.tieOut);
  const hubY = c.disc.y + c.disc.thick / 2 + 0.03;
  const segs = lod === 0 ? 8 : 6;
  const parts: Mesh[] = [];
  const cast = C.alloyCast;
  // Knuckle body: a tapered column from the lower to the upper ball joint, bulging round the
  // spindle, plus the steering / toe arm.
  const spindle: Vec3 = [0, c.disc.y - 0.03, 0];
  parts.push(
    tube(
      [lb, [0, spindle[1] - 0.02, -0.06], spindle, [0, spindle[1] - 0.02, 0.07], ub],
      0.045,
      cast,
      'aluminium',
      segs,
      lod === 0 ? 3 : 2,
    ),
  );
  parts.push(
    tube(
      [spindle, [te[0] * 0.5, spindle[1] - 0.01, te[2] * 0.5], te],
      0.026,
      cast,
      'aluminium',
      segs,
      2,
    ),
  );
  // Bearing housing + hub flange (the disc hat bolts to it).
  parts.push(
    rod([0, spindle[1] - 0.02, 0], [0, hubY, 0], 0.095, cast, 'aluminium', lod === 0 ? 14 : 8),
  );
  // Ball-joint housings.
  if (lod < 2)
    for (const p of [ub, lb, te])
      parts.push(
        rod(
          [p[0], p[1] - 0.018, p[2]],
          [p[0], p[1] + 0.018, p[2]],
          0.04,
          C.ironDark,
          'iron_cast',
          segs,
        ),
      );
  const cal = {
    disc: c.disc,
    pistons: c.front ? (6 as const) : (4 as const),
    at: c.caliperAt,
    color: C.caliperRed,
  };
  parts.push(caliper(lod, cal));
  if (lod < 2) parts.push(caliperBracket(cal));
  if (lod === 0) {
    // Brake hose from the caliper up the knuckle.
    const a = c.caliperAt;
    const cp: Vec3 = [
      (c.disc.r - 0.03) * dmath.cos(a),
      c.disc.y - c.disc.thick / 2 - 0.03,
      (c.disc.r - 0.03) * dmath.sin(a),
    ];
    parts.push(
      tube(
        [cp, [cp[0] * 0.8, cp[1] - 0.05, cp[2] + 0.08], [ub[0], ub[1] - 0.06, ub[2] - 0.04]],
        0.009,
        C.hoseBlack,
        'rubber',
        6,
        4,
      ),
    );
    // Dust shield (backing plate) behind the disc.
    parts.push(
      shift(
        rod([0, -0.002, 0], [0, 0.002, 0], 2 * (c.disc.r - 0.01), C.ironDark, 'iron_cast', 20),
        [0, c.disc.y - c.disc.thick / 2 - 0.016, 0],
      ),
    );
  }
  return merge(parts);
}

const sideOf = (c: Corner, m: Mesh): Mesh => (c.side > 0 ? m : mirrorY(m));

/** Add the corner's nodes. Returns the names it created. */
export function addCorner(
  ctx: BuildContext,
  c: Corner,
  opts: { spinRps: number; clearOf: readonly string[] },
): void {
  const lod = ctx.lod;
  const wheelName = `wheel_${c.id}`;
  const uprName = `upright_${c.id}`;
  if (c.front) {
    const steer = `steer_${c.id}`;
    const k = c.kingpin;
    ctx.group(steer, {
      at: k,
      motion: { kind: 'sway', axis: [0, 0, 1], degrees: 8, hz: 0.25 },
      clearOf: opts.clearOf,
    });
    const rel = sub(c.wheel, k);
    if (lod < 2) ctx.part(uprName, shift(sideOf(c, uprightMesh(lod, c)), rel), { parent: steer });
    ctx.part(wheelName, sideOf(c, wheelMesh(lod, c)), {
      parent: steer,
      at: rel,
      motion: { kind: 'spin', axis: [0, 1, 0], rps: opts.spinRps },
      clearOf: [uprName, ...opts.clearOf],
    });
    ctx.part(`rim_${c.id}`, sideOf(c, rimMesh(lod, c, ctx.rng)), { parent: wheelName });
  } else {
    if (lod < 2) ctx.part(uprName, sideOf(c, uprightMesh(lod, c)), { at: c.wheel });
    ctx.part(wheelName, sideOf(c, wheelMesh(lod, c)), {
      at: c.wheel,
      motion: { kind: 'spin', axis: [0, 1, 0], rps: opts.spinRps },
      clearOf: [uprName, ...opts.clearOf],
    });
    ctx.part(`rim_${c.id}`, sideOf(c, rimMesh(lod, c, ctx.rng)), { parent: wheelName });
  }
}
