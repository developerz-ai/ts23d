// The rig's hand: a collar that meets the wrist and a split clamp whose two jaws close round a
// steel bar with two bolts. It rolls about the wrist's axis, bar and all.

import {
  type BuildContext,
  hex,
  lathe,
  type Mesh,
  place,
  prism,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { hexHead } from '../_parts/hex_bolt.ts';
import { METRIC } from '../_parts/metric.ts';
import { COLLAR, EDGE, X } from './links.ts';
import { ALLOY, arc, FROM, type Lod, painted, solid, TO, type Wear } from './turned.ts';

/** The bar: a round stock size a hand closes on, and its length. */
export const BAR = { r: 0.016, length: 0.3 } as const;
/** The bar's axis, metres along the arm; the jaws' height along it. */
export const GRIP_X = 0.605;
const JAW = 0.07;
/** Half the slit left between the jaws. */
const SLIT = 0.0016;
/** The painted sleeve's half length: it shows either side of the jaws. */
const SLEEVE = 0.058;
const RUBBER = hex('#23262a');
/** A six-sided ring's width across its flats, as a share of that across its corners, and a hair less. */
const FLATS = 0.86;

/** The back of the block towards the arm, with an ear for a bolt either side: near and far. */
const BLOCK: readonly [readonly Vec2[], readonly Vec2[]] = [
  [
    [0, -0.054],
    [-0.014, -0.054],
    [-0.026, -0.032],
    [-0.046, -0.026],
    [-0.046, 0.026],
    [-0.026, 0.032],
    [-0.014, 0.054],
    [0, 0.054],
  ],
  [
    [0, -0.05],
    [-0.046, -0.026],
    [-0.046, 0.026],
    [0, 0.05],
  ],
];

/** One jaw in plan, its split face at x = 0 and the bar's half bore cut into it. */
function jaw(side: 1 | -1, scale: number, lod: Lod): Mesh {
  const outside = side < 0 ? BLOCK[lod === 2 ? 1 : 0] : nose(lod);
  const bore = side < 0 ? arc(BAR.r, 90, 270, lod) : arc(BAR.r, -90, 90, lod);
  // The jaws stop short of each other: the bolts pull on the bar, not on the split.
  const split = lod === 0 ? side * SLIT : 0;
  const pulled = ([x, y]: Vec2): Vec2 => [Math.abs(x) < 1e-6 ? split : x, y];
  const m = prism({
    profile: [...outside.map(([x, y]): Vec2 => [x * scale, y * scale]), ...bore].map(pulled),
    plane: 'xy',
    depth: JAW * scale,
    color: FROM,
    strip: 'steel_painted',
  });
  return lod === 2 ? parted(m) : m;
}

/** A far jaw without the faces it shares with the other one: they lie on each other. */
function parted(m: Mesh): Mesh {
  const kept: number[] = [];
  for (let t = 0; t < m.indices.length; t += 3) {
    const tri = m.indices.slice(t, t + 3);
    if (!tri.every((v) => Math.abs(m.positions[v * 3] ?? 0) < 1e-6)) kept.push(...tri);
  }
  return { ...m, indices: Uint32Array.from(kept) };
}

/** The jaw's rounded nose between its two ears. */
const nose = (lod: Lod): readonly Vec2[] =>
  lod === 2
    ? [
        [0, 0.05],
        [0.034, 0],
        [0, -0.05],
      ]
    : [
        [0, 0.054],
        [0.014, 0.054],
        [0.02, 0.034],
        ...arc(0.034, 55, -55, lod),
        [0.02, -0.034],
        [0.014, -0.054],
        [0, -0.054],
      ];

/** The clamp's two bolts, heads on the nose side, nuts on the arm's. */
function clampBolts(scale: number, lod: Lod): Mesh[] {
  if (lod === 2) return [];
  const m = METRIC.M8;
  return [1, -1].flatMap((s) => {
    const y = 0.043 * s * scale;
    return [
      place(hexHead(m.s, m.k, lod), { pitch: Math.PI / 2, at: [0.0145 * scale, y, 0] }),
      ...(lod === 0
        ? [place(hexHead(m.s, m.m, lod), { pitch: -Math.PI / 2, at: [-0.0145 * scale, y, 0] })]
        : []),
    ];
  });
}

/** `scale`: the hand against the wrist it is made for (a test builds one twice the size). */
export function clamp(ctx: BuildContext, z: number, scale: number, wear: Wear): void {
  const { lod } = ctx;
  const pivot: Vec3 = [X.wrist, 0, z];
  const local = (m: Mesh): Mesh => place(m, { at: [-pivot[0], 0, -z] });
  ctx.group('hand', {
    at: pivot,
    // The wrist rolls: a flush joint about its own axis stays flush.
    motion: { kind: 'sway', axis: [1, 0, 0], degrees: 14, hz: 0.2 },
    clearOf: ['stand_base'],
  });
  const block = Math.max(X.wrist + 0.03, GRIP_X - 0.046 * scale + 0.004);
  const near: Vec2[] = [
    [0, X.wrist],
    [COLLAR * scale - (lod === 0 ? EDGE : 0), X.wrist],
    ...(lod === 0 ? ([[COLLAR * scale, X.wrist + EDGE]] as const) : []),
    [COLLAR * scale, X.wrist + 0.012],
    [0.022 * scale, X.wrist + 0.024],
    [0.022 * scale, block],
  ];
  // Two six-sided rims face to face part at their corners as the hand rolls, and showed the inside of
  // the arm: the hand's corners stay on the flats of the forearm's closed end, at any roll.
  const far: Vec2[] = [
    [COLLAR * FLATS * scale, X.wrist],
    [0.022 * scale, block],
  ];
  ctx.part(
    'hand_clamp',
    local(
      solid([
        painted(lod === 2 ? far : near, TO, z, lod, wear),
        ...[jaw(-1, scale, lod), jaw(1, scale, lod), ...clampBolts(scale, lod)].map((m) =>
          place(m, { at: [GRIP_X, 0, z] }),
        ),
      ]),
    ),
    { parent: 'hand' },
  );
  ctx.part('bar', local(place(bar(lod), { at: [GRIP_X, 0, z] })), { parent: 'hand' });
}

/** A steel bar, an orange sleeve where it is held, a rubber foot on each end. */
function bar(lod: Lod): Mesh {
  const segments = ([20, 8, 5] as const)[lod];
  const half = BAR.length / 2;
  const foot = half - 0.022;
  const piece = (
    profile: readonly Vec2[],
    color: Vec3,
    strip: 'aluminium' | 'steel_painted' | 'rubber',
  ): Mesh => lathe({ profile, segments, color, strip });
  const rubber: Vec2[] =
    lod === 2
      ? [
          [BAR.r, foot],
          [BAR.r, half],
          [0, half],
        ]
      : [
          [BAR.r, foot],
          [0.021, foot],
          [0.021, half - 0.004],
          [0.017, half],
          [0, half],
        ];
  const under = (p: readonly Vec2[]): Vec2[] => p.map(([r, h]): Vec2 => [r, -h]).reverse();
  // Far away the sleeve is hidden in the jaws but for two pixels: one bare bar.
  if (lod === 2) {
    const whole: Vec2[] = [
      [BAR.r, -foot],
      [BAR.r, foot],
    ];
    const ends = [rubber, under(rubber)].map((p) => piece(p, RUBBER, 'rubber'));
    return solid([piece(whole, ALLOY, 'aluminium'), ...ends]);
  }
  const bare: Vec2[] = [
    [BAR.r, SLEEVE],
    [BAR.r, foot],
  ];
  return solid([
    piece(bare, ALLOY, 'aluminium'),
    piece(under(bare), ALLOY, 'aluminium'),
    piece(
      [
        [BAR.r, -SLEEVE],
        [BAR.r, SLEEVE],
      ],
      TO,
      'steel_painted',
    ),
    piece(rubber, RUBBER, 'rubber'),
    piece(under(rubber), RUBBER, 'rubber'),
  ]);
}
