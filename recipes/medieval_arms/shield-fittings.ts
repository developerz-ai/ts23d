// What holds the shield together: the iron boss over the hand, one long beech handle across the planks,
// the rivets that clench them and the rawhide rim (shield-rim.ts). Same space as the boards: disc in the
// YZ plane, front towards +X.

import {
  dmath,
  type Mesh,
  merge,
  place,
  type Rng,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { PINE } from './materials.ts';
import { IRON } from './metals.ts';
import { cap, dressed, mix, quilt, type Stitch, smooth01, tinted, tube, wander } from './shape.ts';
import { faceAt, halfAt, type Lod } from './shield-board.ts';
import { shieldRim } from './shield-rim.ts';

const TURN = Math.PI * 2;
/** Radius and height over the hide, from the flange's edge to the crown. */
const BOSS: readonly Vec2[] = [
  [0.0795, 0.0002],
  [0.0798, 0.0016],
  [0.0785, 0.0024],
  [0.0665, 0.0034],
  [0.0632, 0.0052],
  [0.0618, 0.0085],
  [0.0612, 0.018],
  [0.0588, 0.0295],
  [0.053, 0.0415],
  [0.0432, 0.0515],
  [0.0305, 0.0585],
  [0.016, 0.0622],
  [0, 0.0634],
];

export const BOSS_HEIGHT = faceAt(0.07) + 0.0634;

function boss(rng: Rng, lod: Lod): Mesh {
  const seed = rng.int(1, 1e6);
  const n = ([34, 12, 8] as const)[lod];
  const keep = ([BOSS.map((_, i) => i), [1, 3, 5, 7, 9, 12], [1, 4, 8, 12]] as const)[lod];
  const base = faceAt(0.07);
  const skin = (wall: number, rows: readonly number[], turn: 1 | -1): Mesh => {
    let run = 0;
    const list = rows.map((i): Vec2 => BOSS[i] ?? [0, 0]);
    return quilt(
      list.map(([r0, h], i) => {
        const q = list[i - 1];
        if (q) run += dmath.hypot(r0 - q[0], h - q[1]);
        return Array.from({ length: n + 1 }, (_, k): Stitch => {
          const s = (k % n) / n;
          const a = turn * s * TURN;
          // Raised over a stake: the planishing hammer leaves it a millimetre out of round.
          const out = lod === 0 ? 0.0009 * wander(1 + turn * s * 0.4 + h * 2, 0.045, seed) : 0;
          const flange = lod === 0 && r0 > 0.07 ? 0.0011 * wander(s * 0.5, 0.05, seed + 3) : 0;
          const r = Math.max(0, r0 + (r0 > 0.02 ? out : 0) + flange - wall);
          const x = base + h - (h > 0.01 ? wall : 0);
          return { p: [x, r * dmath.cos(a), r * dmath.sin(a)], m: [(k / n) * TURN * 0.055, run] };
        });
      }),
    );
  };
  // Seen from behind there is a hand's room in it: the inside is a second skin 2 mm in.
  const within = ([[4, 6, 8, 9, 10, 12], [5, 9, 12], []] as const)[lod];
  const skins = [skin(0, keep, 1), ...(lod === 2 ? [] : [skin(0.002, within, -1)])];
  const iron = tinted(merge(skins), ([x, y, z]) => {
    const r = dmath.hypot(y, z);
    const h = x - base;
    const root = 1 - smooth01(Math.abs(r - 0.064) / 0.006);
    return 0.9 - 0.25 * root * (h < 0.012 ? 1 : 0) + 0.1 * smooth01((h - 0.045) / 0.018);
  });
  return dressed(iron, { board: IRON, hardAngle: 42, lod });
}

/** A domed rivet head on +Z, base at 0. */
function rivetHead(lod: Lod, radius: number, height: number): Mesh {
  const n = lod === 0 ? 8 : 5;
  const rows: readonly Vec2[] =
    lod === 0
      ? [
          [1, -0.4],
          [0.96, 0.35],
          [0.62, 0.85],
          [0, 1],
        ]
      : [
          [1, -0.4],
          [0.85, 0.6],
          [0, 1],
        ];
  return quilt(
    rows.map(([r, h]) =>
      Array.from({ length: n + 1 }, (_, k): Stitch => {
        const a = ((k % n) / n) * TURN;
        const p: Vec3 = [radius * r * dmath.cos(a), radius * r * dmath.sin(a), h * height];
        return { p, m: [p[0] + 0.3, p[1] + 0.02] };
      }),
    ),
  );
}

/** Where the handle's rivets go through, along Y: two of them share the boss's flange. */
const CLENCHED = [-0.355, -0.2, -0.0725, 0.0725, 0.2, 0.355] as const;

function rivets(rng: Rng, lod: Lod): Mesh {
  const front = (y: number, z: number, x: number, size: number): Mesh =>
    place(place(rivetHead(lod, size, size * 0.62), { yaw: rng.range(0, 6) }), {
      pitch: Math.PI / 2 + rng.range(-0.06, 0.06),
      at: [x, y, z],
    });
  const flange = faceAt(0.07) + 0.0027;
  const boss = [0, 1, 2, 3, 4, 5].map((i) => {
    const a = (i / 6) * TURN;
    return front(0.0728 * dmath.cos(a), 0.0728 * dmath.sin(a), flange, 0.0056);
  });
  const through = CLENCHED.filter((y) => Math.abs(y) > 0.1);
  const faces = through.map((y) => front(y, 0, faceAt(Math.abs(y)), 0.0052));
  // Behind, the point is hammered over and back into the handle.
  const bent = lod === 0 ? CLENCHED.map((y) => clench(y, rng)) : [];
  const iron = tinted(merge([...boss, ...faces, ...bent]), () => 1);
  return dressed(iron, { board: IRON, hardAngle: 36, lod });
}

function clench(y: number, rng: Rng): Mesh {
  const rows = [
    [-0.0015, 0.0022, 0.0004],
    [0, 0.0026, 0.0024],
    [0.006, 0.0021, 0.0021],
    [0.0115, 0.0012, 0.0004],
  ].map(([u = 0, w = 0, h = 0]): Stitch[] =>
    [
      [w, -0.001],
      [w * 0.7, h],
      [-w * 0.7, h],
      [-w, -0.001],
    ].map(([v = 0, up = 0]) => ({ p: [v, u, up], m: [u + 0.3, v + up + 0.02] })),
  );
  const lying = place(quilt(rows), { yaw: rng.range(-0.25, 0.25) + (y > 0 ? Math.PI : 0) });
  return place(lying, { pitch: -Math.PI / 2, at: [-BACK - HANDLE.deep(y) + 0.0002, y, 0] });
}

const BACK = halfAt(0.1) + 0.0004;
/** The batten: half width along Z and depth off the boards at `y`; round in the hand, thin at the ends. */
const HANDLE = {
  half: 0.404,
  wide: (y: number): number =>
    mix(0.0148, mix(0.0135, 0.0095, Math.abs(y) / 0.404), smooth01((Math.abs(y) - 0.045) / 0.03)),
  deep: (y: number): number =>
    mix(0.0215, mix(0.0205, 0.009, Math.abs(y) / 0.404), smooth01((Math.abs(y) - 0.045) / 0.03)),
} as const;

function handle(lod: Lod): Mesh {
  const half = (
    [
      [0, 0.025, 0.045, 0.053, 0.061, 0.069, 0.078, 0.12, 0.2, 0.29, 0.37, 0.398, HANDLE.half],
      [0, 0.045, 0.07, 0.2, HANDLE.half],
      [0, HANDLE.half],
    ] as const
  )[lod];
  const ys = [
    ...half
      .slice(1)
      .map((y) => -y)
      .reverse(),
    ...half,
  ];
  const rings = ys.map((y): Vec3[] => {
    const soft = lod === 0 && Math.abs(y) === HANDLE.half ? 0.86 : 1;
    const [w, d] = [HANDLE.wide(y) * soft, HANDLE.deep(y) * soft];
    // Over the hole it is round on both sides, elsewhere it lies flat on the planks.
    const free = 1 - smooth01((Math.abs(y) - 0.045) / 0.012);
    const belly = 0.004 * free;
    const cut: readonly Vec2[] =
      lod === 2
        ? [
            [w, 0],
            [w * 0.7, d],
            [-w * 0.7, d],
            [-w, 0],
          ]
        : [
            [w * 0.55, -belly],
            [w, d * 0.18],
            [w * 0.97, d * 0.55],
            [w * 0.68, d * 0.9],
            [0, d],
            [-w * 0.68, d * 0.9],
            [-w * 0.97, d * 0.55],
            [-w, d * 0.18],
            [-w * 0.55, -belly],
          ];
    return cut.map(([z, x]): Vec3 => [-BACK - x + 0.0002, y, z]).reverse();
  });
  const flat = (p: Vec3): Vec2 => [p[0] + 0.3, p[2] + 0.02];
  const wood = tinted(
    merge([
      quilt(
        tube(
          rings,
          ys.map((y) => y + 0.45),
        ),
      ),
      cap(rings.at(-1) ?? [], flat),
      cap([...(rings[0] ?? [])].reverse(), flat),
    ]),
    ([, y]) => {
      const hand = 1 - smooth01((Math.abs(y) - 0.045) / 0.03);
      // Beech, browner than the pine behind it, and black with grease where it is held.
      const k = 0.84 - 0.36 * hand;
      return [k, k * 0.9, k * (0.8 - 0.1 * hand)];
    },
  );
  return dressed(wood, { board: PINE, hardAngle: 40, lod });
}

export interface Fittings {
  readonly rim: Mesh;
  readonly boss: Mesh;
  readonly handle: Mesh;
}

export function shieldFittings(rng: Rng, lod: Lod): Fittings {
  const iron = boss(rng.fork('boss'), lod);
  return {
    rim: shieldRim(rng, lod),
    boss: lod === 2 ? iron : merge([iron, rivets(rng.fork('rivets'), lod)]),
    handle: handle(lod),
  };
}
