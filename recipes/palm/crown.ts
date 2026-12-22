// The coconut palm's crown: fronds set round the bud at the golden angle, youngest upright in the
// middle, oldest hanging against the stem. One plan (`planFronds`) serves every LOD: LOD0/1 draw each
// frond as a swept midrib with its leaflets, LOD2 as one folded card of the painted comb along the same
// midrib, so nothing moves when the LOD switches. Every midrib starts on the bud, inside the stem top.

import {
  add,
  cross,
  dmath,
  type Mesh,
  MeshBuilder,
  mappedOnto,
  merge,
  normalize,
  type Rng,
  scale,
  sub,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { cellUv } from '../_lib/surface/cells.ts';
import { barkTube } from '../_lib/trees/bark.ts';
import { FAR_FROND, FROND_CELLS, outline } from './far-frond.ts';

export interface Frond {
  /** Midrib from the bud to the tip, evenly spaced. */
  readonly rib: readonly Vec3[];
  /** Longest leaflet, metres. */
  readonly leaflet: number;
  /** How far leaflets have dropped: 0 = flat blade, 1 = hanging straight down. */
  readonly hang: number;
  readonly color: Vec3;
  /** Dead fronds hang on brown under the crown. */
  readonly dead: boolean;
}

/** Leaflet colours by age, linear: spear, prime, yellowing, dead. */
const AGES: readonly Vec3[] = [
  [0.24, 0.33, 0.07],
  [0.11, 0.21, 0.04],
  [0.13, 0.2, 0.04],
  [0.36, 0.3, 0.07],
];
const DEAD: Vec3 = [0.34, 0.22, 0.11];
const POINTS = 12;
const GOLDEN = 137.508;

export interface CrownSize {
  readonly live: number;
  readonly dead: number;
  /** Length of a full-grown frond, metres. */
  readonly length: number;
}

export function planFronds(bud: Vec3, o: CrownSize, rng: Rng): Frond[] {
  const total = o.live + o.dead;
  return Array.from({ length: total }, (_, k): Frond => {
    const r = rng.fork(`frond_${k}`);
    const dead = k >= o.live;
    const age = Math.min(1, k / Math.max(1, o.live - 1));
    const yaw = ((k * GOLDEN + r.range(-9, 9)) * Math.PI) / 180;
    // Out of the bud almost upright, level by two thirds of its life, then sinking below the crown.
    const lift = dead ? r.range(-62, -50) : 84 - 104 * dmath.pow(age, 1.15) + r.range(-4, 4);
    // A frond bows under its own weight, most when it stands level.
    const bow = dead ? 26 : 34 + 40 * dmath.sin(Math.PI * Math.min(1, 0.2 + 0.7 * age));
    const metres =
      o.length * (dead ? 0.82 : 0.62 + 0.38 * Math.min(1, age * 4)) * r.range(0.94, 1.05);
    const drift = r.range(-10, 10);
    const rib: Vec3[] = [bud];
    for (let i = 1; i < POINTS; i++) {
      const t = i / (POINTS - 1);
      const e = ((lift - bow * dmath.pow(t, 1.4)) * Math.PI) / 180;
      const a = yaw + (drift * t * Math.PI) / 180;
      const step = metres / (POINTS - 1);
      const from = rib[i - 1] ?? bud;
      rib.push(
        add(from, [
          step * dmath.cos(e) * dmath.cos(a),
          step * dmath.cos(e) * dmath.sin(a),
          step * dmath.sin(e),
        ]),
      );
    }
    const x = Math.min(2.999, age * 3);
    const [c0, c1] = [AGES[Math.floor(x)] ?? DEAD, AGES[Math.floor(x) + 1] ?? DEAD];
    const mixed = add(scale(c0, 1 - (x % 1)), scale(c1, x % 1));
    return {
      rib,
      leaflet: 0.98 * r.range(0.92, 1.06),
      hang: dead ? 0.95 : 0.18 + 0.5 * age,
      color: scale(dead ? DEAD : mixed, r.range(0.86, 1.1)),
      dead,
    };
  });
}

/** Point, heading and unit vector across (level) a midrib at share `t` of its length. */
function station(rib: readonly Vec3[], t: number): { p: Vec3; way: Vec3; side: Vec3; up: Vec3 } {
  const x = Math.min(rib.length - 1.001, Math.max(0, t * (rib.length - 1)));
  const i = Math.floor(x);
  const a: Vec3 = rib[i] ?? [0, 0, 0];
  const b: Vec3 = rib[i + 1] ?? a;
  const way = normalize(sub(b, a));
  // The spears stand upright: their "across" comes from the way they will fall.
  const end = sub(rib[rib.length - 1] ?? b, rib[0] ?? a);
  const side = normalize(cross([0, 0, 1], [end[0], end[1], 1e-3]));
  return { p: add(a, scale(sub(b, a), x - i)), way, side, up: normalize(cross(way, side)) };
}

const BUTT: Vec3 = [0.3, 0.24, 0.13];

/** The points of a midrib its tube bends at. */
const bends = (f: Frond, lod: 0 | 1): number[] =>
  f.rib
    .map((_, i) => i)
    .filter((i) => lod === 0 || i % 3 === 0 || i === 1 || i === f.rib.length - 1);

/** The midrib as its tube is drawn: the points it skips lie on the straight between its bends. */
function drawnRib(f: Frond, lod: 0 | 1): Vec3[] {
  const ids = bends(f, lod);
  return f.rib.map((p, i) => {
    const [a, b] = [ids.findLast((k) => k <= i) ?? i, ids.find((k) => k >= i) ?? i];
    const [from, to] = [f.rib[a], f.rib[b]];
    return a === b || !from || !to ? p : add(from, scale(sub(to, from), (i - a) / (b - a)));
  });
}

/** Midribs as tapering tubes, broad and brown where their bases wrap the bud. */
export function midribs(fronds: readonly Frond[], lod: 0 | 1, origin: Vec3): Mesh {
  return merge(
    fronds.map((f) => {
      const ids = bends(f, lod);
      const last = f.rib.length - 1;
      return barkTube({
        path: ids.map((i) => sub(f.rib[i] ?? origin, origin)),
        radii: ids.map((i) => (i === last ? 0 : 0.075 * dmath.pow(1 - i / last, 1.3) + 0.012)),
        sides: lod === 0 ? 4 : 3,
        strip: 'wood',
        u: 'along',
        color: (p) => {
          const d = dmath.norm(sub(add(p, origin), f.rib[0] ?? origin));
          const t = f.dead ? 0 : Math.min(1, Math.max(0, (d - 0.5) / 0.9));
          return add(scale(BUTT, 1 - t), scale([0.4, 0.42, 0.12], t));
        },
        caps: 'start',
      });
    }),
  );
}

/** A point on the `plain` row: leaflets carry their colour in their vertices. */
const PLAIN: Vec2 = [0.5, 0.004];

/** How far a leaflet leans towards the frond's tip per metre it reaches out sideways. */
const rakeAt = (t: number): number => 0.55 + 0.9 * t;

/** Pairs of leaflets a frond, and their width over life. */
const COMB = [
  { pairs: 48, broad: 1.3 },
  { pairs: 18, broad: 2.8 },
] as const;

/** Leaflets as narrow kites, broken over at a third of their length and drooping from there. */
export function leaflets(fronds: readonly Frond[], lod: 0 | 1, origin: Vec3): Mesh {
  const { pairs, broad } = COMB[lod];
  const mb = new MeshBuilder();
  for (const f of fronds) {
    const rib = drawnRib(f, lod);
    for (let k = 0; k < pairs; k++) {
      const t = 0.17 + (0.82 * (k + 0.5)) / pairs;
      const s = station(rib, t);
      const long = f.leaflet * outline(t);
      // Leaflets rake forward, more towards the tip, and alternate a little so the comb is not ruled.
      const rake = rakeAt(t) + 0.08 * (((k * 7) % 5) / 4 - 0.5);
      for (const hand of [1, -1]) {
        const out = add(scale(s.side, hand), scale(s.way, rake));
        const flat = normalize(add(out, scale(s.up, 0.35 - 0.5 * f.hang)));
        const limp = normalize(add(scale(flat, 1 - f.hang), [0, 0, -0.35 - f.hang]));
        const root = sub(s.p, origin);
        const knee = add(root, scale(flat, 0.38 * long));
        const tip = add(knee, scale(limp, 0.62 * long));
        const width = scale(s.way, 0.5 * broad * 0.055);
        const across = cross(width, flat);
        const face = across[2] * hand >= 0 ? hand : -hand;
        const n = normalize(add(scale(normalize(across), face), [0, 0, 0.5]));
        const shade = 0.8 + 0.2 * (((k * 5 + (hand > 0 ? 2 : 0)) % 7) / 6);
        const [deep, pale] = [scale(f.color, 0.62 * shade), scale(f.color, 1.05 * shade)];
        const at = (p: Vec3, color: Vec3): number => mb.vertex({ p, n, uv: PLAIN, color });
        const [a, b, c, d] = [
          at(root, deep),
          at(sub(knee, width), pale),
          at(add(knee, width), pale),
          at(tip, pale),
        ];
        // Wound with their normals: the lit side of a leaflet is its upper one.
        const ccw = cross(sub(sub(knee, width), root), sub(add(knee, width), root));
        const forward = ccw[0] * n[0] + ccw[1] * n[1] + ccw[2] * n[2] > 0;
        if (forward) {
          mb.tri(a, b, c);
          mb.tri(b, d, c);
        } else {
          mb.tri(a, c, b);
          mb.tri(b, c, d);
        }
      }
    }
  }
  return mb.build();
}

/** Folds of a far frond: the ones that bow most, neither spears nor hanging, get a third. */
const FOLDS: readonly (readonly number[])[] = [
  [0.3, 0.72],
  [0.24, 0.54, 0.8],
];
const BOWED: readonly [number, number] = [6, 21];
/** The strip's mean brightness, divided out of the tint. */
const PAINTED = 0.84;

/**
 * Far LOD: one card a frond from the bud to its tip, folded along the midrib and bent with it, eight
 * or twelve triangles, both halves on the painted comb of far-frond.ts. Starting short of the bud left the
 * crown hollow round the stem.
 */
export function frondCards(fronds: readonly Frond[], origin: Vec3): Mesh {
  const uv = cellUv(FAR_FROND, FROND_CELLS);
  const mb = new MeshBuilder();
  for (const [i, f] of fronds.entries()) {
    const color = scale(f.color, 1 / PAINTED);
    const lay = (p: Vec3, n: Vec3, along: number, across: number): number =>
      mb.vertex({ p: sub(p, origin), n, uv: uv(i, along, across), color });
    const folds = FOLDS[i >= BOWED[0] && i < BOWED[1] ? 1 : 0] ?? [];
    const rows = folds.map((t) => {
      const s = station(f.rib, t);
      const drop = f.hang * 1.2;
      const reach = f.leaflet / dmath.hypot(1, rakeAt(t));
      const edge = (hand: number): Vec3 =>
        add(
          s.p,
          add(scale(s.side, hand * reach * dmath.cos(drop)), scale(s.up, -reach * dmath.sin(drop))),
        );
      const lean = (hand: number): Vec3 => normalize(add(s.up, scale(s.side, hand * 0.9 * f.hang)));
      return [
        lay(edge(-1), lean(-1), t, 1),
        lay(s.p, s.up, t, 0),
        lay(edge(1), lean(1), t, 1),
      ] as const;
    });
    const end = (t: number): number => {
      const s = station(f.rib, t);
      return lay(s.p, s.up, t, 0);
    };
    const [first, last] = [rows[0], rows[rows.length - 1]];
    if (!first || !last) continue;
    const bud = end(0);
    mb.tri(bud, first[0], first[1]);
    mb.tri(bud, first[1], first[2]);
    for (let k = 0; k + 1 < rows.length; k++) {
      const [a, b, c] = rows[k] ?? first;
      const [d, e, g] = rows[k + 1] ?? last;
      mb.tri(a, e, b);
      mb.tri(a, d, e);
      mb.tri(b, g, c);
      mb.tri(b, e, g);
    }
    const tip = end(1);
    mb.tri(last[0], tip, last[1]);
    mb.tri(last[1], tip, last[2]);
  }
  return mappedOnto(mb.build(), FAR_FROND);
}
