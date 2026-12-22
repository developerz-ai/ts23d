// A.P. Smith "O'Brien" S-series hydrant as New York sets it: fluted barrel on a breakaway coupling
// ring, wide-brimmed ribbed bonnet, a 4½ in outlet on +X and a 2½ in one on −Y, pentagon nuts and
// chained caps. Black barrel, bright aluminium bonnet, main size stencilled in white between the
// outlets. Inches scaled from the maker's elevation; dimensions: README.md.

import {
  type BuildContext,
  dmath,
  type Mesh,
  mappedOnto,
  merge,
  place,
  text,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { tessellate } from '../_lib/finish/finish.ts';
import { chain } from './chain.ts';
import {
  BRIM,
  CROWN,
  DOME,
  FAR_HOSE,
  FAR_STEAMER,
  HOSE_BOSS,
  HOSE_CAP,
  HOSE_NECK,
  inches,
  NECK,
  RING,
  STEAMER_BOSS,
  STEAMER_CAP,
  STEAMER_NECK,
} from './hydrant-profiles.ts';
import { IN, type Row, rows } from './inches.ts';
import { ALUMINIUM, ALUMINIUM_PAINT, BLACK, ENAMEL, WHITE } from './materials.ts';
import { wrapOnto } from './plate.ts';
import { type TurnedOptions, turned } from './turned.ts';
import { wearer } from './wear.ts';

export const HYDRANT = {
  height: 31 * IN,
  /** Axis to the tip of each cap nut; the brim (5.95 in) closes the box on the other side. */
  steamer: 8.05 * IN,
  hose: 9.05 * IN,
  brim: 5.95 * IN,
  outletZ: 14.4 * IN,
} as const;
const BARREL_R = 4 * IN;
/** The main size faces the roadway, between the outlets. */
const STENCIL_YAW = -Math.PI / 4;
/** Axis to the middle of a flat of the eight-sided far barrel, and a hair of paint. */
const FAR_FLAT = BARREL_R * dmath.cos(Math.PI / 8) + 0.0004;
const FLUTES = 24;
const FLUTE_DEEP = 0.0065;
/** Ribs of the bonnet's dome. */
const RIBS = 18;

/** Pentagon nut, 1½ in point to flat (AWWA), tapered, standing on z = 0 with its top at `h`; `base`
 *  closes its foot where that shows. */
function pentagon(h: number, color: Vec3, strip: TurnedOptions['strip'], base = false): Mesh {
  // Point to flat = R (1 + cos 36°).
  const r = (1.5 * IN) / (1 + dmath.cos(Math.PI / 5));
  const flat = turned({
    profile: [
      ...(base ? ([[0, 0]] as const) : []),
      [r * 1.06, 0],
      [r * 0.94, h - 0.002],
      [r * 0.82, h],
      [0, h],
    ],
    segments: 5,
    color,
    strip,
  });
  return flat;
}

/** Turn a part authored along +Z to stand out along a horizontal bearing at the outlet height. */
const outward = (m: Mesh, yaw: number): Mesh =>
  place(m, { pitch: Math.PI / 2, yaw, at: [0, 0, HYDRANT.outletZ] });

export function hydrant(ctx: BuildContext): void {
  const lod = ctx.lod;
  const near = lod === 0;
  const wear = wearer(ctx.rng.fork('wear'));
  const seg = ctx.pick([28, 14, 8]);
  const black = (r: readonly Row[], segments = seg, relief?: TurnedOptions['relief']): Mesh =>
    turned({
      profile: rows(r, lod),
      segments,
      color: BLACK,
      strip: ENAMEL,
      ...(relief ? { relief } : {}),
    });
  const silver = (r: readonly Row[], segments = seg, relief?: TurnedOptions['relief']): Mesh =>
    turned({
      profile: rows(r, lod),
      segments,
      color: ALUMINIUM,
      strip: ALUMINIUM_PAINT,
      creaseDeg: 24,
      ...(relief ? { relief } : {}),
    });
  const wave = (a: number, n: number): number => 0.5 - 0.5 * dmath.cos(a * n);

  const ribs = (a: number): number => -FLUTE_DEEP * wave(a, FLUTES);
  // Barrel: twenty-four rounded ribs, dying out under the neck and over the coupling ring.
  const barrel = turned({
    profile: near
      ? [
          [BARREL_R - 0.002, 3 * IN],
          [BARREL_R - 0.002, 3.9 * IN],
          [BARREL_R, 4.4 * IN],
          [BARREL_R, 18.3 * IN],
          [BARREL_R - 0.002, 18.9 * IN],
          [BARREL_R - 0.002, 19.6 * IN],
        ]
      : [
          [BARREL_R, 3 * IN],
          [BARREL_R, (lod === 2 ? 21.5 : 19.8) * IN],
        ],
    segments: near ? FLUTES * 3 : seg,
    // Far off the eight-sided barrel turns a flat to the stencil's bearing.
    phase: near ? Math.PI / (FLUTES * 3) : lod === 2 ? Math.PI / 8 : 0,
    color: BLACK,
    strip: ENAMEL,
    ...(near ? { relief: (a, i) => (i === 2 || i === 3 ? ribs(a) : 0) } : {}),
  });
  const body: Mesh[] = [black(RING), barrel, black(NECK)];
  if (near)
    // Lugs that clamp the two halves of the coupling, front and back.
    for (const yaw of [0.25, 0.25 + Math.PI])
      body.push(
        place(
          merge(
            [
              place(pentagon(0.03, BLACK, ENAMEL, true), {
                at: [5.15 * IN, 0.012, 1.4 * IN],
                roll: Math.PI / 2,
              }),
              turned({
                profile: [
                  [0.017, 0.012],
                  [0.02, 0.018],
                  [0.02, 0.055],
                  [0.015, 0.062],
                  [0, 0.064],
                ],
                segments: 8,
                color: BLACK,
                strip: ENAMEL,
              }),
            ].map((m, k) => (k === 1 ? place(m, { at: [4.9 * IN, 0, 0] }) : m)),
          ),
          { yaw },
        ),
      );
  const steamerYaw = 0;
  const hoseYaw = -Math.PI / 2;
  const lobes = (n: number, deep: number, from: number, to: number): TurnedOptions['relief'] =>
    near ? (a, i) => (i >= from && i <= to ? deep * (wave(a, n) - 0.5) : 0) : undefined;
  const far = (p: readonly Vec2[]): Mesh =>
    turned({ profile: inches(p), segments: 7, color: BLACK, strip: ENAMEL });
  const nut = (tip: number, from: number): Mesh =>
    place(pentagon(tip - from * IN, BLACK, ENAMEL), { at: [0, 0, from * IN] });
  const caps =
    lod === 2
      ? [outward(far(FAR_STEAMER), steamerYaw), outward(far(FAR_HOSE), hoseYaw)]
      : [
          outward(black(STEAMER_NECK, near ? 24 : 12), steamerYaw),
          outward(black(STEAMER_CAP, near ? 48 : 12, lobes(16, 0.0075, 2, 3)), steamerYaw),
          outward(black(STEAMER_BOSS, near ? 16 : 8), steamerYaw),
          outward(nut(HYDRANT.steamer, 6.85), steamerYaw),
          outward(black(HOSE_NECK, near ? 18 : 10), hoseYaw),
          outward(black(HOSE_CAP, near ? 30 : 10, lobes(10, 0.006, 2, 3)), hoseYaw),
          outward(black(HOSE_BOSS, near ? 14 : 7), hoseYaw),
          outward(nut(HYDRANT.hose, 7.7), hoseYaw),
        ];
  ctx.part(
    'barrel',
    wear(
      merge(body),
      lod === 2
        ? { splash: 0.09, splashStrength: 0.3 }
        : { dust: 0.2, splash: 0.16, splashStrength: 0.3, rust: 0.55, rustTop: 0.11 },
    ),
  );
  ctx.part('caps', wear(merge(caps), { dust: 0.2 }));
  // Bonnet: ribbed dome over the plain stepped brim.
  const bonnet = [
    silver(BRIM, near ? 32 : seg),
    silver(
      DOME,
      near ? RIBS * 4 : seg,
      // The last ring tucks under the crown, whose twenty sides fall short of a circle; farther off
      // the two have the same sides and share the ring.
      near ? (a, i) => (i === 4 ? -0.0012 : i > 0 ? -0.0085 * wave(a, RIBS) : 0) : undefined,
    ),
    silver(CROWN, near ? 20 : seg),
    place(pentagon(HYDRANT.height - 29.05 * IN, ALUMINIUM, ALUMINIUM_PAINT), {
      at: [0, 0, 29.05 * IN],
    }),
  ];
  ctx.part('bonnet', wear(merge(bonnet), { dust: 0.18 }));
  if (near) {
    // Chains: from an eye under the neck, between the outlets, to the near edge of each cap's rim.
    const eye: Vec3 = [BARREL_R * 0.74, -BARREL_R * 0.74, 18.6 * IN];
    const z = HYDRANT.outletZ;
    ctx.part(
      'chains',
      merge(
        [
          chain(eye, [5 * IN, -2.1 * IN, z + 2.85 * IN], 0.026, 7, 3),
          chain(eye, [1.3 * IN, -5.4 * IN, z + 1.72 * IN], 0.03, 8, 3),
          turned({
            profile: [
              [0.011, 18.2 * IN],
              [0.013, 18.6 * IN],
              [0.011, 19 * IN],
              [0, 19.05 * IN],
            ],
            segments: 8,
            color: BLACK,
            strip: ENAMEL,
          }),
        ].map((m, k) => (k === 2 ? place(m, { at: [eye[0], eye[1], 0] }) : m)),
      ),
    );
  }
  const eight = place(
    text('8', {
      origin: [0, 0, 0],
      height: 4.5 * IN,
      font: 'sans',
      weight: 0.17,
      segments: ctx.pick([3, 1, 1]),
      align: 'centre',
      color: WHITE,
      strip: ENAMEL,
    }),
    { at: [0, 0, 5.2 * IN] },
  );
  ctx.part(
    'main_size',
    lod === 2
      ? place(eight, {
          yaw: STENCIL_YAW,
          at: [FAR_FLAT * dmath.cos(STENCIL_YAW), FAR_FLAT * dmath.sin(STENCIL_YAW), 0],
        })
      : // Stencilled over the ribs: split fine enough to dip into each flute with the paint.
        // `tessellate` forgets the strip its input was mapped onto.
        wrapOnto(
          mappedOnto(tessellate(eight, near ? 0.0135 : 1), ENAMEL),
          BARREL_R - 0.0004,
          STENCIL_YAW,
          near ? (a) => 0.75 * ribs(a) : undefined,
        ),
  );
  ctx.socket('outlet_steamer', {
    kind: 'attach',
    at: [HYDRANT.steamer, 0, HYDRANT.outletZ],
    dir: [1, 0, 0],
    data: { bore: 0.1143 },
  });
  ctx.socket('outlet_hose', {
    kind: 'attach',
    at: [0, -HYDRANT.hose, HYDRANT.outletZ],
    dir: [0, -1, 0],
    data: { bore: 0.0635 },
  });
}
