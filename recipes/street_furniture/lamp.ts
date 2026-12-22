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
import { wearer } from './wear.ts';

export const LAMP = {
  width: 18 * IN,
  base: 17.9375 * IN,
  height: (CAP + 26) * IN,
  globe: 14 * IN,
  lightZ: (CAP + 12) * IN,
} as const;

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

export function lamp(ctx: BuildContext): void {
  const lod = ctx.lod;
  const wear = wearer(ctx.rng.fork('wear'));
  const seg = ctx.pick([24, 12, 6]);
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
  const far = lod === 2;
  const post = far
    ? turned({
        profile: FAR_POST.map(([r, z]): Vec2 => [r * IN, z * IN]),
        segments: seg,
        color: BLACK,
        strip: ENAMEL,
      })
    : merge([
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
  ctx.part('post', wear(post, { dust: 0.16, splash: 0.3, splashStrength: 0.3 }));
  const lantern = [
    ...(far ? [] : [iron(FOOT, CAP), cast(FOOT_LEAVES, 'capital', CAP), iron(CUP, CAP)]),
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
  ctx.part('lantern', wear(merge(lantern), { dust: 0.16 }));
  ctx.part(
    'globe',
    place(
      turned({
        profile: rows(GLOBE, lod),
        segments: far ? 8 : seg,
        color: GLOBE_TINT,
        strip: 'plastic',
      }),
      { at: [0, 0, CAP * IN] },
    ),
  );
  ctx.socket('lamp_light', {
    kind: 'light',
    at: [0, 0, LAMP.lightZ],
    data: { light: 'point', color: '#ffd9a3', intensity: 320, range: 14 },
  });
}

/** Obscuring polycarbonate, faintly warm. */
const GLOBE_TINT: Vec3 = [0.94, 0.92, 0.85];
