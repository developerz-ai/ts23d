// The perforated street basket: a tapered drum of perforated sheet (cutout, one skin, both sides
// seen), twelve flat straps that kink out under a solid lettered band, a mid hoop, a rolled flat rim
// and a floor plate. The far LOD swaps the holes for a plain dark drum. Dimensions: README.md.

import {
  type BuildContext,
  dmath,
  type Mesh,
  merge,
  place,
  planar,
  text,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { BAND_R, BAND_Z, BIN, SKIN, STRAP_T, STRAPS, skin, skinR, strap } from './bin-parts.ts';
import { IN } from './inches.ts';
import { ENAMEL, GREEN, WHITE } from './materials.ts';
import { wrapOnto } from './plate.ts';
import { turned } from './turned.ts';
import { wearer } from './wear.ts';

/** The drum's steel as if it had no holes, for its mass: 14 gauge (1.9 mm), about 40 % open. ESTIMATE. */
const SHEET = 0.0011;
const STEEL = 7850;
/** The lettering faces the three-quarter view. */
const LETTER_YAW = (-38 * Math.PI) / 180;

export function bin(ctx: BuildContext): void {
  const lod = ctx.lod;
  const wear = wearer(ctx.rng.fork('wear'));
  const seg = ctx.pick([36, 18, 12]);
  const ring = (profile: readonly Vec2[]): Mesh =>
    turned({ profile, segments: seg, color: GREEN, strip: ENAMEL });
  const t = 0.004;
  // Band: outside, rolled rim, inside; its lower edge closed so the sheet has thickness.
  const band = ring(
    lod === 2
      ? [
          [BAND_R, BAND_Z - 0.01],
          [BAND_R, BIN.height],
          [BAND_R - 0.012, BIN.height],
          // Into the drum, which carries it.
          [SKIN[1][0] - 0.002, BAND_Z - 0.01],
        ]
      : [
          [BAND_R - t, BAND_Z - 0.012],
          [BAND_R, BAND_Z - 0.012],
          [BAND_R, BIN.height - 0.007],
          [BIN.top, BIN.height - 0.007],
          [BIN.top, BIN.height],
          [BAND_R - 0.006, BIN.height],
          [BAND_R - 0.006, BAND_Z - 0.012],
        ],
  );
  const foot = ring(
    lod === 2
      ? [
          [BIN.bottom, 0],
          [BIN.bottom, 0.03],
          [0, 0.03],
        ]
      : [
          [BIN.bottom - 0.004, 0],
          [BIN.bottom - 0.004, 0.03],
          [BIN.bottom - 0.012, 0.03],
          [BIN.bottom - 0.012, 0.02],
          [0, 0.02],
        ],
  );
  const frame: Mesh[] = [band, foot];
  const one = strap(lod);
  for (let k = 0; k < STRAPS; k++)
    frame.push(place(one, { yaw: ((k + 0.5) / STRAPS) * Math.PI * 2 }));
  if (lod < 2) {
    const [r, z, d] = [skinR(BIN.hoop) + STRAP_T + 0.003, BIN.hoop, 0.0055];
    // A 7/16 in rod hoop, welded across the straps.
    frame.push(
      ring(
        lod === 0
          ? [
              [r - d, z],
              [r - d * 0.3, z - d],
              [r + d * 0.7, z - d * 0.7],
              [r + d, z],
              [r + d * 0.7, z + d * 0.7],
              [r - d * 0.3, z + d],
              [r - d, z],
            ]
          : [
              [r - d, z - d],
              [r + d, z],
              [r - d, z + d],
              // The inside shows through the holes, across the bin.
              [r - d, z - d],
            ],
      ),
    );
  }
  ctx.part(
    'frame',
    wear(merge(frame), {
      dust: 0.22,
      splash: 0.16,
      splashStrength: 0.35,
      rust: 0.9,
      rustTop: 0.16,
    }),
  );
  if (lod === 2) {
    const wall = (profile: readonly Vec2[]): Mesh =>
      turned({
        profile,
        segments: STRAPS,
        color: FAR_DRUM,
        strip: ENAMEL,
      });
    const [low, high] = SKIN;
    // Outside and, turned the other way, inside: the mouth is open to anyone taller than the bin.
    const inner = [high, low].map(([r, z]): Vec2 => [r - 0.001, z]);
    ctx.part('drum', wear(merge([wall([low, high]), wall(inner)]), {}), {
      shell: SHEET / 2,
      density: STEEL,
    });
  } else
    ctx.part('drum', wear(skin(seg, lod === 0 ? 1 : 2), { splash: 0.2, splashStrength: 0.35 }), {
      surface: 'cutout',
      shell: SHEET,
      density: STEEL,
    });
  if (lod < 2) {
    const flat = text('Keep Our City Clean', {
      origin: [0, 0, 0],
      height: 1.45 * IN,
      // LOD1 keeps the line in plain strokes: the serifs alone cost 700 triangles.
      font: ctx.pick(['serif', 'sans', 'sans'] as const),
      weight: 0.12,
      cap: ctx.pick(['round', 'square', 'square'] as const),
      segments: ctx.pick([2, 1, 1]),
      align: 'centre',
      color: WHITE,
      strip: ENAMEL,
    });
    const line = place(flat, { at: [0, 0, BIN.height - BIN.band / 2 - 0.0215] });
    // LOD1's eighteen flats fall 4 mm short of the circle: the letters follow them, proud enough to
    // span a corner. LOD0's thirty-six fall 1 mm short, which the letters' own thickness covers.
    const half = Math.PI / seg;
    const flats = (a: number): number => {
      const off = a - (2 * Math.floor(a / (2 * half)) + 1) * half;
      return BAND_R * (dmath.cos(half) / dmath.cos(off) - 1) + 0.0012;
    };
    ctx.part(
      'lettering',
      wrapOnto(line, BAND_R - 0.0014, LETTER_YAW, lod === 0 ? undefined : flats),
    );
  }
  // Far off the line of lettering is a paler stroke along the band, one length to each of its flats.
  if (lod === 2) {
    const r = BAND_R * dmath.cos(Math.PI / seg) + 0.0004;
    const [low, high] = [BIN.height - 0.066, BIN.height - 0.036];
    const stroke = planar({
      points: [
        [r, -0.06, low],
        [r, 0.06, low],
        [r, 0.06, high],
        [r, -0.06, high],
      ],
      color: FAR_LETTERS,
      strip: ENAMEL,
    });
    const flat = (k: number): number => ((k + 0.5) / seg) * Math.PI * 2;
    ctx.part('lettering', merge([-3, -2, -1].map((k) => place(stroke, { yaw: flat(k) }))));
  }
  ctx.socket('litter', { kind: 'interact', at: [0, 0, BIN.height], dir: [0, 0, 1] });
}

/** Letters and band averaged at a distance. */
const FAR_LETTERS: Vec3 = [
  WHITE[0] * 0.3 + GREEN[0] * 0.7,
  WHITE[1] * 0.3 + GREEN[1] * 0.7,
  WHITE[2] * 0.3 + GREEN[2] * 0.7,
];
/** Holes and steel averaged at a distance: the drum's green darkened by what shows through. */
const FAR_DRUM: Vec3 = [GREEN[0] * 0.55, GREEN[1] * 0.55, GREEN[2] * 0.55];
