// The iron cage nailed round the box: straps front to back under the floor, bands round the corners,
// straps on the end walls, staples for the hasps, eyes and rings to carry it by.

import { box, dmath, type Mesh, merge, type Rng, type Vec2, type Vec3 } from '@developerz.ai/ts23d';
import { smooth01 } from './box.ts';
import { drive, type Knot, knuckles, loop, nailHeads, strap, wire } from './iron.ts';
import { IRON_RUBBED } from './materials.ts';
import {
  BACK_STRAPS,
  BANDS,
  BODY,
  END_STRAPS,
  FRONT_STRAPS,
  HASPS,
  HINGE,
  IRON_TINT,
  RING,
  RUBBED_TINT,
  STRAP,
  seedOf,
} from './plan.ts';

const HALF = BODY.width / 2;

/** Width of a strap along its run: flared where two nails hold its end. */
export const flared =
  (start: boolean, stop: boolean) =>
  (d: number, len: number): Vec2 => {
    const f = (x: number): number => 1 - smooth01((x - 0.006) / 0.03);
    const k = Math.max(start ? f(d) : 0, stop ? f(len - d) : 0);
    const h = (STRAP.width + (STRAP.flare - STRAP.width) * k) / 2;
    return [-h, h];
  };

/** A strap round the box at `y`: from height `from` down the front, under the floor, up the back. */
function wrap(y: number, from: number, back: number): readonly [Knot[], Knot[]] {
  const { front, back: bk, bottom } = BODY;
  const r = 0.0035;
  const down: Knot[] = [
    { p: [front, y, from], n: [1, 0, 0] },
    { p: [front, y, bottom + r], n: [1, 0, 0] },
    { p: [front - r, y, bottom], n: [0, 0, -1], plain: true },
    { p: [0, (y + back) / 2, bottom], n: [0, 0, -1] },
  ];
  const up: Knot[] = [
    { p: [0, (y + back) / 2, bottom], n: [0, 0, -1], plain: true },
    { p: [bk + r, back, bottom], n: [0, 0, -1] },
    { p: [bk, back, bottom + r], n: [-1, 0, 0] },
    { p: [bk, back, 0.392], n: [-1, 0, 0] },
    { p: [HINGE[0] - 0.0022, back, HINGE[2] - 0.0015], n: [-0.9, 0, 0.43] },
  ];
  return [down, up];
}

/** Everything nailed to the box for good. */
export function boxIron(rng: Rng, lod: number): Mesh {
  const out: Mesh[] = [];
  const heads = nailHeads(rng.fork('heads'), lod, RUBBED_TINT);
  const step = [0.022, 9, 9][lod] ?? 9;
  const nailed = (at: Vec3, n: Vec3, r: Rng): void => {
    if (lod < 2) out.push(drive(heads, at, n, r));
  };
  FRONT_STRAPS.forEach((y, i) => {
    const r = rng.fork(`strap_${i}`);
    const back = BACK_STRAPS[i] ?? y;
    const outer = i === 0 || i === FRONT_STRAPS.length - 1;
    const top = i === 3 ? 0.254 : 0.397;
    const lift = outer && lod < 2 ? 0.0024 : 0;
    const [down, up] = wrap(y, top, back);
    // Far, a strap is a sheet with no back, and of one under the floor only that would show.
    const seen = lod === 2 ? ([down.slice(0, 2), up.slice(2)] as const) : ([down, up] as const);
    const common = {
      side: [0, 1, 0] as Vec3,
      thickness: STRAP.thickness,
      lift,
      step,
      lod,
      tint: IRON_TINT,
    };
    out.push(
      strap({
        ...common,
        path: seen[0],
        edges: flared(true, false),
        seed: seedOf(rng, `front_${i}`),
      }),
      strap({
        ...common,
        path: seen[1],
        edges: flared(false, false),
        seed: seedOf(rng, `back_${i}`),
      }),
    );
    const h = STRAP.thickness + lift;
    if (lod === 2) return;
    const spots = lod === 0 ? 4 : 1;
    for (const s of lod === 0 ? [-1, 1] : [0])
      nailed([BODY.front + h, y + s * 0.0145, top - 0.011], [1, 0, 0], r);
    for (let k = 1; k <= spots; k++) {
      const z = top - 0.011 - ((top - 0.045) * k) / spots;
      nailed(
        [BODY.front + h, y + r.range(-0.004, 0.004), z + r.range(-0.006, 0.006)],
        [1, 0, 0],
        r,
      );
    }
    for (let k = 0; k <= spots; k++) {
      const z = 0.366 - (0.33 * k) / spots;
      nailed(
        [BODY.back - h, back + r.range(-0.004, 0.004), z + r.range(-0.006, 0.006)],
        [-1, 0, 0],
        r,
      );
    }
    out.push(
      knuckles({
        at: [HINGE[0], back, HINGE[2]],
        width: STRAP.width,
        radius: 0.0052,
        which: 'outer',
        segments: lod === 0 ? 10 : 5,
        tint: IRON_TINT,
      }),
    );
  });
  for (const sx of [1, -1] as const)
    for (const sy of [1, -1] as const) out.push(...cornerBands(sx, sy, rng, lod, nailed));
  for (const s of [1, -1] as const) out.push(...endStraps(s, rng, lod, nailed));
  if (lod < 2)
    for (const h of HASPS)
      out.push(
        wire(
          loop([BODY.front, h.y, h.staple], [1, 0, 0], [0, 0, 1], 0.019, 0.0225, lod === 0 ? 9 : 4),
          0.003,
          lod === 0 ? 8 : 4,
          RUBBED_TINT,
        ),
      );
  return merge(out);
}

type Nail = (at: Vec3, n: Vec3, r: Rng) => void;

/** Five bands round one corner; their tails go under the straps either side of it. */
function cornerBands(sx: 1 | -1, sy: 1 | -1, rng: Rng, lod: number, nail: Nail): Mesh[] {
  const x = sx > 0 ? BODY.front : BODY.back;
  const y = sy * HALF;
  const front = sy * ((sy > 0 ? 0.33 : 0.328) + 0.004);
  const end = sx > 0 ? (END_STRAPS[3] ?? 0) : (END_STRAPS[0] ?? 0);
  const r = 0.004;
  return BANDS.map((z, i) => {
    const rand = rng.fork(`band_${sx}_${sy}_${i}`);
    const lean = rand.range(-0.004, 0.004);
    const path: Knot[] = [
      { p: [x, front, z + lean], n: [sx, 0, 0] },
      { p: [x, y - sy * r, z], n: [sx, 0, 0] },
      ...(lod === 0
        ? [
            {
              p: [x - sx * r * 0.3, y - sy * r * 0.3, z] as Vec3,
              n: [sx * Math.SQRT1_2, sy * Math.SQRT1_2, 0] as Vec3,
            },
          ]
        : []),
      { p: [x - sx * r, y, z], n: [0, sy, 0] },
      { p: [end, y, z - lean], n: [0, sy, 0] },
    ];
    const h = 0.0024;
    nail(
      [x + sx * h, sy * (HALF - 0.022 - rand.range(0, 0.006)), z + rand.range(-0.002, 0.002)],
      [sx, 0, 0],
      rand,
    );
    nail([x + sx * h, sy * (HALF - 0.07 - rand.range(0, 0.01)), z + lean * 0.6], [sx, 0, 0], rand);
    nail(
      [x - sx * (0.03 + rand.range(0, 0.012)), sy * (HALF + h), z - lean * 0.4],
      [0, sy, 0],
      rand,
    );
    return strap({
      path,
      side: [0, 0, 1],
      edges: () => [-0.0125, 0.0125],
      thickness: h,
      step: [0.022, 9, 9][lod] ?? 9,
      lod,
      seed: rand.int(1, 1_000_000),
      tint: IRON_TINT,
    });
  });
}

/** Four straps on an end wall, turning under the floor; eyes for the rings on the inner two. */
function endStraps(s: 1 | -1, rng: Rng, lod: number, nail: Nail): Mesh[] {
  const y = s * HALF;
  const out: Mesh[] = [];
  END_STRAPS.forEach((x, i) => {
    const r = rng.fork(`end_${s}_${i}`);
    const outer = i === 0 || i === 3;
    const lift = outer && lod < 2 ? 0.0024 : 0;
    const top = 0.392 - r.range(0, 0.008);
    const h = STRAP.thickness + lift;
    const down: Knot[] = [
      { p: [x, y, top], n: [0, s, 0] },
      { p: [x, y, BODY.bottom + 0.0035], n: [0, s, 0] },
    ];
    const under: Knot[] = [
      { p: [x, y - s * 0.0035, BODY.bottom], n: [0, 0, -1], plain: true },
      { p: [x, s * 0.375, BODY.bottom], n: [0, 0, -1] },
    ];
    out.push(
      strap({
        path: lod === 2 ? down : [...down, ...under],
        side: [1, 0, 0],
        edges: flared(true, false),
        thickness: STRAP.thickness,
        lift,
        step: [0.022, 9, 9][lod] ?? 9,
        lod,
        seed: r.int(1, 1_000_000),
        tint: IRON_TINT,
      }),
    );
    for (const k of lod === 0 ? [-1, 1] : [0])
      nail([x + k * 0.0145, y + s * h, top - 0.011], [0, s, 0], r);
    for (const z of lod === 0 ? [0.335, 0.235, 0.145, 0.045] : [])
      nail([x + r.range(-0.004, 0.004), y + s * h, z + r.range(-0.006, 0.006)], [0, s, 0], r);
    if (!outer && lod < 2)
      out.push(
        wire(
          loop(
            [x, y + s * h * 0.5, RING.z],
            [0, s, 0],
            [0, 0, 1],
            0.0165,
            0.0185,
            lod === 0 ? 8 : 3,
          ),
          0.0028,
          lod === 0 ? 7 : 4,
          RUBBED_TINT,
        ),
      );
    // Far off the eye is a stub: without it the ring hangs on nothing.
    if (!outer && lod === 2)
      out.push(
        box({
          size: [0.0056, 0.0185, 0.0165],
          at: [x, y + s * 0.00925, RING.z - 0.00825],
          color: RUBBED_TINT,
          strip: IRON_RUBBED.rows[0] ?? 'iron',
          omit: [s > 0 ? 'right' : 'left'],
        }),
      );
  });
  return out;
}

/** One carrying ring, origin at the top of the wire where it hangs in its eye. */
export function ring(phase: number, lod: number): Mesh {
  const [major, minor] = [RING.radius, RING.wire];
  const n = [26, 10, 6][lod] ?? 6;
  const path = Array.from({ length: n + 1 }, (_, i): Vec3 => {
    const a = (i / n) * 2 * Math.PI + 0.5;
    // Hammered round by eye, not turned.
    const r = major * (1 + (lod === 0 ? 0.02 * dmath.sin(2 * a + phase) : 0));
    return [r * dmath.sin(a), 0, -major + r * dmath.cos(a)];
  });
  path[n] = path[0] ?? [0, 0, 0];
  return wire(path, minor, [8, 4, 3][lod] ?? 3, RUBBED_TINT);
}
