// A.P. Smith "O'Brien" S-series hydrant as New York sets it: fluted barrel on a breakaway coupling
// ring, wide-brimmed ribbed bonnet, a 4½ in outlet on +X and a 2½ in one on −Y, pentagon nuts and
// chained caps. Black barrel, bright aluminium bonnet, main size stencilled in white between the
// outlets. Inches scaled from the maker's elevation; dimensions: README.md.

import {
  type BuildContext,
  dmath,
  type Mesh,
  merge,
  place,
  text,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { tessellate } from '../_lib/finish/finish.ts';
import { chain } from './chain.ts';
import { carried } from './far-wear.ts';
import {
  BRIM,
  CROWN,
  DOME,
  FAR_HOSE,
  FAR_RING,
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
import { type WearOptions, wearer } from './wear.ts';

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
function pentagon(
  h: number,
  color: Vec3,
  strip: TurnedOptions['strip'],
  { base = false, far = false } = {},
): Mesh {
  // Point to flat = R (1 + cos 36°).
  const r = (1.5 * IN) / (1 + dmath.cos(Math.PI / 5));
  const flat = turned({
    profile: [
      ...(base ? ([[0, 0]] as const) : []),
      [r * 1.06, 0],
      // Far off nobody sees its eased edge.
      ...(far ? [] : ([[r * 0.94, h - 0.002]] as const)),
      [r * (far ? 0.94 : 0.82), h],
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

const wave = (a: number, n: number): number => 0.5 - 0.5 * dmath.cos(a * n);
const ribs = (a: number): number => -FLUTE_DEEP * wave(a, FLUTES);
/** Corner of the far barrel: a flat of its eight turns to the stencil's bearing, and the collar's with it. */
const FAR_PHASE = Math.PI / 8;

/** The coupling ring, the barrel and its neck, up close: twenty-four rounded ribs that die out under the
 *  neck and over the ring. */
function castings(): { ring: Mesh; shaft: Mesh } {
  const plainly = (r: readonly Row[]): Mesh =>
    turned({ profile: rows(r, 0), segments: 28, color: BLACK, strip: ENAMEL });
  const barrel = turned({
    profile: [
      [BARREL_R - 0.002, 3 * IN],
      [BARREL_R - 0.002, 3.9 * IN],
      [BARREL_R, 4.4 * IN],
      [BARREL_R, 18.3 * IN],
      [BARREL_R - 0.002, 18.9 * IN],
      [BARREL_R - 0.002, 19.6 * IN],
    ],
    segments: FLUTES * 3,
    phase: Math.PI / (FLUTES * 3),
    color: BLACK,
    strip: ENAMEL,
    relief: (a, i) => (i === 2 || i === 3 ? ribs(a) : 0),
  });
  return { ring: plainly(RING), shaft: merge([barrel, plainly(NECK)]) };
}

/** The barrel farther off, without its ribs. */
const plain = (lod: number): Mesh =>
  turned({
    profile: [
      [BARREL_R, 3 * IN],
      [BARREL_R, (lod === 2 ? 21.5 : 19.8) * IN],
    ],
    segments: lod === 2 ? 8 : 14,
    phase: lod === 2 ? FAR_PHASE : 0,
    color: BLACK,
    strip: ENAMEL,
  });

const BODY_WEAR: WearOptions = {
  dust: 0.24,
  splash: 0.18,
  splashStrength: 0.35,
  rust: 0.8,
  rustTop: 0.13,
  // Under each outlet, where it drips, and round the neck's joint.
  stain: (p) => {
    const bearing = Math.max(p[0], -p[1]) / Math.max(1e-6, dmath.hypot(p[0], p[1]));
    return p[2] < 5 * IN ? 0.9 * Math.max(0, (bearing - 0.93) / 0.07) : 0;
  },
};

export function hydrant(ctx: BuildContext): void {
  const lod = ctx.lod;
  const Z = HYDRANT.outletZ;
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
  const body: Mesh[] = near ? Object.values(castings()) : [black(RING), plain(lod), black(NECK)];
  if (near)
    // Lugs that clamp the two halves of the coupling, front and back.
    for (const yaw of [0.25, 0.25 + Math.PI])
      body.push(
        place(
          merge(
            [
              place(pentagon(0.03, BLACK, ENAMEL, { base: true }), {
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
  if (lod === 2) {
    // Its two shells in the wear of the castings they stand for.
    const collar = turned({
      profile: inches(FAR_RING),
      segments: 8,
      phase: FAR_PHASE,
      color: BLACK,
      strip: ENAMEL,
    });
    // Its colours are those of the near castings.
    const cast = castings();
    ctx.part(
      'barrel',
      merge([
        carried(collar, wear(cast.ring, BODY_WEAR), 8, FAR_PHASE),
        carried(plain(2), wear(cast.shaft, BODY_WEAR), 8, FAR_PHASE),
      ]),
    );
  } else ctx.part('barrel', wear(merge(body), BODY_WEAR));
  // The wrench bares the nuts, the caps' rims meet the pavement when they are taken off, and the
  // last water out of an outlet hangs from the underside of its cap.
  const out = (p: Vec3): number => Math.max(p[0], -p[1]);
  ctx.part(
    'caps',
    wear(merge(caps), {
      dust: 0.24,
      bare: (p) => {
        const nut = out(p) > 6.8 * IN && dmath.hypot(Math.min(p[0], -p[1]), p[2] - Z) < 0.026;
        return nut ? 0.95 : 0;
      },
      stain: (p, n) => (n[2] < -0.25 && out(p) > 4.6 * IN && out(p) < 6.6 * IN ? 0.75 : 0),
    }),
  );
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
    place(pentagon(HYDRANT.height - 29.05 * IN, ALUMINIUM, ALUMINIUM_PAINT, { far: lod === 2 }), {
      at: [0, 0, 29.05 * IN],
    }),
  ];
  const top = 29.3 * IN;
  ctx.part('bonnet', wear(merge(bonnet), { dust: 0.26, bare: (p) => (p[2] > top ? 0.9 : 0) }));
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
        wrapOnto(
          tessellate(eight, near ? 0.0135 : 1),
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
