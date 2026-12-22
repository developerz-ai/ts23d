// The ten exhibits of the PBR board, each about its own origin (z = 0 is the block it stands on):
// one glTF material extension apiece, on the shape that shows it best.

import {
  box,
  cylinder,
  dmath,
  hex,
  lathe,
  type Mesh,
  merge,
  NATURAL,
  type PartOptions,
  type Vec2,
} from '@developerz.ai/ts23d';

export const PAINTS = { red: '#a5121a', blue: '#123a8c', white: '#e8e6e0' } as const;

/** How finely an exhibit is built: segments round, rings pole to pole, bevel of a box. */
export interface Detail {
  readonly seg: number;
  readonly rings: number;
  readonly bevel: number;
}

export interface Exhibit {
  readonly id: string;
  /** What the label says: the look first, then the glTF extension that makes it. */
  readonly words: readonly [string, string];
  readonly parts: (d: Detail) => readonly {
    readonly name: string;
    readonly mesh: Mesh;
    readonly options?: PartOptions;
  }[];
}

/** Profile of a sphere of radius r sitting on z = 0, `n` steps pole to pole. */
const ball = (r: number, n: number): Vec2[] =>
  Array.from({ length: n + 1 }, (_, i): Vec2 => {
    const a = (Math.PI * i) / n;
    return [r * dmath.sin(a), r - r * dmath.cos(a)];
  });

/** A turned rubber ring a ball sits in: a ball on a flat step would touch it at one point. */
const RING_H = 0.03;
/** Radius of its inner edge, the highest, which carries the ball. */
const RING_R = 0.085;
const ring = (name: string, seg: number): { readonly name: string; readonly mesh: Mesh } => ({
  name: `${name}_ring`,
  mesh: lathe({
    profile: [
      [0.06, 0],
      [0.1, 0],
      [0.1, RING_H],
      [RING_R, RING_H + 0.004],
      [0.06, 0.012],
    ],
    segments: seg,
    color: hex('#1b1b1e'),
  }),
});
/** A ball of radius `r` lowered into its ring until it rests on the ring's inner edge, 2 mm pressed
 *  in: measured on the ball's own `n` steps, for between their corners they lie inside the true
 *  sphere (a 17 cm ball by 0.4 mm at LOD0, 2 mm at LOD1, 6 mm at LOD2). */
const seated = (r: number, n: number): Vec2[] => {
  const steps = ball(r, n);
  const k = steps.findIndex(([x]) => x >= RING_R);
  const [low, high] = [steps[k - 1] ?? [0, 0], steps[k] ?? [r, r]];
  const under = low[1] + ((high[1] - low[1]) * (RING_R - low[0])) / (high[0] - low[0]);
  const lift = RING_H + 0.004 - 0.002 - under;
  return steps.map(([x, z]): Vec2 => [x, z + lift]);
};

const paint = (slot: keyof typeof PAINTS, words: string): Exhibit => ({
  id: `paint_${slot}`,
  words: [words, 'clearcoat'],
  parts: ({ seg, rings }) => [
    ring(`paint_${slot}`, seg),
    {
      name: `paint_${slot}`,
      mesh: lathe({ profile: seated(0.17, rings), segments: seg, color: hex(PAINTS[slot]) }),
      options: { paint: slot },
    },
  ],
});

const BOWL: readonly Vec2[] = [
  [0, 0],
  [0.1, 0],
  [0.16, 0.03],
  [0.19, 0.09],
  [0.2, 0.1],
  [0.185, 0.1],
  [0.175, 0.085],
  [0.145, 0.035],
  [0.09, 0.018],
  [0, 0.018],
];
const WATER_Z = 0.075;
/** The bowl's inner flank at the water line, plus 2 mm into the wall: real water meets it. */
const WATER_R = 0.145 + ((WATER_Z - 0.035) / (0.085 - 0.035)) * (0.175 - 0.145) + 0.002;

/** See-through things: they stand in front, each before a chequered card it can bend. */
export const CLEAR: readonly Exhibit[] = [
  {
    id: 'glass',
    words: ['glass', 'transmission'],
    parts: ({ seg, rings }) => [
      ring('glass_ball', seg),
      {
        name: 'glass_ball',
        mesh: lathe({
          profile: seated(0.17, rings),
          segments: seg,
          color: hex('#f4f8f8'),
          strip: 'glass',
        }),
        options: { surface: 'glass' },
      },
    ],
  },
  {
    id: 'ice',
    words: ['ice', 'ior + volume'],
    parts: ({ bevel }) => [
      {
        name: 'ice_cube',
        mesh: box({ size: [0.25, 0.25, 0.25], color: hex('#e8f4ff'), strip: 'glass', bevel }),
        options: { surface: 'ice' },
      },
    ],
  },
  {
    id: 'water',
    words: ['water', 'transmission'],
    parts: ({ seg }) => [
      { name: 'water_bowl', mesh: lathe({ profile: BOWL, segments: seg, color: hex('#ece8e0') }) },
      {
        name: 'water',
        mesh: lathe({
          profile: [
            [0, WATER_Z],
            [WATER_R, WATER_Z],
          ],
          segments: seg,
          color: hex('#d8eef0'),
          strip: 'glass',
        }),
        options: { surface: 'liquid' },
      },
    ],
  },
  {
    id: 'jelly',
    words: ['jelly', 'volume'],
    parts: ({ seg, rings }) => {
      const n = Math.max(3, Math.floor(rings / 2));
      const dome = Array.from({ length: n + 1 }, (_, i): Vec2 => {
        const a = (Math.PI / 2) * (i / n);
        return [0.18 * dmath.cos(a), 0.19 * dmath.sin(a)];
      });
      return [
        {
          name: 'jelly_dome',
          mesh: lathe({
            profile: [[0, 0], ...dome],
            segments: seg,
            color: hex('#ff9aaa'),
            strip: 'glass',
          }),
          options: { surface: 'jelly' },
        },
      ];
    },
  },
];

/** Opaque things: they stand behind and above. */
export const SOLID: readonly Exhibit[] = [
  paint('red', 'red flake'),
  paint('blue', 'blue flake'),
  paint('white', 'white gloss'),
  {
    id: 'velvet',
    words: ['velvet', 'sheen'],
    parts: ({ seg, rings }) => [
      {
        name: 'velvet_pouf',
        mesh: lathe({
          profile: Array.from({ length: rings + 1 }, (_, i): Vec2 => {
            const a = (Math.PI * i) / rings;
            return [0.2 * dmath.pow(dmath.sin(a), 0.6), 0.1 - 0.1 * dmath.cos(a)];
          }),
          segments: seg,
          color: hex('#5a1f4a'),
        }),
        options: { finish: 'velvet' },
      },
    ],
  },
  {
    // Lathe-turned, so brushed around (tangent = +U): the highlight stretches along the axis.
    id: 'brushed',
    words: ['brushed', 'anisotropy'],
    parts: ({ seg }) => [
      {
        name: 'brushed_can',
        mesh: cylinder({
          radius: 0.13,
          length: 0.32,
          segments: seg,
          color: NATURAL,
          strip: 'aluminium',
          at: [0, 0, 0.16],
        }),
        options: { finish: 'brushed' },
      },
    ],
  },
  {
    id: 'heat',
    words: ['heat tint', 'iridescence'],
    parts: ({ seg }) => [
      {
        name: 'heat_saddle',
        mesh: merge(
          [-0.1, 0.1].map((y) =>
            box({ size: [0.1, 0.03, 0.07], at: [0, y, 0], color: hex('#1d1f23') }),
          ),
        ),
      },
      {
        name: 'heat_exhaust',
        mesh: lathe({
          // Out along the outside, back along the inside: one looks into both ends.
          profile: [
            [0.07, -0.2],
            [0.085, -0.09],
            [0.085, 0.14],
            [0.1, 0.2],
            [0.097, 0.2],
            [0.082, 0.14],
            [0.082, -0.09],
            [0.067, -0.2],
            [0.07, -0.2],
          ],
          segments: seg,
          axis: 'y',
          color: hex('#9a9aa0'),
          at: [0, 0, 0.05 + 0.085],
        }),
        options: { finish: 'heat_tint' },
      },
    ],
  },
];
