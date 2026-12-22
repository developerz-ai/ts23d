// The four rocks as distance fields. Each is one story granite tells: a block split clean by frost,
// a slab parted along its sheeting joints, a core-stone shedding its outer shell, and a boulder
// broken in two along a joint. The old mass weathers first (pits, hollows); breaks cut it after,
// so they stay flat. Every break is rounded over at least one mesh cell: an edge or a slot finer
// than the cells came out as a saw-tooth.

import { dmath, type Field, type Rng, sd, type Vec3, valueNoise } from '@developerz.ai/ts23d';

export interface Shape {
  readonly field: Field;
  /** 0..1: how deep in a joint or under a shell's lip a point lies (dark, damp). */
  readonly joint: (p: Vec3) => number;
  /** 0..1: fresh rock where a face broke lately: paler, no lichen. */
  readonly fresh: (p: Vec3) => number;
  /** Weathering hollows, below 0 in a hollow. */
  readonly pits: (p: Vec3) => number;
}

/** Signed distance to a plane through `at`, positive on the side `n` points to. */
const plane = (at: Vec3, n: Vec3): Field => {
  const l = dmath.hypot(n[0], n[1], n[2]) || 1;
  const [a, b, c] = [n[0] / l, n[1] / l, n[2] / l];
  return (p) => (p[0] - at[0]) * a + (p[1] - at[1]) * b + (p[2] - at[2]) * c;
};
const smax = (a: number, b: number, k: number): number => {
  const h = Math.max(0, k - Math.abs(a - b)) / k;
  return Math.max(a, b) + h * h * k * 0.25;
};
const smin = (a: number, b: number, k: number): number => -smax(-a, -b, k);

/** What the shapes share: weathering of the old mass, the faint grain of a broken face, and the
 * rounding every break gets (`k` m). */
interface Kit {
  readonly worn: (f: Field) => Field;
  readonly grain: (p: Vec3) => number;
  readonly pits: (p: Vec3) => number;
  readonly k: number;
}

/** `f` cut by planes, each break flat but for a faint grain. */
const hewn =
  (m: Kit, f: Field, cuts: readonly Field[], grain = 0.008): Field =>
  (p) =>
    cuts.reduce((d, c) => smax(d, c(p) + grain * m.grain(p), m.k), f(p));
/** 1 on a cut face, fading 3 cm into the rock behind it. */
const onFace = (cuts: readonly Field[], p: Vec3): number =>
  Math.max(0, ...cuts.map((f) => 1 - Math.min(1, Math.abs(f(p)) / 0.03)));

/** Frost-split block standing on end: two clean faces, a snapped, slanting top, a lost corner. */
function split(m: Kit): Shape {
  const mass = m.worn(sd.box([-0.02, 0.02, 0.34], [0.6, 0.52, 1.1], 0.09));
  const faces = [
    plane([0.13, -0.03, 0.4], [1, -0.42, 0.24]),
    plane([-0.06, -0.16, 0.5], [-0.42, -1, 0.12]),
  ];
  const snapped = [
    plane([-0.06, 0.02, 0.8], [0.62, 0.3, 1]),
    plane([-0.2, -0.02, 0.72], [-1, -0.3, 0.75]),
    plane([0.12, 0.17, 0.42], [0.7, 1, 0.5]),
    plane([-0.2, 0.0, 0.2], [-1, 0.35, -0.12]),
  ];
  const cuts = [...faces, ...snapped];
  return {
    field: hewn(m, mass, cuts),
    joint: () => 0,
    fresh: (p) => onFace(faces, p),
    pits: m.pits,
  };
}

/** Sheeted slab: three sheets parted along tilted joints, each broken off along its own line. */
function slab(m: Kit): Shape {
  const tilt = (p: Vec3): Vec3 => [p[0], p[1], p[2] - 0.13 * p[0] - 0.06 * p[1]];
  const sheets = [
    hewn(m, m.worn(sd.box([0, 0, 0.0], [1.36, 0.96, 0.3], 0.04)), [
      plane([0.5, -0.32, 0], [0.8, -1, 0.1]),
      plane([-0.55, 0.2, 0], [-1, 0.45, 0.15]),
    ]),
    hewn(m, m.worn(sd.box([-0.03, 0.02, 0.205], [1.24, 0.9, 0.1], 0.03)), [
      plane([0.34, 0, 0.2], [1, -0.35, 0.25]),
      plane([0, 0.34, 0.2], [0.2, 1, 0.1]),
      plane([-0.2, -0.36, 0.2], [-0.3, -1, 0.2]),
    ]),
    hewn(m, m.worn(sd.box([-0.1, 0.02, 0.325], [1.1, 0.84, 0.13], 0.035)), [
      plane([0.1, -0.1, 0.3], [0.75, -0.9, 0.3]),
      plane([-0.45, 0.1, 0.3], [-1, -0.25, 0.35]),
      plane([0.1, 0.3, 0.3], [0.5, 1, 0.2]),
    ]),
  ] as const;
  const seams = [0.15, 0.262];
  const lately = [plane([0.1, -0.1, 0.3], [0.75, -0.9, 0.3])];
  return {
    field: (q) => {
      const p = tilt(q);
      return smin(smin(sheets[0](p), sheets[1](p), 0.05), sheets[2](p), 0.05);
    },
    joint: (q) => {
      const z = tilt(q)[2];
      return Math.max(...seams.map((s) => 1 - Math.min(1, Math.abs(z - s) / 0.03)));
    },
    fresh: (q) => (tilt(q)[2] > 0.27 ? onFace(lately, tilt(q)) : 0),
    pits: m.pits,
  };
}

/**
 * Core-stone: rounded by rot, then broken. What is left of its outer sheet, 7 cm thick, clings to the
 * back and the top as angular plates, each snapped along straight lines; the core has lost corners.
 */
function core(m: Kit): Shape {
  const mass = m.worn(
    sd.smoothUnion(
      0.2,
      sd.ellipsoid([0, 0, 0.5], [0.82, 0.57, 0.78]),
      sd.box([0.03, 0, 0.42], [1.2, 0.8, 1.06], 0.2),
    ),
  );
  const chips = [
    plane([0.6, -0.2, 0.62], [1, -0.35, 0.45]),
    plane([0.2, -0.47, 0.66], [0.25, -1, 0.5]),
    plane([-0.42, -0.42, 0.34], [-0.8, -1, 0.12]),
    plane([0.62, 0.2, 0.22], [1, 0.4, -0.35]),
    plane([-0.62, 0.1, 0.8], [-1, 0.1, 0.8]),
  ];
  const stone = hewn(m, mass, chips, 0.012);
  const SHEET = 0.07;
  // Two plates: a large one over the back and crown, a lower one that ends further back.
  const plates = [
    [plane([-0.1, 0, 0.86], [1, -0.2, 0.05]), plane([-0.2, -0.05, 0.9], [-0.25, -1, 0.1])],
    [plane([0.34, 0.14, 0.6], [1, -0.5, 0.35]), plane([0.1, 0.16, 0.62], [0.12, -1, 0.35])],
  ].map(
    ([a, b]): Field =>
      (p) => {
        const rough = 0.03 * m.pits([p[1], p[2], p[0]]) + 0.012 * m.grain(p);
        return Math.max(a?.(p) ?? 0, b?.(p) ?? 0) + rough;
      },
  );
  const edge = (p: Vec3): number => Math.min(...plates.map((f) => f(p)));
  return {
    field: (p) => {
      const d = stone(p);
      return smin(d + SHEET, smax(d, edge(p), m.k), 0.012);
    },
    joint: (p) => (stone(p) < -SHEET * 0.45 ? 1 - Math.min(1, Math.max(0, edge(p)) / 0.035) : 0),
    fresh: (p) =>
      Math.max(
        0.8 * onFace(chips.slice(0, 2), p),
        0.5 * Math.max(0, 1 - edge(p) / 0.3) * (stone(p) < -0.045 ? 1 : 0),
      ),
    pits: m.pits,
  };
}

/** Boulder broken in two along a joint; the smaller half has slid 7 cm out and settled lower. */
function halves(m: Kit): Shape {
  const mass = m.worn(
    sd.smoothUnion(
      0.16,
      sd.box([0, 0, 0.42], [2.0, 1.36, 1.1], 0.14),
      sd.ellipsoid([0.35, 0.18, 0.62], [0.78, 0.62, 0.52]),
    ),
  );
  const chips = [
    plane([0.72, -0.24, 0.5], [1, -0.5, 0.18]),
    plane([0.2, -0.5, 0.6], [0.16, -1, 0.42]),
    plane([0.5, 0.0, 0.86], [0.55, -0.25, 1]),
    plane([-0.55, 0.05, 0.86], [-0.5, 0.2, 1]),
    plane([-0.72, -0.2, 0.4], [-1, -0.45, 0.2]),
    plane([0.6, 0.45, 0.5], [0.5, 1, 0.3]),
  ];
  const cut = plane([0, 0.2, 0.5], [0.2, 0.96, 0.14]);
  const GAP = 0.075;
  const half = hewn(m, mass, chips, 0.01);
  return {
    field: (p) => {
      const c = cut(p) + 0.03 * m.pits(p);
      const big = smax(half(p), c + GAP, m.k * 1.5);
      const slid: Vec3 = [p[0] + 0.05, p[1] - 0.05, p[2] + 0.07];
      const small = smax(half(slid), GAP - c, m.k * 1.5);
      return Math.min(big, small);
    },
    joint: (p) => {
      const inGap = 1 - Math.min(1, Math.abs(cut(p) + 0.03 * m.pits(p)) / (GAP * 1.35));
      return half(p) < -0.05 ? Math.min(1, inGap * 1.6) : 0;
    },
    fresh: (p) => onFace(chips.slice(0, 1), p),
    pits: m.pits,
  };
}

const SHAPES = { split, slab, core, halves } as const;
export type Story = keyof typeof SHAPES;

/** A rock's shape, its base centre at the origin; `cell` is the mesh cell it will be drawn with. */
export function rockShape(rng: Rng, story: Story, height: number, cell: number): Shape {
  const old = valueNoise(rng.fork('pits'), { scale: 0.34, octaves: 4 });
  const lean = valueNoise(rng.fork('lean'), { scale: 0.8, octaves: 2 });
  const pock = valueNoise(rng.fork('pock'), { scale: 0.09, octaves: 2 });
  const grain = valueNoise(rng.fork('grain'), { scale: 0.11, octaves: 2 });
  const pits = (p: Vec3): number => old(p);
  return SHAPES[story]({
    worn: (f) => (p) =>
      f(p) +
      (0.06 * old(p) + 0.09 * lean(p)) * Math.min(1, height) +
      (cell < 0.07 ? 0.01 * pock(p) : 0),
    grain,
    pits,
    k: Math.max(0.03, cell),
  });
}
