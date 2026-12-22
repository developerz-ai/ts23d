// What a collapse leaves: split stones of many sizes heaped the way they settle, charred and splintered
// beams, fallen team roof pieces half buried in grit, the lifts of scaffold still leaning on the
// standing corner, the gate's burnt frame. Every piece rests on the ground, the plinth or a piece
// already laid.

import {
  boundsOf,
  box,
  dmath,
  type Lod,
  type Mesh,
  merge,
  place,
  prism,
  type Rng,
  sweep,
  translate,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { brokenBlock } from '../_lib/rts/facets.ts';
import { BONE_DARK, TEAM, teamShade } from '../_lib/rts/style.ts';
import { onPlinth, topAt } from './fall.ts';
import { mound } from './mound.ts';
import { HALF_X, HALF_Y, PLINTH, PLINTH_OUT, WALL_T } from './plan.ts';
import {
  ASH_GREY,
  bar,
  bearing,
  CHAR,
  CHAR_SLATE,
  cross,
  GRIT,
  PLANK,
  POLE,
  PRESS,
  pole,
  ROPE,
  settle,
  sub,
  unit,
} from './timber.ts';

/** A stone already laid: its plan centre, size and top, how many lie under it, and whether another one
 *  rests on it. */
interface Laid {
  readonly x: number;
  readonly y: number;
  readonly s: number;
  readonly top: number;
  readonly mesh: Mesh;
  readonly tier: number;
  carries: boolean;
}

/**
 * A broken block of the wall: dressed faces where it was a face, pale fracture where it split (three
 * planes; a plain box far away).
 */
function shard(lod: Lod, rng: Rng, w: number, d: number, h: number, color: Vec3): Mesh {
  if (lod === 2)
    return box({ size: [w, d, h], at: [0, 0, 0], color, strip: 'concrete', omit: ['bottom'] });
  const tone = (k: number): Vec3 => [color[0] * k, color[1] * k, color[2] * k];
  return brokenBlock({
    rng,
    size: [w, d, h],
    // A pebble shows two or three breaks; more is below a pixel.
    cuts: w > 0.25 ? 4 : 2,
    // A worn arris costs four stones' triangles: only the few largest have one.
    rim: lod === 0 && w > 1.05 ? 0.025 : 0,
    strip: 'concrete',
    color: (_, n, onRim) => {
      const split = Math.max(Math.abs(n[0]), Math.abs(n[1]), Math.abs(n[2])) < 0.999;
      return tone((split ? 1.18 : 0.94) * (onRim ? 1.14 : 1));
    },
  });
}

/** A chip of stone `g` wide and `d` deep: a splinter with its ridge off the middle by `lean`. */
const chip = (g: number, d: number, lean: number, color: Vec3): Mesh =>
  prism({
    profile: [
      [-g / 2, 0],
      [g / 2, 0],
      [g * lean, g * 0.6],
    ],
    plane: 'xz',
    depth: d,
    color,
    strip: 'concrete',
  });

/**
 * Rubble: `n` broken blocks (0.3–1.1 × a full block) in heaps round `centre` within `spread`, laid the
 * way a fall settles: the big stones first in the middle of a heap, smaller ones out to its foot and
 * bedded in the hollows on top, each on a stone that carries nothing yet (never a cairn; `tiers` counts
 * what lies under each), plus gravel
 * and shards round its foot. The charred beams (LOD0/1), one leaning up onto the heap, come apart from
 * the stones so that wear never pales them. `at`: the middles of the heaps, where the caller knows what
 * fell where; without it they are spread round `centre`.
 */
export function rubble(
  lod: Lod,
  rng: Rng,
  centre: Vec3,
  spread: Vec3,
  n: number,
  floor: number,
  at?: readonly Vec2[],
): { stones: Mesh; beams: Mesh | null; tiers: readonly number[] } {
  const out: Mesh[] = [];
  const burnt: Mesh[] = [];
  const laid: Laid[] = [];
  // A heap about every two metres each way of a wide fall; a small one is a single heap.
  const heaps = at?.length || Math.max(1, Math.round((spread[0] * spread[1]) / 6));
  const strewn = Array.from({ length: heaps }, (_, i): Vec2 => {
    const a = (i / heaps) * Math.PI * 2 + rng.range(-0.5, 0.5);
    const k = heaps === 1 ? 0 : rng.range(0.45, 0.8);
    return [centre[0] + dmath.cos(a) * spread[0] * k, centre[1] + dmath.sin(a) * spread[1] * k];
  });
  const hearts = at?.length ? at : strewn;
  const base = Math.ceil(n * 0.62);
  const held = (v: number, half: number): number => {
    const m = half + PLINTH_OUT - 0.3;
    return floor > 0 ? Math.max(-m, Math.min(m, v)) : v;
  };
  for (let i = 0; i < n; i++) {
    const heart = hearts[i % heaps] ?? [centre[0], centre[1]];
    // How far out in its own heap this stone lies: 0 the first, 1 the last of the bottom layer.
    const far = Math.min(1, Math.floor(i / heaps) / Math.max(1, base / heaps));
    const upper = i >= base;
    // LOD2 keeps only the big pieces: a far heap reads by its largest blocks.
    const size = lod === 2 ? rng.range(0.7, 1) : rng.range(0.75, 1.05) * (1 - 0.65 * far);
    const s = 1.1 * (upper ? rng.range(0.3, 0.62) : size);
    const k = rng.range(0.6, 1.0);
    const h = s * rng.range(0.45, 0.75);
    const chunk = shard(lod, rng, s, s * rng.range(0.6, 1.1), h, [
      BONE_DARK[0] * k,
      BONE_DARK[1] * k,
      BONE_DARK[2] * k,
    ]);
    const free = laid.filter(
      (l) => l.tier === 0 && !l.carries && l.s > s * 0.9 && l.top - floor < spread[2],
    );
    const on = upper ? (free[rng.int(0, Math.max(0, free.length - 1))] ?? null) : null;
    if (on) on.carries = true;
    const tilt = on || floor > 0 ? 0.3 : 0.06;
    const a = rng.range(0, Math.PI * 2);
    const reach = on
      ? on.s * rng.range(0.1, 0.35)
      : far === 0
        ? 0
        : (0.35 + 1.25 * far * rng.range(0.7, 1.15)) * (at && floor === 0 ? 0.55 : 1);
    // A stone of a heap on the plinth has the plinth under its middle, never the air beside it.
    const x = held((on ? on.x : heart[0]) + dmath.cos(a) * reach, HALF_X);
    const y = held((on ? on.y : heart[1]) + dmath.sin(a) * reach, HALF_Y);
    const m = place(chunk, {
      at: [x, y, 0],
      yaw: rng.range(0, Math.PI),
      // On bare ground a stone lies on its face; only a floor of rubble holds one at a tilt.
      pitch: rng.range(-tilt, tilt),
      roll: rng.range(-tilt, tilt),
    });
    // Bedded deep enough that a tilted, broken piece still sits on a face, not a corner.
    const bed = Math.max(0.1, h * 0.5);
    // The broken stone below is lower at its edge than at its crown: lie on what is there.
    const under = on ? Math.min(on.top, topAt(on.mesh, x, y) ?? floor + bed) : floor;
    const done = settle(m, on ? under - bed : floor - (floor > 0 ? 0.12 * h + 0.03 : PRESS));
    laid.push({
      x,
      y,
      s,
      top: boundsOf(done).max[2],
      mesh: done,
      tier: on ? on.tier + 1 : 0,
      carries: false,
    });
    out.push(done);
  }
  if (lod === 0)
    // Gravel and shards round every heap's foot, bedded a centimetre into the floor.
    for (let i = 0; i < Math.round(n * (at ? 2.4 : 1.4)); i++) {
      const g = rng.range(0.07, 0.22);
      const k = rng.range(0.55, 1.0);
      const a = rng.range(0, Math.PI * 2);
      const r = rng.range(0.6, 1.25);
      const heart = at?.[i % heaps];
      const [gx, gy] = heart
        ? [heart[0] + dmath.cos(a) * r * 1.5, heart[1] + dmath.sin(a) * r * (floor > 0 ? 1.5 : 0.8)]
        : [centre[0] + dmath.cos(a) * spread[0] * r, centre[1] + dmath.sin(a) * spread[1] * r];
      // What rolled off the plinth, or up against it, is not in this heap.
      if (at && onPlinth(gx, gy, 0.25) !== floor > 0) continue;
      out.push(
        settle(
          place(
            chip(g, g * rng.range(0.6, 1), rng.range(-0.3, 0.3), [
              BONE_DARK[0] * k,
              BONE_DARK[1] * k,
              BONE_DARK[2] * k,
            ]),
            {
              at: [held(gx, HALF_X), held(gy, HALF_Y), 0],
              yaw: rng.range(0, Math.PI),
              roll: rng.range(-0.15, 0.15),
            },
          ),
          floor - PRESS,
        ),
      );
    }
  if (lod < 2) {
    const beams = Math.max(3, Math.round(n / 12));
    for (let i = 0; i < beams; i++) {
      const len = rng.range(2.5, 4);
      const beam = merge([
        box({ size: [len, 0.24, 0.24], at: [0, 0, -0.12], color: CHAR }),
        ...(lod === 0
          ? [
              box({ size: [0.5, 0.07, 0.08], at: [len / 2 + 0.2, 0.05, -0.02], color: CHAR }),
              box({ size: [0.35, 0.06, 0.07], at: [len / 2 + 0.12, -0.07, -0.1], color: CHAR }),
            ]
          : []),
      ]);
      const m = place(beam, {
        at: [
          centre[0] + rng.range(-0.5, 0.5) * spread[0],
          centre[1] + rng.range(-0.5, 0.5) * spread[1],
          0,
        ],
        yaw: rng.range(0, Math.PI),
        pitch: rng.range(-0.04, 0.04),
      });
      burnt.push(settle(m, floor - (floor > 0 ? 0.06 : PRESS)));
    }
    // One beam leaning up onto the tallest piece of the heap.
    const top = laid.reduce(
      (a, b) => (b.top > a.top ? b : a),
      laid[0] ?? { x: 0, y: 0, s: 1, top: floor, carries: false },
    );
    if (top.top - floor > 0.5) {
      const foot: Vec3 = [top.x + 2.2, top.y - 1.0, floor + 0.095];
      burnt.push(bar(foot, [top.x, top.y, top.top + 0.06], 0.22, 0.22, CHAR));
    }
  }
  return {
    stones: merge(out),
    beams: burnt.length ? merge(burnt) : null,
    tiers: laid.map((l) => l.tier),
  };
}

/** The near pieces' weathered mean: dark red under 60 % salt-ash dust and bare chips. */
const ASH_SLAB: Vec3 = [0.36, 0.31, 0.24];

const recolour = (m: Mesh, c: Vec3): Mesh => {
  const colors = new Float32Array(m.colors.length);
  for (let i = 0; i < colors.length; i += 3) colors.set(c, i);
  return { ...m, colors };
};

/** Recolour a box by its faces: tops `k`, sides and undersides darker (dirt, soot, shadow). */
function undersides(m: Mesh, top: number, under: number): Mesh {
  const colors = new Float32Array(m.colors.length);
  for (let i = 0; i < colors.length; i += 3)
    colors.set(teamShade((m.normals[i + 2] ?? 0) > 0.5 ? top : under), i);
  return { ...m, colors };
}

/**
 * Fallen team roof: broken pieces (deck with its slates still on), tilted where they slid off
 * the heap, darker on every face but the top. Every other piece is burnt black; near, ash lies on
 * the rest and grit drifts at their foot: all of that goes in `grit` (not team-painted). Far
 * (LOD2) keeps four tilted pieces with the value the near ones show once weathered: two burnt,
 * two ash-grey with a red fleck each as a colour block, so nothing pops at the switch.
 */
export function fallenSlabs(
  lod: Lod,
  rng: Rng,
  floor: number,
  /** 'tarp': a site that never had a roof leaves torn team tarps instead. */
  kind: 'roof' | 'tarp' = 'roof',
): { slabs: Mesh; grit: Mesh | null } {
  const out: Mesh[] = [];
  const grit: Mesh[] = [];
  const n = lod === 2 ? 4 : 6;
  const tarp = kind === 'tarp';
  for (let i = 0; i < n; i++) {
    const w = rng.range(1.0, 1.9);
    const d = rng.range(1.2, 2.4);
    // Every other roof piece burnt through to black (not team any more); near, the rest are
    // charred and dust-coated so the red reads buried, not painted (top 35-50%, edges 22%).
    const burnt = i % 2 === 1;
    const piece = box({
      size: tarp ? [w * 0.9, d * 0.8, 0.04] : [w, d, 0.16],
      at: [0, 0, tarp ? -0.02 : -0.08],
      color: burnt ? CHAR_SLATE : TEAM,
      strip: tarp ? 'canvas' : 'slate',
    });
    const ashen = lod === 2 && !burnt;
    const slab = burnt
      ? piece
      : ashen
        ? recolour(piece, ASH_SLAB)
        : undersides(piece, rng.range(0.3, 0.45), 0.2);
    const pose = {
      at: [rng.range(-3, 3), rng.range(-4.5, 4.5), 0] as Vec3,
      yaw: rng.range(0, Math.PI),
      roll: rng.range(0.08, tarp ? 0.15 : 0.3),
      pitch: rng.range(-0.1, 0.1),
    };
    const turned = place(slab, pose);
    const dz = floor - 0.05 - boundsOf(turned).min[2];
    const placed = translate(turned, [0, 0, dz]);
    (burnt || ashen ? grit : out).push(placed);
    if (ashen)
      // The red still showing through the ash: a fleck proud of the piece's top.
      for (const [fx, fy] of [[-0.18, 0.15]] as const) {
        const fleck = box({
          size: [w * 0.3, d * 0.25, 0.02],
          at: [w * fx, d * fy, (tarp ? 0.02 : 0.08) - 0.005],
          color: teamShade(0.5),
          strip: tarp ? 'canvas' : 'slate',
          omit: ['bottom'],
        });
        out.push(translate(place(fleck, pose), [0, 0, dz]));
      }
    if (lod === 0) {
      // Ash lying on a roof piece itself (its upper half), and a drift of grit at its low edge.
      const ash = mound(lod, rng, {
        at: [w * rng.range(-0.1, 0.1), d * 0.12, 0.078],
        r: [w * rng.range(0.28, 0.42), d * rng.range(0.22, 0.34)],
        h: 0.045,
        color: ASH_GREY,
        edge: CHAR_SLATE,
      });
      if (!tarp) grit.push(translate(place(ash, pose), [0, 0, dz]));
      const b = boundsOf(placed);
      grit.push(
        mound(lod, rng, {
          at: [
            b.min[0] + (b.max[0] - b.min[0]) * rng.range(0.3, 0.7),
            b.min[1] + (b.max[1] - b.min[1]) * rng.range(0.3, 0.7),
            floor + 0.004,
          ],
          r: [rng.range(0.6, 1.1), rng.range(0.5, 0.85)],
          h: rng.range(0.09, 0.15),
          color: GRIT,
          edge: ASH_GREY,
        }),
      );
    }
  }
  return { slabs: merge(out), grit: grit.length ? merge(grit) : null };
}

/**
 * A lift of scaffold that came down whole: two standards `gap` apart, their ledgers still lashed on
 * and a few boards slid down against the lower one, leaning from `foot` (its middle, on the ground)
 * over the arris `rest` of a wall. The poles run on past the arris, so the wall carries them.
 */
export function fallenLift(
  lod: Lod,
  foot: Vec3,
  rest: Vec3,
  gap: number,
  over: number,
  rng: Rng,
): Mesh {
  const d = sub(rest, foot);
  const up = unit(d);
  const reach = dmath.hypot(...d);
  // Along the wall: square to the lean and level.
  const side = unit(cross([0, 0, 1], up));
  const out = cross(up, side);
  const R = 0.06;
  // The pole's own radius lies on the arris, so its skin touches the stone.
  const at = (s: number, t: number, lift = 0): Vec3 =>
    [0, 1, 2].map(
      (k) => (foot[k] ?? 0) + (side[k] ?? 0) * s + (up[k] ?? 0) * t + (out[k] ?? 0) * (R + lift),
    ) as unknown as Vec3;
  const parts: Mesh[] = [];
  for (const [i, s] of [-gap / 2, gap / 2].entries())
    parts.push(pole(lod, at(s, 0), at(s * 0.94, reach + over * (i === 0 ? 1 : 0.55)), R, POLE));
  if (lod === 2) return merge(parts);
  for (const [i, t] of [0.32, 0.82].entries()) {
    const z = reach * t;
    parts.push(
      pole(lod, at(-gap / 2 - 0.35, z, R), at(gap / 2 + 0.3, z + (i ? 0.12 : 0), R), 0.045, POLE),
    );
    if (lod === 0)
      for (const s of [-gap / 2, gap / 2]) {
        const a = at(s, z - 0.07);
        const b = at(s, z + 0.07);
        parts.push(
          sweep({ section: { radius: 0.082, segments: 8 }, path: [a, b], color: ROPE, caps: true }),
        );
      }
  }
  // Boards that slid off the deck and lie on the ledgers (poles' radius, a ledger, half a board).
  const onLedger = R + 0.045 + 0.02;
  for (let i = 0; i < (lod === 0 ? 3 : 2); i++) {
    const s = -gap * 0.28 + i * 0.3;
    const lean = rng.range(-0.18, 0.18);
    const [a, b] = [at(s, 0.12, onLedger), at(s + lean, reach * rng.range(0.86, 1.02), onLedger)];
    parts.push(bar(a, b, 0.23, 0.045, i === 1 ? CHAR : PLANK));
  }
  return merge(parts);
}

/**
 * The scaffold's wreck in a ruin: a lift leaning on each face of the standing corner, whose courses
 * reach `cornerTop`, and the jumble that slid down the side: poles and boards lying together along
 * the wall's foot, not scattered across the ground.
 */
export function scaffoldWreck(lod: Lod, rng: Rng, cornerTop: number): Mesh {
  const [fx, fy] = [HALF_X + WALL_T / 2, HALF_Y + WALL_T / 2];
  const out: Mesh[] = [
    fallenLift(
      lod,
      [fx + 2.0, -6.0, 0],
      bearing(lod, [fx, -6.0, cornerTop]),
      1.5,
      0.9,
      rng.fork('front'),
    ),
    fallenLift(
      lod,
      [3.75, -(fy + 1.6), 0],
      bearing(lod, [3.75, -fy, cornerTop]),
      1.4,
      1.1,
      rng.fork('side'),
    ),
  ];
  const n = lod === 2 ? 2 : lod === 1 ? 5 : 9;
  for (let i = 0; i < n; i++) {
    const s = rng.fork(`jumble_${i}`);
    const len = s.range(1.8, 3.6);
    // Along the side wall's foot, near enough parallel to it, each a hand further out.
    const x = s.range(-3.2, 0.6);
    const y = -(HALF_Y + PLINTH_OUT + 0.25 + i * 0.17);
    const yaw = s.range(-0.22, 0.22);
    const [c, k] = [dmath.cos(yaw) * (len / 2), dmath.sin(yaw) * (len / 2)];
    const z = 0.05 + (i % 3 === 2 ? 0.08 : 0);
    const [a, b]: [Vec3, Vec3] = [
      [x - c, y - k, z],
      [x + c, y + k, z + (i % 3 === 2 ? 0.06 : 0)],
    ];
    const tone = i % 4 === 1 ? CHAR : i % 2 === 0 ? POLE : PLANK;
    out.push(
      settle(i % 2 === 0 ? pole(lod, a, b, 0.055, tone) : bar(a, b, 0.23, 0.045, tone), -0.01),
    );
  }
  return merge(out);
}

/** The wall's outer face distance from the hall centre along X / Y. */
export const FACE = { x: HALF_X + WALL_T / 2, y: HALF_Y + WALL_T / 2, z: PLINTH } as const;

/**
 * The gate's charred door frame still standing in a ruin, its vertical: one post whole, one snapped,
 * the lintel sagging from one to the other. Feet on `floor`.
 */
export function charredFrame(lod: Lod, floor: number): Mesh {
  const s = 0.24;
  const post = (x: number, y: number, h: number): Mesh =>
    box({ size: [s, s, h], at: [x, y, floor - 0.02], color: CHAR });
  // Posts stand 30 cm in from the opening's stone jambs (a frame, not a slit against them).
  const x = HALF_X + 0.05;
  const y = 1.6;
  const out: Mesh[] = [post(x, -y, 3.4), post(x, y, 2.3)];
  // The lintel rests on the whole post's top and drops onto the snapped one.
  out.push(bar([x, -y - s / 2, floor + 3.38], [x, y + s / 2, floor + 2.28], s, s, CHAR, 0.1));
  if (lod === 0)
    // Splintered tip on the snapped post.
    out.push(
      bar([x, y, floor + 2.25], [x + 0.05, y + 0.05, floor + 2.6], 0.08, 0.06, CHAR),
      bar([x, y - 0.05, floor + 2.25], [x - 0.04, y - 0.07, floor + 2.48], 0.06, 0.05, CHAR),
    );
  return merge(out);
}
