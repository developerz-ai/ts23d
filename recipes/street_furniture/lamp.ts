// NYC DOT Type B lamppost with its "Central Park" luminaire: every radius and height below is read
// off drawings LP-022 and LUM-005 (lamp-profiles.ts). The post is a stack of turned shells sharing
// their edge rings, plain enamel or the painted ornament (ornament.ts) in turn; the lantern is an
// obscuring globe (the emissive part) under a black dome, held by the cast basket of basket.ts.
// Dimensions: README.md.

import {
  type BuildContext,
  dmath,
  type Mesh,
  MeshBuilder,
  mappedOnto,
  merge,
  place,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { basket } from './basket.ts';
import { carried } from './far-wear.ts';
import { IN, type Row, rows } from './inches.ts';
import {
  BASE,
  BEAD_HIGH,
  BEAD_LOW,
  CAP,
  CAP_PLATE,
  CAPITAL,
  COLUMN_FOOT,
  COVE,
  CUP,
  DOME,
  FAR_POST,
  FINIAL,
  FOOT,
  FOOT_LEAVES,
  GLOBE,
  LIP,
  RING,
  RING_HIGH,
  RING_LOW,
  SHAFT,
  VASE,
  VASE_LIP_FAR,
  WREATH,
} from './lamp-profiles.ts';
import { BLACK, ENAMEL } from './materials.ts';
import { type Motif, motifUv, ORNAMENT } from './ornament.ts';
import { turned } from './turned.ts';
import { type WearOptions, wearer } from './wear.ts';

export const LAMP = {
  width: 18 * IN,
  base: 17.9375 * IN,
  height: (CAP + 26) * IN,
  globe: 14 * IN,
  lightZ: (CAP + 12) * IN,
} as const;

/** Sides of the turned shells at each LOD. */
const SEGMENTS: readonly [number, number, number] = [24, 12, 6];

/** The pedestal shaft: eight painted sunk panels, one whole panel per band of the strip. It runs `lap`
 *  inches into the rings at both ends. */
function panels(columns: number, lap: number): Mesh {
  const uv = motifUv('panel');
  const mb = new MeshBuilder();
  const n = 8 * columns;
  const angle = (k: number): number => (k / n) * Math.PI * 2;
  for (let p = 0; p < 8; p++)
    for (let c = 0; c < columns; c++) {
      const ids: number[] = [];
      for (const [dk, up] of [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ] as const) {
        const a = angle(p * columns + c + dk);
        const nrm: Vec3 = [dmath.cos(a), dmath.sin(a), 0];
        ids.push(
          mb.vertex({
            p: [
              nrm[0] * SHAFT.r * IN,
              nrm[1] * SHAFT.r * IN,
              (up ? SHAFT.z1 + lap : SHAFT.z0 - lap) * IN,
            ],
            n: nrm,
            uv: uv(up, (c + dk) / columns) as Vec2,
            color: BLACK,
          }),
        );
      }
      const [a = 0, b = 0, d = 0, e = 0] = ids;
      mb.quad(a, b, d, e);
    }
  return mappedOnto(mb.build(), ORNAMENT);
}

/** A flute's depth across its width: 0 on the fillets between flutes, 1 along its middle. */
const flute = (a: number, n: number): number => Math.abs(dmath.sin((a * n) / 2));

/** Turned shells of plain enamel, and bands of the painted ornament, as a LOD divides them. */
function kit(lod: number): {
  iron: (r: readonly Row[], lift?: number, segments?: number) => Mesh;
  cast: (r: readonly Row[], m: Motif, lift?: number) => Mesh;
} {
  const seg = SEGMENTS[lod] ?? 6;
  const iron = (r: readonly Row[], lift = 0, segments = seg): Mesh =>
    place(turned({ profile: rows(r, lod), segments, color: BLACK, strip: ENAMEL }), {
      at: [0, 0, lift * IN],
    });
  /** A band of the painted ornament, once round. */
  const cast = (r: readonly Row[], m: Motif, lift = 0): Mesh =>
    place(
      turned({
        profile: rows(r, lod),
        segments: seg,
        color: BLACK,
        strip: ORNAMENT,
        uv: motifUv(m),
      }),
      { at: [0, 0, lift * IN] },
    );
  return { iron, cast };
}

/** The post's stack of castings, up close. */
function castings(lod: number): Mesh {
  const { iron, cast } = kit(lod);
  return merge([
    iron(BASE),
    cast(COVE, 'cove'),
    iron(RING),
    // Sixteen sides cannot share an edge with twelve: the mid shaft is sunk into its rings.
    lod === 0 ? panels(3, 0) : panels(2, 0.4),
    iron(RING_LOW),
    cast(WREATH, 'wreath'),
    iron(RING_HIGH),
    cast(COLUMN_FOOT, 'vase'),
    iron(BEAD_LOW),
    cast(VASE, 'vase'),
    ...(lod === 0 ? [iron(LIP)] : [iron(VASE_LIP_FAR)]),
    // Eight quarter-inch flutes with narrow fillets between them (section Y-Y).
    turned({
      profile: [
        [2 * IN, 48.6 * IN],
        [1.75 * IN, 101 * IN],
      ],
      segments: lod === 0 ? 48 : 8,
      color: BLACK,
      strip: ENAMEL,
      ...(lod === 0 ? { relief: (a: number) => -0.25 * IN * dmath.pow(flute(a, 8), 0.8) } : {}),
    }),
    iron(BEAD_HIGH),
    cast(CAPITAL, 'capital'),
    iron(CAP_PLATE),
  ]);
}

/** What the lantern stands on: its leafed foot and the globe's cup. */
function lanternFoot(lod: number): Mesh[] {
  const { iron, cast } = kit(lod);
  return [iron(FOOT, CAP), cast(FOOT_LEAVES, 'capital', CAP), iron(CUP, CAP)];
}

const rim = 8.6 * IN;
const POST_WEAR: WearOptions = {
  dust: 0.22,
  splash: 0.34,
  splashStrength: 0.4,
  rust: 0.75,
  rustTop: 0.3,
  // Shoes and mowers take the paint off the base's band; rain leaves the joints of the castings.
  bare: (p) => (dmath.hypot(p[0], p[1]) > rim && p[2] > 0.2 * IN ? 0.8 : 0),
  stain: (p) => JOINTS.reduce((most, z) => Math.max(most, below(p[2], z, 0.07)), 0) * weathered(p),
};
/** How much of the rain a side gets: it comes from the front right, as the wind does, and leaves the lee
 *  nearly dry. (Rust as strong all round was a painted band.) */
const weathered = (p: Vec3): number => {
  const off = dmath.atan2(p[1], p[0]) + 0.9;
  return 0.08 + 0.92 * dmath.pow(0.5 + 0.5 * dmath.cos(off), 1.6);
};
/** Water leaves the lantern where the cup stands on the cap plate. */
const cup = CAP * IN + 0.09;
const LANTERN_WEAR: WearOptions = {
  dust: 0.24,
  stain: (p) => weathered(p) * below(p[2], cup, 0.09),
};

export function lamp(ctx: BuildContext): void {
  const lod = ctx.lod;
  const wear = wearer(ctx.rng.fork('wear'));
  const seg = ctx.pick(SEGMENTS);
  const far = lod === 2;
  const { iron } = kit(lod);
  // Far off one run of six sides stands for the castings of the post and for the lantern's foot, in the
  // wear all of those have.
  const post = far
    ? carried(
        turned({
          profile: FAR_POST.map(([r, z]): Vec2 => [r * IN, z * IN]),
          segments: seg,
          color: BLACK,
          strip: ENAMEL,
        }),
        merge([wear(castings(0), POST_WEAR), wear(merge(lanternFoot(0)), LANTERN_WEAR)]),
        seg,
      )
    : wear(castings(lod), POST_WEAR);
  ctx.part('post', post);
  const lantern = [
    ...(far ? [] : lanternFoot(lod)),
    // Far off the dome has the globe's eight sides, so no corner of the globe comes through it.
    iron(DOME, CAP, far ? 8 : seg),
    place(
      turned({
        profile: rows(FINIAL, lod),
        segments: ctx.pick([10, 6, 4]),
        color: BLACK,
        strip: ENAMEL,
      }),
      { at: [0, 0, CAP * IN] },
    ),
    basket(lod, CAP * IN),
  ];
  ctx.part('lantern', wear(merge(lantern), LANTERN_WEAR));
  const globe = turned({
    profile: rows(GLOBE, lod),
    segments: far ? 8 : seg,
    color: GLOBE_TINT,
    strip: 'plastic',
  });
  ctx.part('globe', place(soiled(globe), { at: [0, 0, CAP * IN] }));
  ctx.socket('lamp_light', {
    kind: 'light',
    at: [0, 0, LAMP.lightZ],
    data: { light: 'point', color: '#ffd9a3', intensity: 320, range: 14 },
  });
}

/** Obscuring polycarbonate, faintly warm. */
const GLOBE_TINT: Vec3 = [0.94, 0.92, 0.85];
/** Dust and dead insects lie in the bottom of a globe nobody opens. */
const GLOBE_DIRT: Vec3 = [0.3, 0.23, 0.13];

/** Heights of the joints that leave a stain, metres: only where rings close below end it. On a plain
 *  shaft, whose next ring is half a metre off, it would run the whole length. */
const JOINTS = [6.9, 39.3, 48.4].map((z) => z * IN);

/** 1 at height `z`, gone `run` metres below it and at once above: how far a stain has run down. */
const below = (at: number, z: number, run: number): number =>
  at > z + 0.004 ? 0 : Math.max(0, 1 - (z - at) / run);

/** The globe's own dirt, thickest at its foot. */
function soiled(m: Mesh): Mesh {
  const colors = new Float32Array(m.colors);
  const foot = (GLOBE[0]?.[1] ?? 0) * IN;
  for (let i = 0; i < colors.length; i += 3) {
    const t = Math.max(0, 1 - ((m.positions[i + 2] ?? 0) - foot) / 0.16);
    for (let k = 0; k < 3; k++) {
      const c = colors[i + k] ?? 0;
      colors[i + k] = c + ((GLOBE_DIRT[k] ?? 0) - c) * t * t * 0.85;
    }
  }
  return { ...m, colors };
}
