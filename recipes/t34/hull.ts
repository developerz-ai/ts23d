// The T-34's hull: tub between the tracks, the sloped upper hull, and what is bolted to it apart
// from the glacis (`glacis.ts`) and the mudguards (`guards.ts`): engine deck, rear plate, weld
// beads, hand rails, stowage box, tow cables and fuel drums. Hull frame, metres.

import {
  beam,
  box,
  cylinder,
  dmath,
  type Lod,
  lathe,
  type Mesh,
  merge,
  place,
  planar,
  prism,
  translate,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { sideY } from './guards.ts';
import {
  BELLY,
  black,
  cable,
  DECK,
  glacisX,
  greenDark,
  HULL_HALF,
  IDLER,
  NOSE,
  PANNIER_Z,
  REAR_PITCH,
  rust,
  SPROCKET,
  steel,
  weldDark,
} from './plan.ts';

const LOW_X = glacisX(PANNIER_Z);
const TOP_X = glacisX(DECK);
const TAIL_X = -2.45;

/** Solid between two parallel polygons with matching vertices (CCW from above): sloped armour. */
function taper(bottom: readonly Vec3[], top: readonly Vec3[], color: Vec3): Mesh {
  const face = (points: Vec3[]): Mesh => planar({ points, color, strip: 'iron' });
  return merge([
    face([...bottom].reverse()),
    face([...top]),
    ...bottom.map((b, i) => {
      const j = (i + 1) % bottom.length;
      return face([b, bottom[j] as Vec3, top[j] as Vec3, top[i] as Vec3]);
    }),
  ]);
}

/** Tub, upper hull (60° glacis, 40° sides) and the housings idler and sprocket turn on. */
export function hullBody(segments: number, paint: Vec3): Mesh {
  const tub: Vec2[] = [
    [-2.72, BELLY],
    [2.42, BELLY],
    NOSE,
    [LOW_X, PANNIER_Z],
    [-HULL_HALF, PANNIER_Z],
    [-HULL_HALF, 0.72],
  ];
  const housing = (s: number, at: { x: number; z: number }, radius: number, length: number): Mesh =>
    cylinder({
      radius,
      length,
      segments,
      axis: 'y',
      at: [at.x, s * (0.905 + length / 2), at.z],
      color: paint,
    });
  return merge([
    prism({ profile: tub, depth: 1.84, plane: 'xz', color: paint, strip: 'iron' }),
    taper(
      [
        [LOW_X, -1.5, PANNIER_Z],
        [LOW_X, 1.5, PANNIER_Z],
        [-HULL_HALF, 1.5, PANNIER_Z],
        [-HULL_HALF, -1.5, PANNIER_Z],
      ],
      [
        [TOP_X, -1.12, DECK],
        [TOP_X, 1.12, DECK],
        [TAIL_X, 1.12, DECK],
        [TAIL_X, -1.12, DECK],
      ],
      paint,
    ),
    ...[1, -1].flatMap((s) => [housing(s, IDLER, 0.1, 0.05), housing(s, SPROCKET, 0.16, 0.07)]),
  ]);
}

/** The four big plates (corner loops), for the chips along their edges. */
export const hullPlates = (): Vec3[][] => [
  [
    [LOW_X, -1.5, PANNIER_Z],
    [LOW_X, 1.5, PANNIER_Z],
    [TOP_X, 1.12, DECK],
    [TOP_X, -1.12, DECK],
  ],
  [
    [-HULL_HALF, -1.5, PANNIER_Z],
    [-HULL_HALF, 1.5, PANNIER_Z],
    [TAIL_X, 1.12, DECK],
    [TAIL_X, -1.12, DECK],
  ],
  ...[1, -1].map((s): Vec3[] => [
    [LOW_X, s * 1.5, PANNIER_Z],
    [-HULL_HALF, s * 1.5, PANNIER_Z],
    [TAIL_X, s * 1.12, DECK],
    [TOP_X, s * 1.12, DECK],
  ]),
];

/** Rail stanchions per side (the right rail starts behind the stowage box). */
const railX = (s: number): number[] => (s < 0 ? [0.4, -0.5, -1.35, -2.2] : [1.2, 0.0, -1.1, -2.2]);

/** Engine deck: access hatch, side intakes, the raised louvred hood over the fan. */
function engineDeck(lod: Lod, paint: Vec3): Mesh {
  const near = lod === 0;
  const bevel = near ? { bevel: 0.014 } : {};
  const parts = [
    box({ size: [0.86, 0.9, 0.05], at: [-1.28, 0, DECK - 0.005], color: paint, ...bevel }),
    box({ size: [0.5, 1.62, 0.075], at: [-2.1, 0, DECK - 0.005], color: paint, ...bevel }),
  ];
  for (const s of [1, -1]) {
    if (!near) {
      parts.push(box({ size: [0.95, 0.42, 0.03], at: [-1.3, s * 0.8, DECK], color: greenDark }));
      continue;
    }
    // Intake: a frame round slats tilted to shed splinters, dark under them.
    const [x, y] = [-1.3, s * 0.8];
    parts.push(
      box({ size: [0.9, 0.38, 0.006], at: [x, y, DECK], color: black, omit: ['bottom'] }),
      ...[1, -1].flatMap((k) => [
        box({ size: [0.96, 0.03, 0.04], at: [x, y + k * 0.2, DECK - 0.004], color: paint }),
        box({ size: [0.03, 0.4, 0.04], at: [x + k * 0.465, y, DECK - 0.004], color: paint }),
      ]),
      ...Array.from({ length: 7 }, (_, k) =>
        place(box({ size: [0.91, 0.045, 0.008], color: paint }), {
          at: [x, y - 0.165 + k * 0.055, DECK + 0.012],
          roll: 0.5 * s,
        }),
      ),
    );
  }
  if (near) {
    for (let k = 0; k < 8; k++)
      parts.push(
        box({
          size: [0.028, 1.44, 0.006],
          at: [-2.29 + k * 0.054, 0, DECK + 0.068],
          color: black,
          omit: ['bottom'],
        }),
      );
    // Hinges and bolts of the access hatch.
    for (const y of [-0.3, 0.3])
      parts.push(
        cylinder({
          radius: 0.018,
          length: 0.12,
          segments: 8,
          axis: 'y',
          at: [-0.86, y, DECK + 0.034],
          color: greenDark,
        }),
      );
    for (let k = 0; k < 10; k++) {
      const [x, y] = k < 5 ? [-1.62 + k * 0.17, 0.4] : [-1.62 + (k - 5) * 0.17, -0.4];
      parts.push(
        cylinder({
          radius: 0.012,
          length: 0.014,
          segments: 6,
          at: [x, y, DECK + 0.05],
          color: greenDark,
        }),
      );
    }
  }
  return merge(parts);
}

/** Rear plate: round transmission hatch, exhaust pipes under their cowls, edge bolts. */
function rearPlate(lod: Lod, segments: number, paint: Vec3): Mesh {
  const parts = [
    place(
      lathe({
        profile: [
          [0.31, 0],
          [0.31, 0.03],
          [0.28, 0.045],
          [0.26, 0.06],
          [0, 0.07],
        ],
        segments: lod === 0 ? 28 : segments,
        color: paint,
      }),
      { at: [-2.705, 0, 1.225], pitch: REAR_PITCH },
    ),
  ];
  for (const s of [1, -1])
    parts.push(
      beam({
        from: [-2.78, s * 0.55, 1.14],
        to: [-3.03, s * 0.55, 1.04],
        width: 0.12,
        segments: lod === 0 ? 14 : 8,
        color: rust,
      }),
      box({
        size: [0.22, 0.24, 0.06],
        at: [-2.83, s * 0.55, 1.18],
        color: paint,
        ...(lod === 0 ? { bevel: 0.02 } : {}),
      }),
    );
  if (lod > 0) return merge(parts);
  const bolt = cylinder({
    radius: 0.017,
    length: 0.024,
    segments: 6,
    at: [0, 0, 0.012],
    color: greenDark,
  });
  for (let k = 0; k < 14; k++)
    for (const t of [0.06, 0.94])
      parts.push(
        place(bolt, {
          at: [-HULL_HALF + 0.51 * t, -1.0 + (2.0 * k) / 13, PANNIER_Z + 0.45 * t],
          pitch: REAR_PITCH,
        }),
      );
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2;
    parts.push(
      place(translate(bolt, [0.285 * dmath.cos(a), 0.285 * dmath.sin(a), 0.036]), {
        at: [-2.705, 0, 1.225],
        pitch: REAR_PITCH,
      }),
    );
  }
  // Tow shackle lugs low on the plate.
  for (const s of [1, -1])
    parts.push(
      beam({ from: [-2.9, s * 0.7, 0.75], to: [-3.05, s * 0.7, 0.75], width: 0.06, color: steel }),
    );
  return merge(parts);
}

/** Weld beads where the plates meet: a low run of filler under the paint, a value darker. */
function welds(): Mesh {
  const bead = (from: Vec3, to: Vec3): Mesh =>
    beam({ from, to, width: 0.022, segments: 5, color: weldDark });
  return merge([
    bead([TOP_X, -1.12, DECK], [TOP_X, 1.12, DECK]),
    bead([TAIL_X, -1.12, DECK], [TAIL_X, 1.12, DECK]),
    ...[1, -1].flatMap((s) => [
      bead([LOW_X, s * 1.5, PANNIER_Z], [TOP_X, s * 1.12, DECK]),
      bead([TOP_X, s * 1.12, DECK], [TAIL_X, s * 1.12, DECK]),
      bead([TAIL_X, s * 1.12, DECK], [-HULL_HALF, s * 1.5, PANNIER_Z]),
    ]),
  ]);
}

/** Outward and upward unit directions of a side plate in its (y, z) section. */
const OUT: Vec2 = [0.764, 0.645];
const UP: Vec2 = [-0.645, 0.764];

/** Stowage box strapped on the right side plate ahead of the turret (Model 1942/43 fit). */
function stowageBox(paint: Vec3): Mesh {
  const lying = (
    len: number,
    w: number,
    height: number,
    z0: number,
    x: number,
    color: Vec3,
  ): Mesh => {
    // Sunk 1 cm into the plate so it is seated.
    const o: Vec2 = [sideY(z0) - OUT[0] * 0.01, z0 - OUT[1] * 0.01];
    const yz = (a: number, b: number): Vec2 => [
      -(o[0] + OUT[0] * a + UP[0] * b),
      o[1] + OUT[1] * a + UP[1] * b,
    ];
    return translate(
      prism({
        profile: [yz(0, 0), yz(0, w), yz(height, w), yz(height, 0)],
        depth: len,
        plane: 'yz',
        centred: false,
        color,
      }),
      [x, 0, 0],
    );
  };
  return merge([
    lying(0.7, 0.3, 0.2, 1.1, 0.72, paint),
    // The lid's lip, two strap bands over it and a steel hasp on each.
    lying(0.72, 0.31, 0.03, 1.095, 0.71, weldDark),
    ...[0.85, 1.25].flatMap((x) => [
      lying(0.045, 0.32, 0.21, 1.092, x, weldDark),
      lying(0.06, 0.07, 0.225, 1.2, x - 0.0075, steel),
    ]),
  ]);
}

/** Hand rail, lashing loops and the tow cable along side `s`. */
function sideKit(s: 1 | -1): Mesh {
  const rail = railX(s);
  const railY = s * 1.2;
  const first = rail[0] ?? 1.2;
  // The right side's fittings start behind the stowage box.
  const fx = s < 0 ? 0.5 : 1.75;
  const on = (x: number, z: number, off: number): Vec3 => [
    x,
    s * (sideY(z) + OUT[0] * off),
    z + OUT[1] * off,
  ];
  const parts = [
    beam({
      from: [first, railY, 1.38],
      to: [-2.2, railY, 1.38],
      width: 0.025,
      segments: 6,
      color: steel,
    }),
    ...rail.map((x) =>
      beam({ from: [x, railY, 1.33], to: [x, railY, 1.38], width: 0.025, color: steel }),
    ),
    // The tow cable: one run low on the plate, an eye over a lug at each end, sagging a little
    // between the hooks that carry it.
    cable(
      Array.from({ length: 9 }, (_, i) => {
        const t = i / 8;
        return on(
          fx - 0.1 + (-2.35 - fx + 0.1) * t,
          1.1 - 0.012 * dmath.sin(t * Math.PI * 4),
          0.022,
        );
      }),
      0.03,
      steel,
      6,
    ),
    ...[fx - 0.04, -2.41].map((x) =>
      place(
        lathe({
          profile: Array.from({ length: 7 }, (_, i): Vec2 => {
            const a = (i / 6) * Math.PI * 2;
            return [0.05 + 0.016 * dmath.cos(a), 0.016 * dmath.sin(a)];
          }),
          segments: 12,
          color: steel,
        }),
        { at: on(x, 1.1, 0.016), roll: -s * dmath.atan2(OUT[0], OUT[1]) },
      ),
    ),
    // Lashing loops for the riders and the tarpaulin.
    ...[0.95, 0.15, -0.65, -1.45, -2.1]
      .filter((x) => x < fx - 0.3)
      .map((x) =>
        cable(
          [
            on(x - 0.045, 1.22, -0.01),
            on(x - 0.045, 1.22, 0.04),
            on(x + 0.045, 1.22, 0.04),
            on(x + 0.045, 1.22, -0.01),
          ],
          0.014,
          steel,
          4,
        ),
      ),
  ];
  return merge(parts);
}

/** Far off the two drums of a side are one, on the plate: without them the side was bare armour. */
export function farDrums(paint: Vec3): Mesh {
  const r = 0.18;
  return merge(
    [1, -1].map((s) =>
      lathe({
        profile: [
          [0, -0.76],
          [r, -0.76],
          [r, 0.76],
          [0, 0.76],
        ],
        segments: 5,
        axis: 'x',
        // Five sides reach the plate less far than round ones: sunk by the difference.
        at: [-1.65, s * (1.215 + r * 0.766), 1.27 + r * 0.643],
        color: paint,
        caps: false,
      }),
    ),
  );
}

/** External fuel drums strapped high on the rear side plates, on two sheet brackets each. */
export function fuelDrums(lod: Lod, segments: number, paint: Vec3): Mesh {
  const near = lod === 0;
  const parts: Mesh[] = [];
  const r = 0.18;
  for (const s of [1, -1])
    for (const x of [-1.25, -2.05]) {
      const c: Vec3 = [x, s * (1.247 + r * 0.766), 1.3 + r * 0.643];
      const half = 0.36;
      parts.push(
        lathe({
          profile: near
            ? [
                [0, -half + 0.012],
                [r - 0.018, -half + 0.012],
                [r - 0.014, -half],
                [r, -half],
                [r, half],
                [r - 0.014, half],
                [r - 0.018, half - 0.012],
                [0, half - 0.012],
              ]
            : [
                [0, -half],
                [r, -half],
                [r, half],
                [0, half],
              ],
          segments: near ? 24 : segments,
          axis: 'x',
          at: c,
          color: paint,
          caps: false,
        }),
      );
      for (const dx of [-0.22, 0.22]) {
        if (near)
          parts.push(
            cylinder({
              radius: r + 0.005,
              length: 0.035,
              segments: 24,
              axis: 'x',
              at: [x + dx, c[1], c[2]],
              color: weldDark,
            }),
          );
        parts.push(
          // The bracket the drum lies in, its foot on the plate.
          translate(
            prism({
              profile: [
                [1.13, -0.01],
                [1.13, 0.05],
                [1.2, 0.17],
                [1.32, 0.1],
                [1.32, -0.01],
              ].map(([z = 0, d = 0]): Vec2 => [s * (sideY(z) + d), z]),
              depth: 0.02,
              plane: 'yz',
              color: paint,
            }),
            [x + dx, 0, 0],
          ),
        );
      }
      if (!near) continue;
      // Filler cap.
      parts.push(
        cylinder({
          radius: 0.03,
          length: 0.03,
          segments: 8,
          at: [x + 0.08, c[1], c[2] + r + 0.008],
          color: greenDark,
        }),
      );
    }
  return merge(parts);
}

/** Deck, rear plate, and at LOD0 the welds and side fittings. */
export function hullKit(lod: Lod, segments: number, paint: Vec3): Mesh {
  const parts = [engineDeck(lod, paint), rearPlate(lod, segments, paint)];
  if (lod === 0) parts.push(welds(), stowageBox(paint), sideKit(1), sideKit(-1));
  return merge(parts);
}
