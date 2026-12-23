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
import { CORE } from './stone.ts';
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

/** The yard beside the long walls is narrow: a throw runs out along the wall, and ends at its edge. */
export const YARD = { edge: 8.7, spread: [1.35, 0.6] } as const;
const inYard = (y: number, half: number): number =>
  Math.max(-YARD.edge + half, Math.min(YARD.edge - half, y));

/** A stone that came to rest a hand off the plinth's side leans on it: no slit between the two. */
function againstPlinth(m: Mesh): Mesh {
  const { min, max } = boundsOf(m);
  const [px, py] = [HALF_X + PLINTH_OUT, HALF_Y + PLINTH_OUT];
  if (max[0] < -px || min[0] > px) return m;
  const [front, back] = [-py - max[1], min[1] - py];
  const near = (gap: number): boolean => gap > -0.1 && gap < 0.16;
  // Its widest girth is not where the plinth's edge is: it leans in by a hand.
  if (near(front)) return translate(m, [0, front + 0.14, 0]);
  return near(back) ? translate(m, [0, -back - 0.14, 0]) : m;
}

/** Which way a blow threw the stones of a heap: big ones dropped first, small ones flew on. */
export interface Fan {
  /** Direction in plan, radians, and half the opening of the fan. */
  readonly way: number;
  readonly open: number;
  /** How far the last stone of the bottom layer lies from the heart (m). */
  readonly reach: number;
  /** Height of the grit the stones came down on, at (x, y). */
  readonly bank?: (x: number, y: number) => number;
}

/** A stone already laid: its plan centre, size and top, how many lie under it, and whether another one
 *  rests on it. */
export interface Laid {
  readonly x: number;
  readonly y: number;
  readonly s: number;
  readonly top: number;
  readonly mesh: Mesh;
  readonly tier: number;
  carries: boolean;
}

/** Is there no room at `p` for a stone of size `s` beside those on the ground already? */
const crowded = (laid: readonly Laid[], [px, py]: Vec2, s: number): boolean =>
  laid.some((l) => l.tier === 0 && dmath.hypot(px - l.x, py - l.y) < 0.43 * (l.s + s));

/** The middle of a stone in a heap on the plinth lies over it, never over the air beside it. */
const onSlab = (v: number, half: number): number => {
  const m = half + PLINTH_OUT - 0.3;
  return Math.max(-m, Math.min(m, v));
};

/**
 * Where a thrown stone comes to rest: out along its own way from the heart, `out` (0…1) of the reach, and
 * on past what lies there. The further it flew the smaller it is, whatever stopped it.
 */
function landing(
  laid: readonly Laid[],
  heart: Vec2,
  fan: Fan,
  floor: number,
  out: number,
  rng: Rng,
): { readonly x: number; readonly y: number; readonly s: number } {
  const way = fan.way + fan.open * rng.range(-1, 1);
  const grown = rng.range(0.78, 1.08);
  const [kx, ky] = floor === 0 ? YARD.spread : [1, 1];
  const [dx, dy] = [dmath.cos(way) * kx, dmath.sin(way) * ky];
  for (let r = (0.05 + 0.8 * out) * fan.reach; ; r += 0.1) {
    const flown = Math.min(1, (r * dmath.hypot(dx, dy)) / (1.1 * fan.reach));
    const s = 1.1 * grown * (1 - 0.84 * flown);
    const [px, py] = [heart[0] + dx * r, heart[1] + dy * r];
    const x = floor === 0 ? px : onSlab(px, HALF_X);
    // Where the yard ends they do not line up along it.
    const y = floor === 0 ? inYard(py, 0.6 * s + 1.4 * (1.08 - grown)) : onSlab(py, HALF_Y);
    if (r > 1.2 * fan.reach || !crowded(laid, [x, y], s)) return { x, y, s };
  }
}

/**
 * A broken block of the wall: dressed faces where it was a face, pale fracture where it split (three
 * planes; a plain box far away).
 */
function shard(lod: Lod, rng: Rng, w: number, d: number, h: number, color: Vec3): Mesh {
  if (lod === 2)
    return box({ size: [w, d, h], at: [0, 0, 0], color, strip: 'concrete', omit: ['bottom'] });
  const tone = (k: number): Vec3 => [color[0] * k, color[1] * k, color[2] * k];
  const core = rng.range(0.82, 1.08);
  return brokenBlock({
    rng,
    size: [w, d, h],
    // A pebble shows two or three breaks; more is below a pixel.
    cuts: lod === 0 && w > 0.42 ? 4 : 2,
    // A worn arris costs four stones' triangles: only the few largest have one.
    rim: lod === 0 && w > 1.05 ? 0.025 : 0,
    strip: 'concrete',
    color: (_, n, onRim) => {
      const split = Math.max(Math.abs(n[0]), Math.abs(n[1]), Math.abs(n[2])) < 0.999;
      // Its weathered skin where it was a face, its pale core where it broke.
      if (split) return [CORE[0] * core, CORE[1] * core, CORE[2] * core];
      return tone(onRim ? 0.95 : 0.76);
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
 * fell where; without it they are spread round `centre`. `fan`: they were thrown, not dropped: each
 * lies that way from the heart, the smaller the further.
 */
export function rubble(
  lod: Lod,
  rng: Rng,
  centre: Vec3,
  spread: Vec3,
  n: number,
  floor: number,
  at?: readonly Vec2[],
  fan?: Fan,
): {
  stones: Mesh;
  beams: Mesh | null;
  /** The same beams one by one, without their splinters: what a far fall keeps of them. */
  logs: readonly Mesh[];
  tiers: readonly number[];
  /** Every stone as it lies (tests). */
  laid: readonly Laid[];
} {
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
  const held = (v: number, half: number): number => (floor > 0 ? onSlab(v, half) : v);
  for (let i = 0; i < n; i++) {
    const heart = hearts[i % heaps] ?? [centre[0], centre[1]];
    // How far out in its own heap this stone lies: 0 the first, 1 the last of the bottom layer.
    const far = Math.min(1, Math.floor(i / heaps) / Math.max(1, base / heaps));
    const upper = i >= base;
    // LOD2 keeps only the big pieces: a far heap reads by its largest blocks.
    const size = lod === 2 ? rng.range(0.7, 1) : rng.range(0.75, 1.05) * (1 - 0.65 * far);
    const thrown =
      fan && !upper ? landing(laid, heart, fan, floor, far * rng.range(0.85, 1.1), rng) : null;
    const s = thrown?.s ?? 1.1 * (upper ? rng.range(0.3, 0.62) : size);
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
    // A far stone has no underside: it lies nearly flat, every edge of it in what it lies on.
    const tilt = on || floor > 0 ? (lod === 2 ? 0.06 : 0.3) : lod === 2 ? 0 : 0.06;
    const a = rng.range(0, Math.PI * 2);
    const reach = on
      ? on.s * rng.range(0.1, 0.35)
      : far === 0
        ? 0
        : (0.35 + 1.25 * far * rng.range(0.7, 1.15)) * (at && floor === 0 ? 0.55 : 1);
    // A stone of a heap on the plinth has the plinth under its middle, never the air beside it.
    const spot = (r: number): Vec2 => [
      held((on ? on.x : heart[0]) + dmath.cos(a) * r, HALF_X),
      floor > 0
        ? onSlab((on ? on.y : heart[1]) + dmath.sin(a) * r, HALF_Y)
        : inYard((on ? on.y : heart[1]) + dmath.sin(a) * r, s * 0.62),
    ];
    // Side by side, never one stone grown into another: it rolls on until there is room.
    let roll = 0;
    while (!on && !thrown && roll < 2.4 && crowded(laid, spot(reach + roll), s)) roll += 0.12;
    const [x, y] = thrown ? [thrown.x, thrown.y] : spot(reach + roll);
    const yaw = rng.range(0, Math.PI);
    // On bare ground a stone lies on its face; only a floor of rubble holds one at a tilt.
    const [nod, lean] = [rng.range(-tilt, tilt), rng.range(-tilt, tilt)];
    const m = place(chunk, { at: [x, y, 0], yaw, pitch: nod, roll: lean });
    // Bedded deep enough that a tilted, broken piece still sits on a face, not a corner.
    const bed = Math.max(0.1, h * 0.5);
    // The broken stone below is lower at its edge than at its crown: lie on what is there. Where it is
    // too narrow to be under this one's middle, this one fell past it and lies on the ground.
    const seat = on ? topAt(on.mesh, x, y) : null;
    const bank = fan?.bank?.(x, y) ?? 0;
    const shallow = floor > 0 || bank > 0.12 ? 0.12 * h + 0.03 : PRESS;
    // Without an underside (LOD2) the corner it is tilted up by goes under as well.
    const rise = s * (dmath.sin(Math.abs(nod)) + 1.1 * dmath.sin(Math.abs(lean)));
    const sunk = lod === 2 && floor > 0 ? Math.max(shallow, rise + 0.005) : shallow;
    const dropped = settle(m, seat === null ? floor + bank - sunk : seat - bed);
    const done = floor === 0 && seat === null ? againstPlinth(dropped) : dropped;
    if (on && seat !== null) on.carries = true;
    laid.push({
      x,
      y: y + boundsOf(done).min[1] - boundsOf(dropped).min[1],
      s,
      top: boundsOf(done).max[2],
      mesh: done,
      tier: on && seat !== null ? on.tier + 1 : 0,
      carries: false,
    });
    out.push(done);
  }
  if (lod === 0)
    // Gravel and shards round every heap's foot, bedded a centimetre into the floor.
    for (let i = 0; i < Math.round(n * (at ? 2.4 : fan ? 2 : 1.4)); i++) {
      const g = rng.range(0.07, 0.22);
      const k = rng.range(0.55, 1.0);
      const a = fan ? fan.way + fan.open * 1.15 * rng.range(-1, 1) : rng.range(0, Math.PI * 2);
      const r = rng.range(0.6, 1.25);
      const heart = at?.[i % heaps];
      const [gx, gy] = fan
        ? floor === 0
          ? [
              centre[0] + dmath.cos(a) * r * fan.reach * YARD.spread[0],
              inYard(centre[1] + dmath.sin(a) * r * fan.reach * YARD.spread[1], g),
            ]
          : [centre[0] + dmath.cos(a) * r * fan.reach, centre[1] + dmath.sin(a) * r * fan.reach]
        : heart
          ? [
              heart[0] + dmath.cos(a) * r * 1.5,
              heart[1] + dmath.sin(a) * r * (floor > 0 ? 1.5 : 0.8),
            ]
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
          floor + (fan?.bank?.(gx, gy) ?? 0) - PRESS,
        ),
      );
    }
  const logs: Mesh[] = [];
  if (lod < 2) {
    const beams = Math.max(3, Math.round(n / 12));
    for (let i = 0; i < beams; i++) {
      const len = rng.range(2.5, 4);
      const log = box({ size: [len, 0.24, 0.24], at: [0, 0, -0.12], color: CHAR });
      const beam = merge([
        log,
        ...(lod === 0
          ? [
              box({ size: [0.5, 0.07, 0.08], at: [len / 2 + 0.2, 0.05, -0.02], color: CHAR }),
              box({ size: [0.35, 0.06, 0.07], at: [len / 2 + 0.12, -0.07, -0.1], color: CHAR }),
            ]
          : []),
      ]);
      const pose = {
        at: [
          centre[0] + rng.range(-0.5, 0.5) * spread[0],
          centre[1] + rng.range(-0.5, 0.5) * spread[1],
          0,
        ] as Vec3,
        yaw: fan ? fan.way + rng.range(-0.7, 0.7) : rng.range(0, Math.PI),
        pitch: rng.range(-0.04, 0.04),
      };
      const m = place(beam, pose);
      // Outside, no end of it lies past the yard.
      const { min, max } = boundsOf(m);
      const over = Math.max(0, max[1] - YARD.edge - 0.2) + Math.min(0, min[1] + YARD.edge + 0.2);
      if (floor > 0) {
        burnt.push(settle(m, floor - 0.06));
        logs.push(settle(place(log, pose), floor - 0.06));
      } else {
        const down = floor - PRESS - min[2];
        for (const [mesh, to] of [
          [m, burnt],
          [place(log, pose), logs],
        ] as const)
          to.push(translate(mesh, [0, -over, down]));
      }
    }
    // One beam leaning up onto the tallest piece of the heap.
    const top = laid.reduce(
      (a, b) => (b.top > a.top ? b : a),
      laid[0] ?? { x: 0, y: 0, s: 1, top: floor, carries: false },
    );
    if (!fan && top.top - floor > 0.5) {
      // Its foot on the open floor, toward the middle of the fall.
      const [dx, dy] = [centre[0] - top.x, centre[1] - top.y];
      const l = dmath.hypot(dx, dy);
      const [ux, uy] = l > 0.5 ? [dx / l, dy / l] : [0.8, -0.6];
      const foot: Vec3 = [top.x + ux * 2.7, top.y + uy * 2.7, floor + 0.095];
      const leaning = bar(foot, [top.x, top.y, top.top + 0.06], 0.22, 0.22, CHAR);
      burnt.push(leaning);
      logs.push(leaning);
    }
  }
  return {
    stones: merge(out),
    beams: burnt.length ? merge(burnt) : null,
    logs,
    tiers: laid.map((l) => l.tier),
    laid,
  };
}

/** The blocks of `lump` as they were laid: still bonded, so no daylight through a joint. */
export function bonded(lod: Lod, rng: Rng): Mesh[] {
  const [t, h] = [WALL_T * 0.9, 0.5];
  // Blocks as [start, length] along each course; the upper course breaks joint over the lower.
  const rows: readonly (readonly Vec2[])[] = [
    [
      [0, 0.97],
      [0.97, 0.72],
    ],
    [[0.36, 0.95]],
  ];
  return rows.flatMap((row, r) =>
    row.map(([from, len]) => {
      const k = rng.range(0.74, 0.92);
      const skin: Vec3 = [BONE_DARK[0] * k, BONE_DARK[1] * k, BONE_DARK[2] * k];
      const block =
        lod === 0
          ? brokenBlock({
              rng,
              size: [len, h, t],
              cuts: 1,
              rim: 0.02,
              strip: 'concrete',
              color: (_, n, onRim) =>
                Math.max(Math.abs(n[0]), Math.abs(n[1]), Math.abs(n[2])) < 0.999
                  ? CORE
                  : [
                      skin[0] * (onRim ? 0.92 : 1),
                      skin[1] * (onRim ? 0.92 : 1),
                      skin[2] * (onRim ? 0.92 : 1),
                    ],
            })
          : box({ size: [len, h, t], at: [0, 0, -t / 2], color: skin, strip: 'concrete' });
      return translate(block, [from + len / 2 - 0.85, (r - 0.5) * h, 0]);
    }),
  );
}

/** A piece of wall that came down in one: two courses still bonded, on the ground on its back. */
export function lump(lod: Lod, rng: Rng, at: Vec3, yaw: number): Mesh {
  // Tipped off the heap's flank, one edge in the ground.
  const tipped = place(merge(bonded(lod, rng)), { at, yaw, roll: 0.5, pitch: 0.12 });
  return settle(tipped, at[2] - PRESS);
}

/**
 * A rafter flung out with the wall: its foot on the ground, its back across the arris `rest` of the
 * stones left standing, its broken end `over` metres past it in the air.
 */
export function flungRafter(foot: Vec3, rest: Vec3, over: number): Mesh {
  const [w, h] = [0.16, 0.22];
  const up = unit(sub(rest, foot));
  const out = cross(up, unit(cross([0, 0, 1], up)));
  // Its underside lies on the arris, a centimetre crushed.
  const on = (p: Vec3, t: number): Vec3 => [
    p[0] + out[0] * (h / 2 - 0.01) + up[0] * t,
    p[1] + out[1] * (h / 2 - 0.01) + up[1] * t,
    p[2] + out[2] * (h / 2 - 0.01) + up[2] * t,
  ];
  return bar(on(foot, 0), on(rest, over), w, h, CHAR);
}

/** A broken slate, `s` wide: a corner or an end gone, three fingers thick far too heavy to blow about. */
const brokenSlate = (rng: Rng, s: number, color: Vec3): Mesh =>
  prism({
    profile: [
      [-s / 2, -s * rng.range(0.35, 0.6)],
      [s / 2, -s * rng.range(0.3, 0.6)],
      [s * rng.range(0.2, 0.5), s * rng.range(0.1, 0.5)],
      [-s * rng.range(0.1, 0.5), s * rng.range(0.3, 0.7)],
    ],
    plane: 'xy',
    depth: 0.03,
    color,
    strip: 'slate',
  });

/**
 * Broken slates where they landed: under the eaves of the open stretch, thinning out either way along the
 * wall's foot and out over the yard. Red ones are the faction's still; the rest burnt.
 */
export function fallenSlates(
  lod: Lod,
  rng: Rng,
  heart: Vec2,
  along: number,
  out: number,
): { red: Mesh | null; burnt: Mesh | null } {
  if (lod === 2) return { red: null, burnt: null };
  const red: Mesh[] = [];
  const burnt: Mesh[] = [];
  const n = lod === 0 ? 26 : 8;
  for (let i = 0; i < n; i++) {
    // Two draws multiplied: thick in the middle, thin at the ends.
    const u = rng.range(-1, 1) * rng.range(0.25, 1);
    const v = rng.next() * rng.next();
    const char = rng.next() < 0.35;
    const color = char ? CHAR_SLATE : teamShade(rng.range(0.4, 0.85));
    const slate = place(brokenSlate(rng, rng.range(0.2, 0.46), color), {
      at: [heart[0] + u * along, heart[1] - v * out, 0],
      yaw: rng.range(0, Math.PI * 2),
      roll: rng.range(-0.12, 0.12),
      pitch: rng.range(-0.12, 0.12),
    });
    (char ? burnt : red).push(settle(slate, -PRESS));
  }
  return { red: red.length ? merge(red) : null, burnt: burnt.length ? merge(burnt) : null };
}

/** Recolour a box by its faces: tops `k`, sides and undersides darker (dirt, soot, shadow). */
function undersides(m: Mesh, top: number, under: number): Mesh {
  const colors = new Float32Array(m.colors.length);
  for (let i = 0; i < colors.length; i += 3)
    colors.set(teamShade((m.normals[i + 2] ?? 0) > 0.5 ? top : under), i);
  return { ...m, colors };
}

/**
 * A piece of roof as it came down (local, its underside on z = −0.1): splintered boards with the courses
 * still nailed on, slates lost from its edges, the rest askew. `red`: the faction's paint; the boards,
 * and every slate of a `burnt` piece, are nobody's any more.
 */
export function roofPiece(
  lod: Lod,
  rng: Rng,
  w: number,
  d: number,
  burnt: boolean,
): { red: Mesh[]; bare: Mesh[] } {
  const red: Mesh[] = [];
  const bare: Mesh[] = [];
  // The boards run across the slope and broke each at its own length.
  const boards = lod === 0 ? 4 : 2;
  for (let i = 0; i < boards; i++) {
    const [l, x] = [w * rng.range(0.82, 1.18), rng.range(-0.1, 0.1) * w];
    bare.push(
      box({
        size: [l, d / boards + 0.012, 0.09],
        at: [x, -d / 2 + ((i + 0.5) * d) / boards, BOARDS - 0.09],
        // It lies tilted on the heap: its underside shows.
        color: burnt ? CHAR : BOARD,
      }),
    );
  }
  const rows = Math.max(2, Math.floor(d / 0.42));
  for (let k = 0; k < rows; k++) {
    const y = -d / 2 + 0.3 + k * 0.42;
    const n = lod === 0 ? Math.max(2, Math.floor(w / 0.5)) : 1;
    const width = w / n;
    for (let i = 0; i < n; i++) {
      const rim = k === 0 || k === rows - 1 || i === 0 || i === n - 1;
      if (lod === 0 && rng.next() < (rim ? 0.4 : 0.12)) continue;
      const tone = rng.range(0.34, 0.7);
      const long = 0.6 * (rim ? rng.range(0.6, 1) : 1);
      const slate = box({
        size: [width - 0.02, long, 0.03],
        at: [0, 0, -0.015],
        color: burnt
          ? [CHAR_SLATE[0] * 2 * tone, CHAR_SLATE[1] * 2 * tone, CHAR_SLATE[2] * 2 * tone]
          : teamShade(tone),
        strip: 'slate',
        omit: ['bottom'],
      });
      (burnt ? bare : red).push(
        place(slate, {
          at: [
            -w / 2 + (i + 0.5) * width + (lod === 0 && k % 2 ? 0.2 : 0),
            y,
            // Its lower edge pressed 2 mm into the boards, whatever its length.
            BOARDS - 0.002 + 0.015 + (long / 2) * dmath.sin(TIP),
          ],
          // Its butt rides on the course below.
          roll: TIP,
          yaw: lod === 0 ? rng.range(-0.12, 0.12) * (rim ? 2 : 1) : 0,
        }),
      );
    }
  }
  return { red, bare };
}

/** The top of a fallen piece's boards in its own frame, and how far its slates are tipped, radians. */
export const BOARDS = -0.01;
const TIP = 0.07;
/** Sarking boards, dry and dusty. */
const BOARD: Vec3 = [0.23, 0.14, 0.08];

/**
 * Fallen team roof: broken pieces (deck with its slates still on), tilted where they slid off
 * the heap. Every other piece is burnt black; near, grit drifts at their foot: burnt slates, boards
 * and grit go in `grit` (not team-painted). Far (LOD2) the five largest lie as they do near, in broad red
 * and charcoal (`farSlabs`), so nothing pops at the switch.
 */
export function fallenSlabs(
  lod: Lod,
  rng: Rng,
  floor: number,
  /** 'tarp': a site that never had a roof leaves torn team tarps instead. */
  kind: 'roof' | 'tarp' = 'roof',
): { slabs: Mesh; grit: Mesh | null; lay: readonly Slab[] } {
  // Far, each lies where the near one does.
  if (lod === 2) return farSlabs(fallenSlabs(0, rng, floor, kind).lay, kind);
  const out: Mesh[] = [];
  const grit: Mesh[] = [];
  const lay: Slab[] = [];
  const tarp = kind === 'tarp';
  for (let i = 0; i < 6; i++) {
    const w = rng.range(1.0, 1.9);
    const d = rng.range(1.2, 2.4);
    // Every other roof piece burnt through to black (not team any more); near, the rest are
    // charred and dust-coated so the red reads buried, not painted (top 35-50%, edges 22%).
    const burnt = i % 2 === 1;
    const whole = !tarp ? roofPiece(lod, rng, w, d, burnt) : null;
    const piece = whole
      ? merge([...whole.red, ...whole.bare])
      : box({
          size: tarp ? [w * 0.9, d * 0.8, 0.04] : [w, d, 0.16],
          at: [0, 0, tarp ? -0.02 : -0.08],
          color: burnt ? CHAR_SLATE : TEAM,
          strip: tarp ? 'canvas' : 'slate',
        });
    const slab = burnt || whole ? piece : undersides(piece, rng.range(0.3, 0.45), 0.2);
    const pose = {
      at: [rng.range(-3, 3), rng.range(-4.5, 4.5), 0] as Vec3,
      yaw: rng.range(0, Math.PI),
      roll: rng.range(0.08, tarp ? 0.15 : 0.3),
      pitch: rng.range(-0.1, 0.1),
    };
    const turned = place(slab, pose);
    const dz = floor - 0.05 - boundsOf(turned).min[2];
    const placed = translate(turned, [0, 0, dz]);
    lay.push({ w, d, burnt, pose, dz });
    if (whole) {
      const put = (ms: Mesh[], to: Mesh[]): void => {
        if (ms.length) to.push(translate(place(merge(ms), pose), [0, 0, dz]));
      };
      put(whole.red, out);
      put(whole.bare, grit);
    } else (burnt ? grit : out).push(placed);
    if (lod === 0) {
      // A drift of grit at its low edge.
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
  return { slabs: merge(out), grit: grit.length ? merge(grit) : null, lay };
}

/** A fallen piece as it lies: its size, and how it came to rest. */
interface Slab {
  readonly w: number;
  readonly d: number;
  readonly burnt: boolean;
  readonly pose: {
    readonly at: Vec3;
    readonly yaw: number;
    readonly roll: number;
    readonly pitch: number;
  };
  readonly dz: number;
}

/**
 * The five largest pieces from afar, in broad areas: the faction's red, and charcoal where the near one has
 * lost its slates to the boards or burnt right through.
 */
function farSlabs(
  near: readonly Slab[],
  kind: 'roof' | 'tarp',
): { slabs: Mesh; grit: Mesh | null; lay: readonly Slab[] } {
  const tarp = kind === 'tarp';
  const strip = tarp ? 'canvas' : 'slate';
  const lay = [...near].sort((a, b) => b.w * b.d - a.w * a.d).slice(0, 5);
  const out: Mesh[] = [];
  const grit: Mesh[] = [];
  for (const { w, d, burnt, pose, dz } of lay) {
    const put = (m: Mesh, to: Mesh[]): number => to.push(translate(place(m, pose), [0, 0, dz]));
    const top = tarp ? 0.02 : 0.08;
    const piece = box({
      size: tarp ? [w * 0.9, d * 0.8, 0.04] : [w, d, 0.16],
      at: [0, 0, -top],
      color: burnt ? CHAR_SLATE : TEAM,
      strip,
    });
    put(burnt ? piece : undersides(piece, 0.5, 0.2), burnt ? grit : out);
    if (burnt || tarp) continue;
    const bare = box({
      size: [w * 0.94, d * 0.36, 0.02],
      at: [0, d * 0.29, top - 0.012],
      color: CHAR,
      omit: ['bottom', 'front', 'back', 'left', 'right'],
    });
    put(bare, grit);
  }
  return { slabs: merge(out), grit: grit.length ? merge(grit) : null, lay };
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
  // Racked as it fell: each standard slid out at the foot its own way, still bearing on the arris.
  const splay = [rng.range(-0.15, 0.1), rng.range(0.35, 0.6)] as const;
  const along = (i: 0 | 1, t: number): number => {
    const s = (i === 0 ? -1 : 1) * (gap / 2);
    return s * 0.955 + (s * 0.045 + splay[i]) * (1 - t / reach);
  };
  for (const i of [0, 1] as const) {
    const top = reach + over * (i === 0 ? 1 : 0.55);
    parts.push(pole(lod, at(along(i, 0), 0), at(along(i, top), top), R, POLE));
  }
  if (lod === 2) return merge(parts);
  for (const [i, t] of [0.32, 0.82].entries()) {
    // The upper ledger's lashing gave on one side: it hangs askew between the standards.
    const [z0, z1] = [reach * t, reach * t - (i ? 0.75 : -0.1)];
    const [s0, s1] = [along(0, z0), along(1, z1)];
    const more = (k: number): Vec3 => at(s0 + (s1 - s0) * k, z0 + (z1 - z0) * k, R);
    parts.push(pole(lod, more(-0.22), more(1.2), 0.045, POLE));
    if (lod === 0)
      for (const [s, z] of [
        [s0, z0],
        [s1, z1],
      ] as const) {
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
    const lean = rng.range(-0.5, 0.35);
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
