// The bearded axe head: a D-shaped eye with pointed lugs, a narrow neck filed with three grooves, a
// beard that drops square from it, and a steel edge welded onto the iron. Built in its own plane:
// +X up the haft, +Y from the eye to the edge, eye centre at the origin.

import { dmath, type Mesh, merge, type Rng, type Vec2, type Vec3 } from '@developerz.ai/ts23d';
import { IRON, STEEL } from './metals.ts';
import {
  along,
  dressed,
  mix,
  quilt,
  type Stitch,
  smooth01,
  spots,
  tinted,
  wander,
} from './shape.ts';

/** Metres. `back` to the middle of the edge is the length in the museum record, 0.150. */
export const HEAD = { back: -0.019, edge: 0.131, toe: 0.034, heel: -0.091 } as const;

type Lod = 0 | 1 | 2;

/** The edge from heel to toe, `s` 0..1: nearly straight, turned up at both ends. */
const edgeAt = (s: number): Vec2 => {
  const k = 2 * s - 1;
  return [mix(HEAD.heel, HEAD.toe, s), HEAD.edge - 0.0105 * k * k - 0.0015 * k];
};
/** Where the steel was welded on, roughly parallel to the edge. */
const weldAt = (s: number): Vec2 => {
  const [x, y] = edgeAt(s);
  const drift = 0.0011 * wander(s, 0.13, 5) + 0.0005 * wander(s, 0.05, 6);
  return [mix(x, -0.03, 0.045), y - 0.022 - 0.003 * (2 * s - 1) * (2 * s - 1) + drift];
};
/** Lower outline from the neck round the beard to the weld, `t` 0..1. */
const UNDER: readonly (readonly [number, number, number])[] = [
  [0, -0.0172, 0.012],
  [0.2, -0.0135, 0.03],
  [0.4, -0.0135, 0.0475],
  [0.48, -0.0165, 0.055],
  [0.54, -0.0245, 0.0585],
  [0.72, -0.057, 0.063],
  [0.88, -0.0835, 0.0655],
  [0.93, -0.0868, 0.0695],
  [1, ...weldAt(0)],
];
const TOP: readonly (readonly [number, number, number])[] = [
  [0, 0.0182, 0.012],
  [0.25, 0.0165, 0.034],
  [0.5, 0.0195, 0.058],
  [0.8, 0.0268, 0.083],
  [1, ...weldAt(1)],
];
const outline = (list: readonly (readonly [number, number, number])[], t: number): Vec2 => [
  along(
    list.map((k): Vec2 => [k[0], k[1]]),
    t,
  ),
  along(
    list.map((k): Vec2 => [k[0], k[2]]),
    t,
  ),
];

/** Half thickness of the iron, by distance from the eye. */
const HALF: readonly Vec2[] = [
  [0.012, 0.0122],
  [0.02, 0.0086],
  [0.03, 0.005],
  [0.05, 0.003],
  [0.07, 0.0021],
  [0.095, 0.00175],
  [0.108, 0.00165],
];

/** Where the grid has lines from the lower outline to the upper one, per LOD. */
const LINES = [
  [0, 0.012, 0.09, 0.18, 0.27, 0.36, 0.45, 0.54, 0.63, 0.72, 0.81, 0.9, 0.988, 1],
  [0, 0.25, 0.5, 0.75, 1],
  // The edge bows out 10 mm: its middle stays, or the `edge` socket hangs in the air.
  [0, 0.5, 1],
] as const;
/** Rows from neck to weld, and from weld to edge. */
const BODY_ROWS = [
  [0, 0.1, 0.2, 0.3, 0.4, 0.44, 0.48, 0.51, 0.54, 0.63, 0.72, 0.8, 0.88, 0.905, 0.93, 1],
  [0, 0.2, 0.4, 0.54, 0.72, 0.93, 1],
  [0, 0.12, 0.4, 0.54, 0.9, 1],
] as const;
const BIT_ROWS = [
  [-0.06, 0, 0.35, 0.65, 0.88, 1],
  [0, 0.65, 1],
  [0, 1],
] as const;

/** Three filed grooves across the neck: depth at `y`, metres. */
const GROOVES = [0.0335, 0.0375, 0.0415] as const;
const groove = (y: number): number =>
  Math.max(...GROOVES.map((g) => 0.0007 * Math.max(0, 1 - Math.abs(y - g) / 0.0011)));

/** One row of the blade as a ring: near face from heel side to toe side, far face back again. */
function ring(at: (s: number) => { p: Vec2; h: number }, lines: readonly number[]): Stitch[] {
  const face = (up: 1 | -1): Stitch[] =>
    lines.map((s) => {
      const { p, h } = at(s);
      return { p: [p[0], p[1], up * h], m: p };
    });
  const near = face(1);
  return [...near, ...face(-1).reverse(), ...near.slice(0, 1)];
}

function bladeRows(lod: Lod, rng: Rng): { readonly iron: Stitch[][]; readonly bit: Stitch[][] } {
  const seed = rng.int(1, 1e6);
  const lines: readonly number[] = LINES[lod];
  const nicks =
    lod === 0
      ? spots(rng, 5, 0.08, 0.92).map((s) => ({
          s,
          deep: rng.range(0.0003, 0.0013),
          half: rng.range(0.006, 0.016),
        }))
      : [];
  const cut = [...lines, ...nicks.flatMap((n) => [n.s - n.half, n.s, n.s + n.half])];
  cut.sort((a, b) => a - b);
  // The outline is eased a little under the faces: no forged edge is a knife's.
  const bevel = (s: number): number => (lod < 2 && (s === 0 || s === 1) ? 0.62 : 1);
  const rows: number[] = [...BODY_ROWS[lod]];
  if (lod === 0)
    for (const g of GROOVES)
      for (const d of [-0.0011, 0, 0.0011]) rows.push((g + d - 0.012) / 0.0855);
  rows.sort((a, b) => a - b);
  const iron = rows.map((t) => {
    const [low, high, weldLow, weldHigh] = [
      outline(UNDER, t),
      outline(TOP, t),
      weldAt(0),
      weldAt(1),
    ];
    return ring((s) => {
      const straight: Vec2 = [mix(low[0], high[0], s), mix(low[1], high[1], s)];
      const [wx, wy] = weldAt(s);
      const bow: Vec2 = [
        wx - mix(weldLow[0], weldHigh[0], s),
        wy - mix(weldLow[1], weldHigh[1], s),
      ];
      const p: Vec2 = [straight[0] + bow[0] * t * t, straight[1] + bow[1] * t * t];
      const rough = lod === 0 ? 0.00022 * wander(p[1] + 3 * p[0], 0.017, seed) : 0;
      // The beard was drawn out thinner than the blade above it.
      const drawn = 1 - 0.28 * smooth01((-p[0] - 0.02) / 0.07);
      return {
        p,
        h: (along(HALF, p[1]) * drawn + rough - (lod === 0 ? groove(p[1]) : 0)) * bevel(s),
      };
    }, lines);
  });
  const bit = BIT_ROWS[lod].map((k) =>
    ring((s) => {
      const [w, e] = [weldAt(s), edgeAt(s)];
      const bite = nicks.reduce((d, n) => d + (n.s === s ? n.deep : 0), 0) * k;
      const p: Vec2 = [mix(w[0], e[0], k), mix(w[1], e[1], k) - bite];
      const drawn = 1 - 0.28 * smooth01((-w[0] - 0.02) / 0.07);
      const body = along(HALF, w[1]) * drawn;
      // The steel starts a little under the iron: their outlines are cut in different places.
      const step = k < 0 ? 0.0004 : lod === 0 && k === 0 ? 0.00012 : 0;
      return {
        p,
        h: k === 1 ? 0 : (body * (1 - k * k * (0.55 + 0.45 * Math.max(0, k))) - step) * bevel(s),
      };
    }, cut),
  );
  return { iron, bit };
}

/** Outside of the eye, a quarter turn at a time from the back: along Y, half width Z. */
const EYE: readonly Vec2[] = [
  [HEAD.back, 0],
  [HEAD.back, 0.0096],
  [HEAD.back + 0.0022, 0.0122],
  [-0.009, 0.0151],
  [0.001, 0.016],
  [0.0085, 0.0147],
  [0.0152, 0.0112],
  [0.0198, 0.0056],
  [0.0205, 0],
];
const WALL = 0.003;

/** The eye's wall: open above and below, its side lugs drawn to points along the haft. */
function eye(lod: Lod): Mesh {
  const half = EYE.filter(
    (_, i) => lod === 0 || (lod === 1 ? i % 2 === 0 || i === 1 : [1, 4, 7].includes(i)),
  );
  // From the back round by −Z: (next in the loop) × (up the haft) points out of the wall.
  const loop: Vec2[] = [
    ...half.map(([y, z]): Vec2 => [y, 0 - z]),
    ...half.filter(([, z]) => z > 0).reverse(),
  ];
  const lug = (y: number): number => Math.max(0, 1 - Math.abs(y - 0.001) / 0.0125);
  const level = (k: number, y: number): number =>
    k < 0 ? -0.0175 - 0.0115 * lug(y) : 0.0185 + 0.0065 * lug(y);
  const row = (inset: number, up: number, ease: number): Stitch[] => {
    let around = 0;
    const pts = [...loop, loop[0] ?? [0, 0]];
    return pts.map(([y, z], i) => {
      const q = pts[i - 1];
      if (q) around += dmath.hypot(y - q[0], z - q[1]);
      const k = 1 - inset / 0.016;
      return {
        p: [level(up, y) - up * ease, y * k, z * k],
        m: [around, level(up, y) - up * ease + inset],
      };
    });
  };
  const c = lod === 0 ? 0.0009 : 0;
  const rows =
    lod === 2
      ? [row(WALL, -1, 0), row(0, -1, 0), row(0, 1, 0), row(WALL, 1, 0)]
      : [
          row(WALL, -1, 0),
          row(c, -1, 0),
          ...(lod === 0 ? [row(0, -1, c), row(0, 1, c)] : []),
          row(c, 1, 0),
          row(WALL, 1, 0),
        ];
  return quilt(rows);
}

export function axeHead(rng: Rng, lod: Lod): Mesh {
  const { iron, bit } = bladeRows(lod, rng);
  /** Faces carry the outline's own metres; the narrow walls are mapped through the thickness. */
  const flat = (p: Vec3, n: Vec3, own: Vec2): Vec2 =>
    Math.abs(n[2]) * 1.2 > dmath.hypot(n[0], n[1]) ? own : [own[0] + own[1], p[2] + 0.02];
  const dark = tinted(quilt(iron), ([x, y, z]) => {
    const rim = Math.abs(z) < along(HALF, y) * 0.55 ? 0.12 : 0;
    const root = 1 - smooth01((y - 0.018) / 0.02);
    return 0.86 + rim + 0.1 * smooth01((y - 0.03) / 0.05) - 0.14 * root + 0.4 * x;
  });
  const wall = tinted(eye(lod), ([, y]) => 0.88 - 0.16 * smooth01((y - 0.004) / 0.012));
  // Ground bright at the edge, forge-black where the hammer closed the weld.
  const steel = tinted(quilt(bit), ([x, y]) => {
    const s = (x - HEAD.heel) / (HEAD.toe - HEAD.heel);
    const out = (y - weldAt(s)[1]) / 0.022;
    return 0.42 + 0.5 * smooth01(out / 0.35) + 0.08 * smooth01((out - 0.8) / 0.2);
  });
  const o = { hardAngle: ([30, 34, 50] as const)[lod], lod, metres: flat };
  return merge([
    dressed(dark, { ...o, board: IRON }),
    dressed(wall, { board: IRON, hardAngle: lod === 2 ? 50 : 30, lod }),
    dressed(steel, { ...o, board: STEEL }),
  ]);
}
