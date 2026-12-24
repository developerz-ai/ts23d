// The human's clothes: a man on the road. A linen shirt with a slit neck laced across, a brown wool
// tunic over it bound in leather at the neckline, and a bag strap over the right shoulder with a
// brass buckle on the chest.

import { dmath } from '@developerz.ai/ts23d';
import { HIDE, LINEN, WOOL } from '../../_lib/bust/cloth-strips.ts';
import { type ClothSpec, clothPatch, faceOf } from '../../_lib/bust/drape/cloth.ts';
import { marked, mended } from '../../_lib/bust/drape/mend.ts';
import {
  type Chart,
  deg,
  dyed,
  type FoldLine,
  fold,
  folded,
  handled,
  mirrored,
  near,
  type Outfit,
  type Piece,
  type Tailor,
  through,
} from '../../_lib/bust/drape/tailor.ts';
import { OLD_METAL, tarnished } from '../../_lib/bust/drape/tarnish.ts';
import { band, boss, cord, stitches } from '../../_lib/bust/drape/trim.ts';
import { add, lerp, mul, type V } from '../../_lib/bust/kit.ts';

const LINEN_C: V = [0.62, 0.55, 0.43];
const WOOL_C: V = [0.2, 0.125, 0.07];
const LEATHER: V = [0.12, 0.062, 0.032];
const THREAD: V = [0.5, 0.4, 0.26];

/** The shirt's slit and the tunic's wider neckline. */
const shirtTop = (a: number): number => 0.03 + 0.3 * Math.max(0, 1 - Math.abs(a) / deg(17));
const tunicTop = (a: number): number =>
  0.17 + 0.07 * near(a, 0, deg(80)) + 0.2 * near(a, 0, deg(34));

const tunicFolds = (s: number): FoldLine[] =>
  mirrored([
    // Pulled from the shoulder toward the chest and round under the arm.
    fold(s, [62, 0.3, 44, 0.46, 24, 0.62, 6, 0.72], 16, 5, [0.2, 0.5]),
    fold(s, [70, 0.36, 54, 0.54, 34, 0.72, 14, 0.86], 15, 5.5, [0.2, 0.4]),
    fold(s, [66, 0.33, 49, 0.5, 29, 0.67, 10, 0.79], 11, -5, [0.2, 0.45]),
    fold(s, [80, 0.42, 70, 0.6, 56, 0.78, 40, 0.95], 16, 5.5, [0.2, 0.2]),
    fold(s, [76, 0.4, 63, 0.58, 46, 0.76, 28, 0.92], 11, -5, [0.2, 0.3]),
    // Down the outside of the arm and gathered in toward the socle.
    fold(s, [96, 0.45, 94, 0.62, 88, 0.8, 80, 0.98], 17, 6, [0.3, 0.1]),
    fold(s, [88, 0.44, 83, 0.62, 73, 0.8, 61, 0.98], 12, -5, [0.3, 0.1]),
    fold(s, [112, 0.42, 114, 0.6, 112, 0.8, 106, 0.98], 17, 6, [0.3, 0.1]),
    fold(s, [104, 0.44, 104, 0.62, 100, 0.8, 93, 0.98], 12, -4.5, [0.3, 0.1]),
    // The back hangs from the shoulder blades.
    fold(s, [140, 0.35, 146, 0.55, 150, 0.78, 150, 0.98], 20, 5.5, [0.3, 0.1]),
    fold(s, [158, 0.4, 163, 0.6, 167, 0.98], 14, -4, [0.3, 0.1]),
  ]);

export const TRAVELLER: Outfit = {
  shows: shirtTop,
  pieces: (t: Tailor): Piece[] => {
    const { form, s } = t;
    const near0 = t.lod < 2;
    const shirt: ClothSpec = {
      top: shirtTop,
      bottom: (a) => tunicTop(a) + 0.06,
      lift: 0.004 * s,
      thick: 0.0022 * s,
      relief: folded(
        t,
        mirrored([
          fold(s, [20, 0.1, 17, 0.3, 10, 0.45], 9, 3),
          fold(s, [42, 0.06, 38, 0.2, 30, 0.34], 10, 2.8),
        ]),
      ),
      color: dyed(t, 'shirt', {
        color: LINEN_C,
        dust: 0.1,
        edge: 0.15,
        sweat: 0.8,
        relief: 0.003 * s,
      }),
      size: t.pick([
        [112, 11],
        [60, 6],
        [28, 3],
      ]),
    };
    const tunic: ClothSpec = {
      top: tunicTop,
      bottom: () => 1,
      lift: 0.0085 * s,
      thick: 0.004 * s,
      relief: folded(t, tunicFolds(s)),
      color: marked(
        t,
        [
          { at: [deg(-74), 0.33], r: 0.035, color: mul(WOOL_C, 1.9), by: 0.5 },
          { at: [deg(-30), 0.44], r: 0.02, color: mul(WOOL_C, 1.8), by: 0.4 },
        ],
        dyed(t, 'tunic', {
          color: WOOL_C,
          dust: 0.3,
          soil: 0.45,
          mud: 1,
          sun: 0.4,
          relief: 0.005 * s,
        }),
      ),
      size: t.pick([
        [132, 30],
        [72, 15],
        [28, 8],
      ]),
    };
    const on = faceOf(form, tunic);
    const pieces: Piece[] = [
      { mesh: clothPatch(form, shirt), strip: LINEN },
      { mesh: clothPatch(form, tunic), strip: WOOL },
      ...mended(
        t,
        form,
        tunic,
        {
          path: [
            [deg(-74), 0.52],
            [deg(-64), 0.6],
            [deg(-58), 0.71],
          ],
          slit: mul(WOOL_C, 0.12),
          thread: THREAD,
        },
        LINEN,
      ),
    ];
    // The leather binding on the tunic's neckline, whipped down both edges.
    const round =
      (d: number) =>
      (u: number): Chart => {
        const a = (u - 0.5) * 2 * Math.PI;
        return [a, tunicTop(a) + d];
      };
    pieces.push({
      mesh: band({
        on,
        path: round(0.022),
        closed: true,
        n: t.pick([168, 80, 28]),
        width: 0.0085 * s,
        thick: 0.0022 * s,
        color: handled(LEATHER),
      }),
      strip: HIDE,
    });
    // The bag strap: up the back, over the right shoulder, down across the chest.
    const strap = through([
      [deg(-196), 0.99],
      [deg(-168), 0.6],
      [deg(-128), 0.3],
      [deg(-84), 0.24],
      [deg(-52), 0.4],
      [deg(-24), 0.62],
      [deg(4), 0.82],
      [deg(32), 0.99],
    ]);
    const overTunic = faceOf(form, tunic, 0.001 * s);
    pieces.push({
      mesh: band({
        on: overTunic,
        path: strap,
        n: t.pick([110, 48, 14]),
        width: 0.0145 * s,
        thick: 0.0036 * s,
        color: handled(mul(LEATHER, 1.5)),
      }),
      strip: HIDE,
    });
    if (near0) {
      const line = (d: number): Piece => ({
        mesh: stitches({
          on: faceOf(form, tunic, 0.0024 * s),
          path: round(d),
          closed: true,
          n: 240,
          long: 0.0046 * s,
          gap: 0.0034 * s,
          width: 0.0007 * s,
          color: THREAD,
        }),
        strip: LINEN,
      });
      if (t.lod === 0) pieces.push(line(0.0105), line(0.0335));
      // The lace: crossed through the slit's edges, its ends hanging.
      const face = faceOf(form, shirt);
      const eye = (k: number, side: number): V => {
        const at = 0.1 + k * 0.055;
        const half = deg(17) * (1 - (at - 0.03) / 0.3) + deg(2.4);
        const q = face(side * half, at);
        return add(q.p, mul(q.n, 0.0012 * s));
      };
      const lace: V[][] = [];
      for (let k = 0; k < 3; k++) {
        lace.push([eye(k, 1), eye(k + 1, -1)], [eye(k, -1), eye(k + 1, 1)]);
      }
      const mid = (a: V, b: V, k: number): V => {
        const n = form.normal(0, 0.2);
        return add(lerp(a, b, k), mul(n, 0.0035 * s * dmath.sin(Math.PI * k)));
      };
      for (const [a, b] of lace as [V, V][])
        pieces.push({
          mesh: cord(
            [0, 0.25, 0.5, 0.75, 1].map((k) => mid(a, b, k)),
            0.0014 * s,
            t.pick([6, 4, 3]),
            () => mul(LEATHER, 1.8),
          ),
          strip: HIDE,
        });
      // The buckle on the strap.
      const c = strap(0.7);
      pieces.push({
        mesh: tarnished(
          t,
          'brass',
          'brass',
          boss(
            faceOf(form, tunic, 0.004 * s),
            c,
            [
              [0.0125 * s, 0],
              [0.0125 * s, 0.0022 * s],
              [0.0112 * s, 0.0034 * s],
              [0.0085 * s, 0.0022 * s],
              [0.0075 * s, 0.0018 * s],
              [0.004 * s, 0.0034 * s],
              [0, 0.0042 * s],
            ],
            t.pick([24, 12, 8]),
            () => [0.75, 0.6, 0.32],
          ),
        ),
        strip: OLD_METAL,
      });
    }
    return pieces;
  },
};
