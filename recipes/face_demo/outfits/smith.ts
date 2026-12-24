// The dwarf's clothes: a smith's gambeson of madder-red wool, quilted in upright channels and
// closed down the front, under a thick leather yoke bound in brass studs, with two straps buckled
// over the shoulders.

import { HIDE, LINEN, WOOL } from '../../_lib/bust/cloth-strips.ts';
import { type ClothSpec, clothPatch, faceOf } from '../../_lib/bust/drape/cloth.ts';
import { buckle } from '../../_lib/bust/drape/fittings.ts';
import { marked } from '../../_lib/bust/drape/mend.ts';
import {
  both,
  type Chart,
  deg,
  dyed,
  fold,
  folded,
  handled,
  mirrored,
  near,
  type Outfit,
  type Piece,
  ramp,
  type Tailor,
  through,
} from '../../_lib/bust/drape/tailor.ts';
import { OLD_METAL, tarnished } from '../../_lib/bust/drape/tarnish.ts';
import { band, stitches, studs } from '../../_lib/bust/drape/trim.ts';
import { mul, type V } from '../../_lib/bust/kit.ts';

const MADDER: V = [0.26, 0.055, 0.035];
const LEATHER: V = [0.1, 0.052, 0.028];
const BRASS: V = [0.72, 0.56, 0.3];
const THREAD: V = [0.5, 0.36, 0.2];
/** Sparks off the anvil: leather burnt pale in the middle, black round it; wool only black. */
const ASH: V = [0.3, 0.2, 0.12];
const CHAR: V = [0.022, 0.014, 0.01];
/** Quilted channels round the body. */
const CHANNELS = 38;

const yokeTop = (a: number): number => 0.02 + 0.09 * near(a, 0, deg(60));
const yokeBottom = (a: number): number => 0.3 + 0.12 * near(a, 0, deg(70));

export const SMITH: Outfit = {
  shows: (a) => yokeTop(a) + 0.01,
  pieces: (t: Tailor): Piece[] => {
    const { form, s } = t;
    // (Pressed flat toward the socle, where the channels run together.)
    const puff = (a: number, k: number): number => {
      const x = Math.abs((((((a / (2 * Math.PI)) * CHANNELS) % 1) + 1.5) % 1) - 0.5) * 2;
      return 0.005 * s * (1 - 0.7 * ramp(k, 0.72, 0.98)) * Math.sqrt(Math.max(0, 1 - x * x));
    };
    const drag = folded(
      t,
      mirrored([
        fold(s, [66, 0.42, 46, 0.6, 26, 0.76], 14, 3, [0.3, 0.5]),
        fold(s, [96, 0.5, 92, 0.7, 84, 0.98], 16, 3, [0.3, 0.1]),
        fold(s, [82, 0.52, 74, 0.72, 62, 0.98], 12, -2.5, [0.3, 0.1]),
        fold(s, [118, 0.5, 122, 0.7, 118, 0.98], 16, 3, [0.3, 0.1]),
      ]),
    );
    const coat: ClothSpec = {
      top: (a) => yokeBottom(a) - 0.06,
      bottom: () => 1,
      lift: 0.006 * s,
      thick: 0.004 * s,
      relief: t.lod < 2 ? both(puff, drag) : drag,
      color: marked(
        t,
        [
          { at: [deg(-66), 0.62], r: 0.018, color: CHAR, by: 0.9 },
          { at: [deg(-14), 0.74], r: 0.012, color: CHAR, by: 0.85 },
        ],
        dyed(t, 'coat', {
          color: MADDER,
          dust: 0.22,
          soil: 0.5,
          mud: 0.3,
          soot: 0.6,
          relief: 0.005 * s,
        }),
      ),
      size: t.pick([
        [CHANNELS * 5, 20],
        [CHANNELS * 2, 7],
        [26, 6],
      ]),
    };
    const yoke: ClothSpec = {
      top: yokeTop,
      bottom: yokeBottom,
      lift: (_a, k) => (0.0085 + 0.004 * Math.min(1, k / 0.2)) * s,
      thick: 0.0048 * s,
      tuck: 0.012 * s,
      relief: folded(
        t,
        mirrored([
          fold(s, [72, 0.06, 70, 0.2, 64, 0.34], 12, 2.4),
          fold(s, [128, 0.06, 130, 0.18, 132, 0.3], 14, 2.2),
        ]),
      ),
      color: marked(
        t,
        [
          { at: [deg(-48), 0.24], r: 0.017, color: ASH, by: 0.85, rim: CHAR },
          { at: [deg(-33), 0.32], r: 0.011, color: ASH, by: 0.8, rim: CHAR },
          { at: [deg(52), 0.27], r: 0.014, color: ASH, by: 0.85, rim: CHAR },
        ],
        dyed(t, 'yoke', {
          color: LEATHER,
          dust: 0.12,
          edge: 0.55,
          soil: 0.1,
          sweat: 0.8,
          soot: 0.85,
        }),
      ),
      size: t.pick([
        [112, 9],
        [50, 3],
        [26, 3],
      ]),
    };
    const onYoke = faceOf(form, yoke);
    const round =
      (edge: (a: number) => number, d: number) =>
      (u: number): Chart => {
        const a = (u - 0.5) * 2 * Math.PI;
        return [a, edge(a) + d];
      };
    const pieces: Piece[] = [
      { mesh: clothPatch(form, coat), strip: WOOL },
      { mesh: clothPatch(form, yoke), strip: HIDE },
    ];
    if (t.lod === 2) return pieces;
    pieces.push({
      mesh: tarnished(
        t,
        'stud',
        'brass',
        studs({
          on: onYoke,
          path: round(yokeBottom, -0.035),
          closed: true,
          n: 120,
          r: 0.0036 * s,
          step: 0.019 * s,
          sides: t.pick([10, 4, 4]),
          color: BRASS,
        }),
      ),
      strip: OLD_METAL,
    });
    // The rolled neck edge, whipped, and a tooled line inside the studs.
    pieces.push({
      mesh: band({
        on: onYoke,
        path: round(yokeTop, 0.018),
        closed: true,
        n: t.pick([120, 48, 24]),
        width: 0.0062 * s,
        thick: 0.0026 * s,
        color: handled(mul(LEATHER, 1.7)),
      }),
      strip: HIDE,
    });
    if (t.lod === 0)
      for (const d of [-0.07, 0.045])
        pieces.push({
          mesh: stitches({
            on: faceOf(form, yoke, 0.0004 * s),
            path: round(d < 0 ? yokeBottom : yokeTop, d),
            closed: true,
            n: 200,
            long: 0.005 * s,
            gap: 0.0035 * s,
            width: 0.0008 * s,
            color: THREAD,
          }),
          strip: LINEN,
        });
    // A strap over each shoulder, from the yoke down to a buckle on the chest.
    for (const k of [1, -1]) {
      const strap = through([
        [deg(136 * k), 0.95],
        [deg(120 * k), 0.6],
        [deg(94 * k), 0.36],
        [deg(66 * k), 0.4],
        [deg(48 * k), 0.58],
        [deg(38 * k), 0.8],
        [deg(33 * k), 0.99],
      ]);
      pieces.push({
        mesh: band({
          on: faceOf(form, { lift: (0.006 + 0.0036) * s }, 0.0005 * s),
          path: strap,
          n: t.pick([80, 36, 10]),
          width: 0.0125 * s,
          thick: 0.0036 * s,
          color: handled(mul(LEATHER, 1.25)),
        }),
        strip: HIDE,
      });
      pieces.push({
        mesh: tarnished(
          t,
          'buckle',
          'brass',
          buckle(faceOf(form, { lift: 0.0128 * s }), strap(0.7), {
            turn: deg(90 - 9 * k),
            long: 0.026 * s,
            wide: 0.034 * s,
            bar: 0.0021 * s,
            sides: t.pick([6, 4, 3]),
            color: BRASS,
          }),
        ),
        strip: OLD_METAL,
      });
    }
    return pieces;
  },
};
