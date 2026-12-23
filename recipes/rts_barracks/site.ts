// Warden Hall site dressing per stage and damage: lashed timber scaffolding round a half-built hall
// (poles, ledgers, putlogs, plank decks, a ladder, blocks and a mortar bucket up top, a gin-pole
// hoist on the rear tower), the foundation's working yard (block pallets under draped team
// tarps, a stickered oak stack, setting-out profiles with string lines, a mortar tub and shovel,
// a wheelbarrow) and the team banners. Every loose piece rests on the ground, the plinth or a piece
// already laid.

import {
  box,
  cylinder,
  dmath,
  type Lod,
  type Mesh,
  MeshBuilder,
  merge,
  place,
  prism,
  type Rng,
  stripRect,
  translate,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import {
  BONE,
  BRASS,
  chevronPlan,
  IRON,
  pebble,
  SOOT,
  TEAM,
  teamShade,
  tube,
} from '../_lib/rts/style.ts';
import { HALF_X, HALF_Y, PLINTH_OUT, WALL_T } from './plan.ts';
import {
  ASH,
  BARROW,
  bar,
  bearing,
  boards,
  cross,
  lashing,
  leaningPole,
  MORTAR,
  PLANK,
  POLE,
  PRESS,
  pallet,
  pole,
  ROPE,
  settle,
  sub,
  tornDeck,
  unit,
  WOOD,
} from './timber.ts';

const OFF = 1.25; // scaffold line outside the wall face

export interface ScaffoldMeshes {
  readonly frame: Mesh;
  readonly decks: Mesh;
  readonly tarp: Mesh;
}

/**
 * Scaffold poles + ledgers + lashings + putlogs + plank decks on the front and the −Y side (the
 * camera's sides), a ladder, a gin-pole hoist over the rear tower. `damaged`: the bay by the
 * breach has collapsed (its pole gone, a ledger fallen to the ground, a plank dangling).
 */
export function scaffold(
  lod: Lod,
  height: number,
  rng: Rng,
  damaged = false,
  /** Where a loose standard comes to rest: the top arris of a column still standing by the breach. */
  rest: Vec3 | null = null,
): ScaffoldMeshes {
  const out: Mesh[] = [];
  const decks: Mesh[] = [];
  const xs = damaged ? [-4, -2, 0, 4] : [-4, -2, 0, 2, 4];
  const ys = [-6, -4, -2, 2, 4, 6];
  const fx = HALF_X + PLINTH_OUT + OFF - 0.5;
  const sy = -(HALF_Y + PLINTH_OUT + OFF - 0.5);
  const R = 0.065;
  // Ledgers and braces lie on the standards, skin to skin; six-sided poles (LOD1) are thinner across.
  const ledger = lod === 0 ? 0.05 : 0.03;
  const poles: Vec3[] = [...ys.map((y): Vec3 => [fx, y, 0]), ...xs.map((x): Vec3 => [x, sy, 0])];
  // The two standards nearest the hoist run a lift higher (to 5.4 m): the scaffold peaks there.
  const tall = (p: Vec3): boolean => p[1] < 0 && p[0] <= -2 && Math.abs(p[1] - sy) < 1e-6;
  for (const p of poles) out.push(pole(lod, p, [p[0], p[1], tall(p) ? 5.4 : height], R, POLE));
  const levels = [1.6, 3.2, height - 0.25];
  if (lod < 2) {
    // Top ledger on the tall pair, and a diagonal brace across each scaffold face.
    out.push(pole(lod, [-4, sy - R - ledger, 5.2], [-2, sy - R - ledger, 5.2], 0.05, POLE));
    if (lod === 0) out.push(lashing([-4, sy, 5.2]), lashing([-2, sy, 5.2]));
    out.push(pole(lod, [fx + R + ledger, -6, 0.3], [fx + R + ledger, -2, 3.0], 0.045, POLE));
    out.push(pole(lod, [fx + R + ledger, 2, 0.3], [fx + R + ledger, 6, 3.0], 0.045, POLE));
    out.push(pole(lod, [-4, sy - R - ledger, 0.3], [0, sy - R - ledger, 3.0], 0.045, POLE));
  }
  const deckZ = 3.2 + 0.05;
  if (lod < 2) {
    for (const z of levels) {
      out.push(
        pole(
          lod,
          [fx + R + ledger, ys[0] ?? 0, z],
          [fx + R + ledger, ys[ys.length - 1] ?? 0, z],
          0.05,
          POLE,
        ),
      );
      // The side ledger: in the collapsed bay the top ledgers end at the last standing pole.
      const x1 = damaged && z > 2 ? 0 : (xs[xs.length - 1] ?? 0);
      out.push(pole(lod, [xs[0] ?? 0, sy - R - ledger, z], [x1, sy - R - ledger, z], 0.05, POLE));
      if (damaged && z > 2)
        out.push(pole(lod, [4, sy - R - ledger, z], [5.0, sy - R - ledger, z], 0.05, POLE));
      if (lod === 0) for (const p of poles) out.push(lashing([p[0], p[1], z]));
    }
    // Putlogs: short bearers from the ledger into the wall under each deck.
    for (const y of ys)
      out.push(
        bar([fx, y, deckZ - 0.06], [HALF_X + WALL_T / 2 - 0.1, y, deckZ - 0.06], 0.1, 0.1, POLE),
      );
    for (const x of xs)
      out.push(
        bar([x, sy, deckZ - 0.06], [x, -(HALF_Y + WALL_T / 2) + 0.1, deckZ - 0.06], 0.1, 0.1, POLE),
      );
  }
  // Plank decks at 3.2 m on the putlogs (a thin slab at LOD2, so the far mesh keeps the deck line).
  const deckFront = { x0: HALF_X + WALL_T / 2, x1: fx + 0.2, y0: -6.3, y1: 6.3 };
  const deckSide = { x0: -4.3, x1: damaged ? 0.3 : 4.3, y0: sy - 0.2, y1: -(HALF_Y + WALL_T / 2) };
  // The boards bed a centimetre into the putlogs (their tops at deckZ − 1 cm) and break over them.
  const top = deckZ + 0.03;
  const [cx, cy] = [(deckSide.x0 + deckSide.x1) / 2, (deckSide.y0 + deckSide.y1) / 2];
  decks.push(
    place(boards(lod, deckFront.y1 - deckFront.y0, deckFront.x1 - deckFront.x0, rng, ys), {
      at: [(deckFront.x0 + deckFront.x1) / 2, 0, top],
      yaw: Math.PI / 2,
    }),
    place(
      boards(
        lod,
        deckSide.x1 - deckSide.x0,
        deckSide.y1 - deckSide.y0,
        rng,
        xs.map((x) => x - cx),
      ),
      { at: [cx, cy, top] },
    ),
  );
  if (lod < 2) {
    // Ladder from the ground up to the front deck.
    const lx = fx + 0.15;
    const foot: Vec3 = [lx + 1.0, 3.0, 0.02];
    const head: Vec3 = [lx + 0.05, 3.0, deckZ + 0.9];
    for (const s of [-0.22, 0.22])
      out.push(
        bar([foot[0], foot[1] + s, foot[2]], [head[0], head[1] + s, head[2]], 0.06, 0.08, POLE),
      );
    if (lod === 0)
      for (let i = 1; i < 12; i++) {
        const t = i / 12;
        const p: Vec3 = [
          foot[0] + (head[0] - foot[0]) * t,
          foot[1],
          foot[2] + (head[2] - foot[2]) * t,
        ];
        out.push(bar([p[0], p[1] - 0.22, p[2]], [p[0], p[1] + 0.22, p[2]], 0.04, 0.04, PLANK));
      }
    // Work on the side deck: blocks waiting and a mortar bucket.
    const dz = deckZ + 0.02;
    for (const [x, k] of [
      [-3.2, 1],
      [-2.6, 0.94],
      [-2.9, 0.97],
    ] as const)
      out.push(
        pebble(
          lod,
          [0.5, 0.36, 0.3],
          [x, sy + 0.55, dz + (x === -2.9 ? 0.3 : 0)],
          [BONE[0] * k, BONE[1] * k, BONE[2] * k],
          'stone',
        ),
      );
    out.push(
      cylinder({
        radius: 0.17,
        length: 0.3,
        segments: 10,
        at: [-1.6, sy + 0.6, dz + 0.15],
        color: IRON,
      }),
    );
    out.push(
      cylinder({
        radius: 0.15,
        length: 0.02,
        segments: 10,
        at: [-1.6, sy + 0.6, dz + 0.29],
        color: MORTAR,
      }),
    );
    out.push(...hoist(lod));
  } else out.push(bar([-2.8, -9.6, 0.03], [-4.0, -8.2, 5.3], 0.16, 0.16, POLE));
  if (damaged && lod < 2) {
    // The collapsed bay: a top ledger down on the ground, a plank hanging off the deck end, a pole
    // leaning on the wall by the breach, and a split plank on the ground.
    out.push(pole(lod, [0.2, sy - 0.2, height - 0.25], [3.6, sy - 1.2, 0.05], 0.05, POLE));
    decks.push(bar([0.3, sy + 0.4, deckZ + 0.02], [1.2, sy + 0.5, deckZ - 2.2], 0.28, 0.05, PLANK));
    if (rest) out.push(leaningPole(lod, [rest[0] + 0.3, sy - 0.9, 0], bearing(lod, rest), 0.5, R));
    decks.push(bar([2.0, sy - 0.9, 0.025], [4.0, sy - 1.3, 0.025], 0.12, 0.05, PLANK));
    decks.push(bar([2.1, sy - 0.75, 0.025], [3.5, sy - 1.0, 0.025], 0.1, 0.05, PLANK));
    // A front deck section torn loose at its −Y end, hanging down the face (reads from the front).
    decks.push(tornDeck(lod, [fx - 0.1, -6.2, deckZ], [fx + 0.55, -6.85, deckZ - 2.3], 0.9, rng));
    // The lost standard's stump, snapped and splintered, and a lashing dangling off the ledger.
    out.push(pole(lod, [2, sy, 0], [2, sy, 1.3], R, POLE));
    if (lod === 0)
      out.push(
        bar([2, sy, 1.25], [2.04, sy + 0.03, 1.62], 0.05, 0.04, POLE),
        bar([1.98, sy - 0.02, 1.25], [1.95, sy - 0.04, 1.5], 0.04, 0.03, POLE),
        tube(lod, [0.05, sy - R - ledger, 3.2], [0.12, sy - R - 0.1, 2.45], 0.012, 0.012, ROPE),
      );
  }
  // Team tarp hung from the top side ledger, its rolled head over the ledger.
  const tarp = merge([
    box({
      size: [4.2, 0.04, 1.5],
      at: [-1, sy - 0.17, height - 1.75],
      color: TEAM,
      strip: 'canvas',
    }),
    tube(
      lod,
      [-3.1, sy - 0.17, height - 0.22],
      [1.1, sy - 0.17, height - 0.22],
      0.06,
      0.06,
      teamShade(0.8),
    ),
  ]);
  return { frame: merge(out), decks: merge(decks), tarp };
}

/** Gin-pole hoist over the rear −Y tower: a leaning pole, guy rope, pulley and a hanging bucket. */
function hoist(lod: Lod): Mesh[] {
  const base: Vec3 = [-2.8, -9.6, 0.03];
  const top: Vec3 = [-4.0, -8.2, 5.3];
  const out: Mesh[] = [pole(lod, base, top, 0.08, POLE)];
  out.push(box({ size: [0.16, 0.16, 0.22], at: [top[0], top[1], top[2] - 0.2], color: IRON }));
  // Hoist rope down to the load, guy rope back to a ground stake.
  out.push(tube(lod, [top[0], top[1], top[2] - 0.2], [top[0], top[1], 4.58], 0.012, 0.012, ROPE));
  out.push(
    cylinder({ radius: 0.16, length: 0.3, segments: 8, at: [top[0], top[1], 4.45], color: WOOD }),
  );
  out.push(tube(lod, top, [0.6, -9.5, 0.3], 0.012, 0.012, ROPE));
  out.push(box({ size: [0.08, 0.08, 0.4], at: [0.6, -9.5, 0], color: POLE }));
  return out;
}

/** How far cloth hung over a pile stands off it, metres a metre of drop. (Leaning in instead, the tarps
 *  were wider at the top than at the hem, like tubs.) */
const FLARE = 0.13;

/** A team tarp thrown over a pile `w` × `d` with its top at `z`: a flat top and four skirts
 *  hanging in folds (wavy hems), each wider and farther out toward its hem, so they meet at the corners. `hang`: how far they come down,
 *  as a share of a pallet's. */
function tarp(lod: Lod, at: Vec3, w: number, d: number, z: number, rng: Rng, hang = 1): Mesh {
  // Far: one block of cloth down to the mean of its wavy hems.
  if (lod === 2)
    return box({
      size: [w + 0.18, d + 0.18, 0.95 * hang],
      at: [at[0], at[1], z + 0.04 - 0.95 * hang],
      color: TEAM,
      strip: 'canvas',
      omit: ['bottom'],
    });
  const out: Mesh[] = [
    box({ size: [w + 0.16, d + 0.16, 0.04], at: [at[0], at[1], z], color: TEAM, strip: 'canvas' }),
  ];
  const n = lod === 0 ? 7 : 4;
  for (let side = 0; side < 4; side++) {
    const len = side % 2 === 0 ? w : d;
    const drop = rng.range(0.7, 1.0) * hang;
    // Hem: a wave along the side, deeper in the middle where the cloth sags.
    // Half the skirt's width at depth `z`: as far out past the pile as its neighbour hangs there.
    const half = (z: number): number => len / 2 + 0.06 - FLARE * z;
    const prof: Vec2[] = [[-half(0), 0.02]];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const sag = dmath.sin(t * Math.PI) * 0.15 + (i % 2 === 0 ? 0 : rng.range(0.06, 0.16));
      const z = -drop - sag;
      prof.push([(2 * t - 1) * half(z), z]);
    }
    prof.push([half(0), 0.02]);
    const skirt = prism({
      profile: prof,
      depth: 0.03,
      plane: 'xz',
      color: teamShade(0.86),
      strip: 'canvas',
    });
    const yaw = (side * Math.PI) / 2;
    const off = (side % 2 === 0 ? d : w) / 2 + 0.06;
    out.push(
      place(place(skirt, { roll: dmath.atan2(FLARE, 1) }), {
        at: [at[0] - dmath.sin(yaw) * off, at[1] + dmath.cos(yaw) * off, z + 0.02],
        yaw,
      }),
    );
  }
  if (lod === 0)
    // A fold ridge across the top where the tarp was thrown.
    out.push(
      tube(
        lod,
        [at[0] - w / 2, at[1] + 0.1, z + 0.05],
        [at[0] + w / 2, at[1] - 0.05, z + 0.05],
        0.035,
        0.035,
        teamShade(0.9),
      ),
    );
  return merge(out);
}

/** A tarp dropped on the ground: ridges where it folded, its hem lying down all round. */
function crumpled(lod: Lod, w: number, d: number, rng: Rng): Mesh {
  const [n, m] = lod === 0 ? [9, 7] : lod === 1 ? [4, 3] : [2, 2];
  const lines = [0, 1, 2].map(() => ({
    a: rng.range(0, Math.PI),
    k: rng.range(3.5, 7),
    p: rng.range(0, 6),
  }));
  const b = new MeshBuilder();
  const rect = stripRect('canvas');
  const at = (i: number, j: number): Vec3 => {
    const [u, v] = [Math.min(1, Math.max(0, i / n)), Math.min(1, Math.max(0, j / m))];
    const [x, y] = [(u - 0.5) * w, (v - 0.5) * d];
    // Folds: the sharp side of a sine, fading to the hem.
    const fold = lines.reduce(
      (z, l) =>
        z +
        dmath.pow(0.5 + 0.5 * dmath.sin(l.k * (x * dmath.cos(l.a) + y * dmath.sin(l.a)) + l.p), 3),
      0,
    );
    const hem = Math.min(1, 6 * Math.min(u, 1 - u), 6 * Math.min(v, 1 - v));
    const pull = 1 - 0.12 * dmath.sin(9 * u + 4 * v) * (1 - hem);
    // The hem itself hangs to the ground: out here the earth thins to nothing. Far, the cloth is nearly
    // flat, and 3 mm lower its border would sink into the last of it.
    const foot = lod === 2 ? -0.002 : -0.005;
    return [x * pull, y * pull, hem === 0 ? foot : 0.012 + 0.075 * fold * hem];
  };
  const id = Array.from({ length: n + 1 }, (_, i) =>
    Array.from({ length: m + 1 }, (_, j) => {
      const p = at(i, j);
      const e = 0.5;
      const du = sub(at(i + e, j), at(i - e, j));
      const dv = sub(at(i, j + e), at(i, j - e));
      return b.vertex({
        p,
        n: unit(cross(du, dv)),
        uv: [
          rect.u0 + ((i / n) * w) / rect.metres,
          rect.v0 + (0.05 + (0.9 * j) / m) * (rect.v1 - rect.v0),
        ],
        color: teamShade(0.62 + 3.4 * (p[2] - 0.012)),
      });
    }),
  );
  for (let i = 0; i < n; i++)
    for (let j = 0; j < m; j++)
      b.quad(id[i]?.[j] ?? 0, id[i + 1]?.[j] ?? 0, id[i + 1]?.[j + 1] ?? 0, id[i]?.[j + 1] ?? 0);
  return b.build();
}

/** A pallet and its stacked blocks (LOD0 3 courses × 2, LOD1/2 two stepped blocks). */
function pile(lod: Lod, at: Vec3, rng: Rng): { mesh: Mesh; top: number } {
  const out: Mesh[] = [place(pallet(lod, rng), { at })];
  const tone = (): Vec3 => {
    const k = rng.range(0.9, 1.05);
    return [BONE[0] * k, BONE[1] * k, BONE[2] * k];
  };
  if (lod === 0) {
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 2; c++)
        out.push(
          pebble(
            lod,
            [0.95, 0.48, 0.45],
            [at[0], at[1] - 0.25 + c * 0.5, 0.14 + r * 0.45],
            tone(),
            'stone',
          ),
        );
    return { mesh: merge(out), top: 0.14 + 1.35 };
  }
  // As wide as the six blocks it stands for: a wider one came out through the tarp.
  out.push(pebble(lod, [0.95, 0.98, 1.35], [at[0], at[1], 0.14], tone(), 'stone'));
  return { mesh: merge(out), top: 1.49 };
}

/** Four layers of baulks and the three rows of stickers between them. */
const STACK_TOP = 4 * 0.22 + 3 * 0.04;

/** The stickered oak stack: 4 layers of 4 baulks on cross battens, ~1 m high, along Y. */
export function timberStack(lod: Lod, at: Vec3, rng: Rng): Mesh {
  const out: Mesh[] = [];
  const L = 4;
  const S = 0.22;
  // Far: no stickers to bear the layers, so the stack is one block of its full height.
  if (lod === 2)
    return box({ size: [0.94, L, 4 * S + 3 * 0.04], at: [at[0], at[1], 0], color: WOOD });
  let z = 0;
  for (let layer = 0; layer < 4; layer++) {
    if (lod === 0) {
      for (let i = 0; i < 4; i++) {
        const k = rng.range(0.85, 1.08);
        out.push(
          box({
            size: [S, L - (layer === 3 && i === 3 ? 0.6 : 0), S],
            at: [at[0] - 0.36 + i * 0.24, at[1], z],
            color: [WOOD[0] * k, WOOD[1] * k, WOOD[2] * k],
          }),
        );
      }
    } else out.push(box({ size: [0.94, L, S], at: [at[0], at[1], z], color: WOOD }));
    z += S;
    if (layer < 3) {
      // Stickers: thin battens across, so air gets between the layers.
      for (const y of [-1.6, 0, 1.6])
        out.push(box({ size: [1.0, 0.06, 0.04], at: [at[0], at[1] + y, z], color: POLE }));
      z += 0.04;
    }
  }
  return merge(out);
}

/** Setting-out: builder's profile boards at the front corners and string lines along the walls. */
function settingOut(lod: Lod): Mesh {
  const out: Mesh[] = [];
  const zs = 0.95;
  const fxL = HALF_X + WALL_T / 2 + 0.05;
  const syL = -(HALF_Y + WALL_T / 2 + 0.05);
  const board = (x: number, y: number, alongX: boolean): void => {
    for (const s of [-0.35, 0.35]) {
      const p: Vec3 = alongX ? [x + s, y, 0] : [x, y + s, 0];
      out.push(box({ size: [0.06, 0.06, 1.15], at: p, color: POLE }));
    }
    out.push(
      box({
        size: alongX ? [0.85, 0.03, 0.15] : [0.03, 0.85, 0.15],
        at: [x + (alongX ? 0 : 0.045), y + (alongX ? 0.045 : 0), zs - 0.1],
        color: PLANK,
      }),
    );
  };
  board(fxL, -(HALF_Y + PLINTH_OUT + 1.3), true);
  board(fxL, HALF_Y + PLINTH_OUT + 1.3, true);
  board(HALF_X + PLINTH_OUT + 1.3, syL, false);
  board(-2.6, syL - 0.8, false);
  if (lod === 0) {
    out.push(
      tube(
        lod,
        [fxL, -(HALF_Y + PLINTH_OUT + 1.3) + 0.045, zs],
        [fxL, HALF_Y + PLINTH_OUT + 1.3 + 0.045, zs],
        0.006,
        0.006,
        ROPE,
      ),
    );
    out.push(
      tube(
        lod,
        [HALF_X + PLINTH_OUT + 1.3 + 0.045, syL, zs],
        [-2.6 + 0.045, syL - 0.8, zs],
        0.006,
        0.006,
        ROPE,
      ),
    );
  }
  return merge(out);
}

/** A wheelbarrow at rest (tray, wheel, legs, handles), facing +X. */
function wheelbarrow(lod: Lod, at: Vec3, yaw: number): Mesh {
  const tray = prism({
    profile: [
      [-0.45, 0.32],
      [0.35, 0.32],
      [0.55, 0.62],
      [-0.6, 0.62],
    ],
    depth: 0.6,
    plane: 'xz',
    color: BARROW,
  });
  const out: Mesh[] = [
    tray,
    cylinder({
      radius: 0.2,
      length: 0.1,
      segments: lod === 0 ? 14 : 8,
      axis: 'y',
      at: [0.62, 0, 0.2],
      color: SOOT,
    }),
    ...[-0.22, 0.22].map((y) => bar([0.62, y * 0.45, 0.2], [-1.05, y, 0.55], 0.05, 0.05, ASH)),
    ...[-0.2, 0.2].map((y) => bar([-0.35, y, 0.0], [-0.35, y, 0.34], 0.05, 0.05, ASH)),
  ];
  if (lod === 0)
    out.push(
      cylinder({
        radius: 0.05,
        length: 0.5,
        segments: 8,
        axis: 'y',
        at: [0.62, 0, 0.2],
        color: IRON,
      }),
    );
  return place(merge(out), { at, yaw });
}

/** The mortar tub with a shovel standing in it. */
function mortarTub(lod: Lod, at: Vec3): Mesh {
  const out: Mesh[] = [
    cylinder({
      radius: 0.45,
      length: 0.3,
      segments: lod === 0 ? 16 : 8,
      at: [at[0], at[1], 0.15],
      color: WOOD,
    }),
    cylinder({
      radius: 0.42,
      length: 0.04,
      segments: lod === 0 ? 16 : 8,
      at: [at[0], at[1], 0.28],
      color: MORTAR,
    }),
    bar([at[0] + 0.1, at[1], 0.26], [at[0] - 0.25, at[1] + 0.2, 1.25], 0.035, 0.035, ASH),
    bar([at[0] + 0.12, at[1] - 0.01, 0.22], [at[0] + 0.06, at[1] + 0.04, 0.45], 0.22, 0.02, IRON),
  ];
  return merge(out);
}

/** Pallets under team tarps, the oak stack, setting-out, mortar tub and wheelbarrow. `raided`:
 *  one pallet tipped over the slab's broken corner, its blocks spilled. */
export function materials(lod: Lod, rng: Rng, raided = false): { piles: Mesh; tarps: Mesh } {
  const out: Mesh[] = [];
  const tarps: Mesh[] = [];
  const spots: Vec3[] = [
    [HALF_X + 2.6, 4.2, 0],
    [-1, -(HALF_Y + 2.4), 0],
    ...(raided ? [] : [[HALF_X + 2.6, -4.5, 0] as Vec3]),
  ];
  for (const at of spots) {
    const p = pile(lod, at, rng);
    out.push(p.mesh);
    tarps.push(tarp(lod, at, 0.95, 1.0, p.top, rng));
  }
  if (raided) {
    // Tipped over the broken corner: the pallet up on its edge, a block still against it.
    const tipped = merge([
      place(pallet(lod, rng), { at: [0, 0.07, 0.55], roll: Math.PI / 2 }),
      pebble(lod, [0.95, 0.45, 0.48], [0, 0.42, 0.02], BONE, 'concrete'),
    ]);
    out.push(
      settle(place(tipped, { at: [HALF_X + 2.0, -HALF_Y - 0.6, 0], yaw: 0.5, roll: 0.3 }), -PRESS),
    );
    tarps.push(
      place(crumpled(lod, 1.7, 1.4, rng), {
        at: [HALF_X + 3.2, -HALF_Y - 1.8, 0.005],
        yaw: 0.9,
      }),
    );
  }
  const oak: Vec3 = [-HALF_X - 2.2, -1, 0];
  out.push(timberStack(lod, oak, rng));
  // Oak waits a season for its roof: kept dry, its ends left open to the air.
  tarps.push(tarp(lod, oak, 0.95, 3, STACK_TOP, rng, 0.5));
  if (lod < 2) {
    out.push(settingOut(lod));
    out.push(mortarTub(lod, [HALF_X + 2.4, -1.6, 0]));
    out.push(wheelbarrow(lod, [HALF_X + 3.6, 1.6, 0], 2.2));
  }
  if (raided && lod === 2) out.push(settingOut(1));
  return { piles: merge(out), tarps: merge(tarps) };
}

/**
 * A team banner on a pole: a brass bracket carries the crossbar 14 cm in front of the pole, the
 * cloth hangs from a sewn sleeve the crossbar runs through (so it is held over a face, not an
 * edge), the faction chevron sewn onto its face; `torn` shortens it.
 */
export function banner(lod: Lod, at: Vec3, h: number, torn = false): { pole: Mesh; cloth: Mesh } {
  // Far, the crossbar lies against the pole and needs no bracket: 8 cm of brass, below a pixel.
  const bx = at[0] + (lod === 2 ? 0.075 : 0.14);
  const bz = at[2] + h - 0.15;
  const p = merge([
    tube(lod, at, [at[0], at[1], at[2] + h], 0.07, 0.06, IRON),
    ...(lod < 2
      ? [box({ size: [0.2, 0.08, 0.08], at: [at[0] + 0.07, at[1], bz - 0.04], color: BRASS })]
      : []),
    tube(lod, [bx, at[1] - 0.8, bz], [bx, at[1] + 0.8, bz], 0.04, 0.04, BRASS),
  ]);
  const len = torn ? 1.6 : 3.0;
  const cloth: Mesh[] = [
    // The sewn sleeve is a 4 cm lip: LOD2 hangs the cloth straight off the crossbar it encloses.
    ...(lod < 2
      ? [box({ size: [0.12, 1.5, 0.14], at: [bx, at[1], bz - 0.07], color: TEAM, strip: 'canvas' })]
      : []),
    lod === 0
      ? hangingCloth([bx, at[1], bz], 1.5, len, torn)
      : box({ size: [0.05, 1.5, len], at: [bx, at[1], bz - len], color: TEAM, strip: 'canvas' }),
  ];
  if (lod === 0 && !torn)
    cloth.push(
      place(chevronPlan([0, 0, 0], 0.8, 1.0, 0.3, 0.04, teamShade(0.7)), {
        at: [bx + 0.045, at[1], bz - 1.35],
        pitch: -Math.PI / 2,
      }),
    );
  return { pole: p, cloth: merge(cloth) };
}

/**
 * A banner cloth `w` wide hanging `len` from its top centre `top`, 5 cm thick: the hem frayed
 * into tongues a hand to half a metre deep (deeper when `torn`), the lower half darkened by rain
 * splash and road dirt.
 */
function hangingCloth(top: Vec3, w: number, len: number, torn: boolean): Mesh {
  const n = 7;
  const prof: Vec2[] = [
    [-w / 2, 0],
    [w / 2, 0],
  ];
  for (let i = 0; i <= n * 2; i++) {
    const y = w / 2 - (i / (n * 2)) * w;
    const deep = i % 2 === 0 ? 0 : torn ? 0.5 : 0.3;
    // Irregular tongues: every third one hangs a little lower.
    prof.push([y, -len + deep - (i % 6 === 2 ? 0.08 : 0)]);
  }
  const cloth = prism({ profile: prof, depth: 0.05, plane: 'yz', color: TEAM, strip: 'canvas' });
  const colors = new Float32Array(cloth.colors.length);
  for (let i = 0; i < colors.length; i += 3) {
    const z = cloth.positions[i + 2] ?? 0;
    const t = Math.max(0, Math.min(1, (-z - len * 0.45) / (len * 0.55)));
    colors.set(teamShade(1 - 0.6 * t), i);
  }
  return translate({ ...cloth, colors }, top);
}
