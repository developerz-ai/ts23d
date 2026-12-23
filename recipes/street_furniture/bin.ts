// The perforated street basket: a tapered drum of perforated sheet (cutout, one skin, both sides
// seen), twelve flat straps that kink out under a solid lettered band, a mid hoop, a rolled flat rim
// and a floor plate. The far LOD closes the drum and paints its holes as dark gaps. Dimensions: README.md.

import {
  type BuildContext,
  dmath,
  type Mesh,
  merge,
  place,
  planar,
  type Rng,
  text,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import {
  BAND_R,
  BAND_Z,
  BIN,
  floorNet,
  gaps,
  SKIN,
  STRAP_T,
  STRAPS,
  skin,
  skinR,
  strap,
} from './bin-parts.ts';
import { carried } from './far-wear.ts';
import { IN } from './inches.ts';
import { ENAMEL, GREEN, WHITE } from './materials.ts';
import { wrapOnto } from './plate.ts';
import { turned } from './turned.ts';
import { stretches, type WearOptions, type Where, wearer } from './wear.ts';

/** The drum's steel as if it had no holes, for its mass: 14 gauge (1.9 mm), about 40 % open. ESTIMATE. */
const SHEET = 0.0011;
const STEEL = 7850;
/** The lettering faces the three-quarter view. */
const LETTER_YAW = (-38 * Math.PI) / 180;

const SKIN_WEAR: WearOptions = { splash: 0.2, splashStrength: 0.35 };

/** Bare metal where the truck's crew grabs the rim and the hoop and the foot's edge scrape along the kerb:
 *  in stretches, some across the whole rim, some on one edge of it. */
function scrapes(rng: Rng, far: boolean): Where {
  const worn = (name: string, pieces: number, share: number) =>
    stretches(rng.fork(name), pieces, share);
  const [top, over, lip] = [worn('rim', 5, 0.6), worn('rim_in', 4, 0.5), worn('rim_out', 6, 0.45)];
  const [hoop, under, foot] = [
    worn('hoop', 5, 0.5),
    worn('hoop_low', 4, 0.4),
    worn('foot', 6, 0.6),
  ];
  return (p, n) => {
    const [r, a] = [dmath.hypot(p[0], p[1]), dmath.atan2(p[1], p[0])];
    if (p[2] > BIN.height - 0.008) {
      if (far) return n[2] > 0.5 ? 0.8 * top(a) : 0;
      if (r > BAND_R + 0.002) return 0.9 * (p[2] > BIN.height - 0.001 ? top(a) : lip(a));
      return n[2] > 0.5 ? 0.9 * top(a) * over(a) : 0;
    }
    if (Math.abs(p[2] - BIN.hoop) < 0.006 && (far || r > skinR(BIN.hoop) + STRAP_T + 0.004))
      return 0.8 * (p[2] < BIN.hoop - 0.001 ? under(a) : hoop(a));
    return p[2] < 0.002 ? 0.75 * foot(a) : 0;
  };
}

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
        ],
  );
  const frame: Mesh[] = [band, foot];
  // Its edge ends inside the foot's wall.
  if (lod < 2)
    frame.push(floorNet(BIN.bottom - 0.0075, 0.02, lod === 0 ? 12 : 9, lod === 0 ? 10 : 5));
  const one = strap(lod);
  for (let k = 0; k < STRAPS; k++)
    frame.push(place(one, { yaw: ((k + 0.5) / STRAPS) * Math.PI * 2 }));
  if (lod === 2) {
    // Flat round the straps, and nothing to look at from inside.
    const [out, d] = [skinR(BIN.hoop) + 0.0009, 0.0055];
    frame.push(
      ring([
        [out, BIN.hoop - d],
        [out, BIN.hoop + d],
      ]),
    );
  } else {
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
      bare: scrapes(ctx.rng, lod === 2),
    }),
  );
  if (lod === 2) {
    const wall = (profile: readonly Vec2[]): Mesh =>
      turned({ profile, segments: STRAPS, color: GREEN, strip: ENAMEL });
    const [low, high] = SKIN;
    // Outside and, turned the other way, inside: the mouth is open to anyone taller than the bin.
    const inner = [high, low].map(([r, z]): Vec2 => [r - 0.001, z]);
    const near = wear(skin(36, 1), SKIN_WEAR);
    const holes = gaps(GAP_TONE);
    ctx.part(
      'drum',
      merge([
        ...[wall([low, high]), wall(inner)].map((m) => carried(m, near, STRAPS)),
        ...Array.from({ length: STRAPS }, (_, k) =>
          place(holes, { yaw: ((k + 0.5) / STRAPS) * Math.PI * 2 }),
        ),
      ]),
      { shell: SHEET / 2, density: STEEL },
    );
  } else
    ctx.part('drum', wear(skin(seg, lod === 0 ? 1 : 2), SKIN_WEAR), {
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
/** A gap of the far drum: the far side's shaded inside, seen through a hole. */
const GAP_TONE: Vec3 = [GREEN[0] * 0.42, GREEN[1] * 0.42, GREEN[2] * 0.42];
