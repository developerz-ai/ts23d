// The lid: one oak plank, flat underneath with the painting, domed on top, and the seven straps that
// run over it from the hinge at the back to the front edge. Everything is built closed, in the
// chest's own space; the entry moves it onto the hinge.

import { dmath, type Mesh, merge, type Rng, type Vec2, type Vec3 } from '@developerz.ai/ts23d';
import { besideStraps, meanStain, oakTint, smooth01, stain } from './box.ts';
import { flared } from './cage.ts';
import { drive, type Knot, knuckles, nailHeads, strap } from './iron.ts';
import { OAK, PAINTING, REED } from './materials.ts';
import { PAINTING_SIZE } from './painting.ts';
import {
  BACK_STRAPS,
  BODY,
  cloud,
  dome,
  domeNormal,
  HASP,
  HINGE,
  IRON_TINT,
  LID,
  LOCK_HASP,
  RUBBED_TINT,
  STRAP,
  seedOf,
} from './plan.ts';
import { type Corner, plank, type Skin } from './wood.ts';

const HALF = LID.width / 2;
const UNDER = BODY.top + 0.0005;
const LOW = UNDER + LID.edge;

/** Flats the plain part of the dome is planed into, per LOD. */
const FLATS = [12, 4, 3] as const;

/** Points of the dome at `n + 1` even steps of X. */
function arc(from: number, to: number, n: number): Vec2[] {
  return Array.from({ length: n + 1 }, (_, i): Vec2 => {
    const x = from + ((to - from) * i) / n;
    return [x, dome(x)];
  });
}

/** The lid's top as this LOD really models it: straps follow the flats, not the ideal dome. */
function crest(lod: number): Vec2[] {
  const reed = REED.band;
  const inner = arc(LID.back + reed, LID.front - reed, FLATS[lod as 0 | 1 | 2]);
  return [[LID.back, LOW], ...inner, [LID.front, LOW]];
}

/** Knots across the lid at `y` between two X, resting on the wood of this LOD. */
function across(from: number, to: number, y: number, lod: number): Knot[] {
  if (lod === 0) return arc(from, to, 14).map(([x, z]) => ({ p: [x, y, z], n: domeNormal(x) }));
  const top = crest(lod);
  const height = (x: number): number => {
    const i = Math.max(
      1,
      top.findIndex((p) => p[0] >= x),
    );
    const [a, b] = [top[i - 1] ?? [0, 0], top[i] ?? [1, 0]];
    return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
  };
  const [lo, hi] = [Math.min(from, to), Math.max(from, to)];
  const xs = [lo, ...top.map((p) => p[0]).filter((x) => x > lo + 0.004 && x < hi - 0.004), hi];
  if (from > to) xs.reverse();
  return xs.map((x) => ({ p: [x, y, height(x)], n: domeNormal(x) }));
}

export function lidWood(lod: number): Mesh {
  const r = lod === 0 ? 0.003 : lod === 1 ? 0.002 : 0;
  const reed = REED.band;
  const oak: Skin = { board: OAK, u: 1.02, v: 0.03 };
  /** Grooves across both ends; `d` keeps them continuous from facet to facet of the dome. */
  const ends = (d: number): { from: number; to: number; skin: Skin }[] =>
    lod === 2
      ? []
      : [
          { from: -HALF, to: -HALF + reed + 0.006, skin: { board: REED, cross: true, u: 0.2 + d } },
          { from: HALF - reed - 0.006, to: HALF, skin: { board: REED, cross: true, u: 0.9 + d } },
        ];
  const [x0, x1] = [LID.back, LID.front];
  const top = arc(x0 + reed, x1 - reed, FLATS[lod as 0 | 1 | 2]).reverse();
  const half = PAINTING_SIZE.height / 2;
  const picture = {
    from: -PAINTING_SIZE.width / 2,
    to: PAINTING_SIZE.width / 2,
    skin: { board: PAINTING, picture: true },
  };
  let run = 0;
  const domed = top.map((p, i): Corner => {
    const next = top[i + 1];
    if (!next) return { p, skin: { board: REED, u: 0.4 } };
    const d = run;
    run += dmath.hypot(next[0] - p[0], next[1] - p[1]);
    return { p, skin: { ...oak, v: 0.03 + d }, inlays: ends(d) };
  });
  const section: Corner[] = [
    { p: [x0 + r, UNDER], skin: { board: OAK, u: 0.5, v: 0.2 } },
    // Painted from the hinge side up: seen the right way round when the lid stands open.
    { p: [-half, UNDER], skin: { board: OAK, u: 0.5, v: 0.25 }, inlays: [picture] },
    { p: [half, UNDER], skin: { board: OAK, u: 0.5, v: 0.1 } },
    { p: [x1 - r, UNDER] },
    { p: [x1, UNDER + r], skin: { board: OAK, u: 0.1, v: 0.31 } },
    { p: [x1, LOW - r] },
    { p: [x1 - r * 1.2, dome(x1 - r * 1.2)], skin: { board: REED, u: 1.5 } },
    ...domed,
    { p: [x0 + r * 1.2, dome(x0 + r * 1.2)] },
    { p: [x0, LOW - r], skin: { board: OAK, u: 0.6, v: 0.31 } },
    { p: [x0, UNDER + r] },
  ];
  const cuts = besideStraps(-HALF, HALF, BACK_STRAPS, lod);
  const covered = STRAP.width / 2 - 0.002;
  const mean = meanStain(-HALF, HALF, BACK_STRAPS, covered);
  const stations = [
    ...new Set([...cuts, picture.from, picture.to, ...ends(0).flatMap((e) => [e.from, e.to])]),
  ].sort((a, b) => a - b);
  return plank({
    section,
    stations: stations.filter((y, i) => i === 0 || y - (stations[i - 1] ?? -9) > 0.0008),
    lift: ([x, z], y) => [x, y, z],
    cut: [1.02, 0.03],
    rim: r,
    rows: ([1, 2, 0] as const)[lod] ?? 0,
    wear: (p) => (lod === 0 ? chipped(p) : p),
    tint: (p) => {
      const under = p[2] < UNDER + 0.001;
      if (under) return oakTint([p[0], p[1], 1], { stained: 1, worn: 0.18, inside: false });
      const edge =
        1 - smooth01((Math.min(LID.front - p[0], HALF - Math.abs(p[1])) - 0.001) / 0.014);
      return oakTint([p[0], p[1], 1], {
        stained: p[2] > LOW ? (lod === 1 ? mean : stain(p[1], BACK_STRAPS, covered)) : 0.9,
        worn: edge * (0.3 + 0.3 * cloud(p, 0.03, 6)) + 0.05,
      });
    },
  });
}

/** The rim of the lid is the first thing every hand and cart hits: bitten back up to 3 mm. */
function chipped(p: Vec3): Vec3 {
  const front = smooth01((p[0] - (LID.front - 0.012)) / 0.012);
  const side = smooth01((Math.abs(p[1]) - (HALF - 0.01)) / 0.01);
  const bite = (k: number, seed: number): number =>
    Math.max(0, cloud([k, p[2], 0], 0.021, seed) - 0.35) * 0.0055 + 0.0008;
  return [
    p[0] - front * bite(p[1], 21),
    p[1] - Math.sign(p[1]) * side * bite(p[0], 22 + Math.sign(p[1])),
    p[2],
  ];
}

/** Iron on the lid: straps, corner plates, the lid's share of the hinges. */
export function lidIron(rng: Rng, lod: number): Mesh {
  const out: Mesh[] = [];
  const heads = nailHeads(rng.fork('lid_heads'), lod, RUBBED_TINT);
  const step = [0.022, 9, 9][lod] ?? 9;
  BACK_STRAPS.forEach((y, i) => {
    const r = rng.fork(`lid_strap_${i}`);
    const path: Knot[] = [
      { p: [HINGE[0] - 0.0022, y, HINGE[2] + 0.0015], n: [-0.9, 0, -0.43] },
      { p: [LID.back, y, HINGE[2] + 0.009], n: [-1, 0, 0] },
      { p: [LID.back, y, LOW - 0.004], n: [-1, 0, 0] },
      ...across(LID.back + 0.004, LID.front - (i === 3 ? 0.004 : r.range(0.012, 0.024)), y, lod),
      // The middle strap runs on into the knuckle of the lock's hasp.
      ...(i === 3
        ? [{ p: [HASP.x - 0.003, y, HASP.z + 0.0025] as Vec3, n: [0.5, 0, 0.87] as Vec3 }]
        : []),
    ];
    out.push(
      strap({
        path: lod === 2 ? path.slice(2) : path,
        side: [0, 1, 0],
        edges: flared(false, i === 3),
        thickness: STRAP.thickness,
        step,
        lod,
        seed: seedOf(rng, `lid_${i}`),
        tint: IRON_TINT,
      }),
    );
    if (lod === 2) return;
    const count = lod === 0 ? 6 : 2;
    for (let k = 0; k < count; k++) {
      const x = -0.215 + (0.415 * k) / (count - 1) + r.range(-0.005, 0.005);
      out.push(nailOver(heads, x, y + r.range(-0.004, 0.004), STRAP.thickness, r));
    }
    out.push(
      knuckles({
        at: [HINGE[0], y, HINGE[2]],
        width: STRAP.width,
        radius: 0.0052,
        which: 'middle',
        segments: lod === 0 ? 12 : 5,
        tint: IRON_TINT,
      }),
    );
  });
  out.push(...haspStraps(rng, lod, heads));
  return merge(out);
}

/** A nail through a strap on the dome, square to it. */
function nailOver(heads: readonly Mesh[], x: number, y: number, h: number, r: Rng): Mesh {
  const n = domeNormal(x);
  return drive(heads, [x + n[0] * h, y, dome(x) + n[2] * h], n, r);
}

/** Where each hasp is held on the lid: a short plate, a long strap with a spade end, a tapered one. */
function haspStraps(rng: Rng, lod: number, heads: readonly Mesh[]): Mesh[] {
  // Far: a tab from the lid's edge out to the line each hasp hangs on, so none hangs in the air.
  if (lod === 2)
    return [-0.276, 0.048, 0.272, LOCK_HASP.y].map((y) =>
      strap({
        path: [
          // Through the hasp's sheet, not up to its edge.
          { p: [HASP.x + 0.003, y, HASP.z - 0.009], n: [0.95, 0, 0.31] },
          { p: [LID.front - 0.004, y, HASP.z + 0.004], n: [0.5, 0, 0.87] },
        ],
        side: [0, 1, 0],
        edges: () => [-0.017, 0.017],
        thickness: 0.0036,
        step: 9,
        lod,
        seed: 1,
        tint: RUBBED_TINT,
        loose: true,
      }),
    );
  const spade = (d: number, len: number): Vec2 => {
    const t = len - d;
    const tip =
      t < 0.03
        ? 0.023 * smooth01(t / 0.03) + 0.0012
        : 0.016 + 0.007 * (1 - smooth01((t - 0.03) / 0.012));
    const h = d < 0.03 ? 0.02 : t < 0.055 ? tip : 0.0155;
    return [-h, h];
  };
  const taper = (d: number, len: number): Vec2 => {
    const h = 0.0195 - 0.008 * (d / len) - (len - d < 0.01 ? 0.006 * (1 - (len - d) / 0.01) : 0);
    return [-h, h];
  };
  const lock = knuckles({
    at: [HASP.x, LOCK_HASP.y, HASP.z],
    width: 0.039,
    radius: 0.0048,
    which: 'outer',
    segments: lod === 0 ? 12 : 5,
    tint: RUBBED_TINT,
  });
  const specs = [
    { name: 'l', y: -0.276, to: 0.142, edges: taper },
    { name: 'c', y: 0.048, to: -0.075, edges: spade },
    { name: 'r', y: 0.272, to: -0.06, edges: taper },
  ] as const;
  const held = specs.flatMap((s) => {
    const r = rng.fork(`hasp_strap_${s.name}`);
    const path: Knot[] = [
      { p: [HASP.x - 0.003, s.y, HASP.z + 0.0025], n: [0.5, 0, 0.87] },
      ...across(LID.front - 0.004, s.to, s.y, lod),
    ];
    const nails = lod === 0 ? Math.max(2, Math.round((LID.front - s.to) / 0.06)) : 2;
    return [
      strap({
        path,
        side: [0, 1, 0],
        edges: s.edges,
        thickness: 0.0036,
        step: lod === 0 ? 0.012 : 9,
        lod,
        seed: r.int(1, 1_000_000),
        tint: IRON_TINT,
      }),
      ...Array.from({ length: nails }, (_, k) => {
        const x = LID.front - 0.028 + ((s.to - LID.front + 0.045) * k) / (nails - 1);
        return nailOver(heads, x, s.y + r.range(-0.002, 0.002), 0.0036, r);
      }),
      knuckles({
        at: [HASP.x, s.y, HASP.z],
        width: 0.039,
        radius: 0.0048,
        which: 'outer',
        segments: lod === 0 ? 12 : 5,
        tint: RUBBED_TINT,
      }),
    ];
  });
  return [...held, lock];
}
