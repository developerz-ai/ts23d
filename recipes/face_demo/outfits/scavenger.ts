// The goblin's clothes: a sack with a neck hole torn in it, darned with whatever was at hand, a
// filthy hood pushed back in a roll round the neck, and a cord of teeth to show for himself.

import { dmath } from '@developerz.ai/ts23d';
import { HIDE, LINEN, WOOL } from '../../_lib/bust/cloth-strips.ts';
import { type ClothSpec, clothPatch, faceOf } from '../../_lib/bust/drape/cloth.ts';
import { tooth } from '../../_lib/bust/drape/fittings.ts';
import { marked } from '../../_lib/bust/drape/mend.ts';
import {
  both,
  type Chart,
  deg,
  dyed,
  fold,
  folded,
  mirrored,
  near,
  type Outfit,
  type Piece,
  swell,
  type Tailor,
} from '../../_lib/bust/drape/tailor.ts';
import { cord, stitches } from '../../_lib/bust/drape/trim.ts';
import { add, mul, type V } from '../../_lib/bust/kit.ts';

const SACK: V = [0.27, 0.205, 0.115];
const HOOD: V = [0.15, 0.055, 0.035];
const PATCH: V = [0.085, 0.09, 0.075];
const TWINE: V = [0.42, 0.33, 0.2];
const BONE: V = [0.66, 0.58, 0.4];

/** What it last ate. */
const GRAVY: V = [0.055, 0.028, 0.013];
const torn = (a: number): number =>
  0.12 + 0.12 * near(a, 0, deg(70)) + 0.014 * dmath.sin(a * 9 + 1) * dmath.sin(a * 23);

export const SCAVENGER: Outfit = {
  shows: (a) => torn(a) + 0.03,
  pieces: (t: Tailor): Piece[] => {
    const { form, s } = t;
    const sack: ClothSpec = {
      top: torn,
      bottom: () => 1,
      lift: 0.006 * s,
      thick: 0.0034 * s,
      relief: folded(
        t,
        mirrored([
          fold(s, [14, 0.36, 12, 0.6, 16, 0.98], 13, 5, [0.25, 0.1]),
          fold(s, [27, 0.36, 30, 0.6, 34, 0.98], 9, -5, [0.25, 0.1]),
          fold(s, [44, 0.34, 46, 0.6, 50, 0.98], 15, 6, [0.25, 0.1]),
          fold(s, [60, 0.4, 63, 0.62, 66, 0.98], 10, -5.5, [0.25, 0.1]),
          fold(s, [80, 0.42, 82, 0.65, 82, 0.98], 16, 6.5, [0.25, 0.1]),
          fold(s, [98, 0.42, 100, 0.65, 98, 0.98], 10, -5, [0.25, 0.1]),
          fold(s, [118, 0.4, 120, 0.65, 116, 0.98], 16, 6, [0.25, 0.1]),
          fold(s, [136, 0.36, 140, 0.62, 136, 0.98], 10, -5, [0.25, 0.1]),
          fold(s, [156, 0.32, 160, 0.6, 158, 0.98], 15, 5.5, [0.25, 0.1]),
        ]),
      ),
      color: marked(
        t,
        [
          { at: [deg(-3), 0.5], r: 0.028, color: GRAVY, by: 0.7, rim: mul(GRAVY, 0.5) },
          { at: [deg(9), 0.64], r: 0.014, color: GRAVY, by: 0.7 },
          { at: [deg(-14), 0.7], r: 0.011, color: GRAVY, by: 0.6 },
        ],
        dyed(t, 'sack', {
          color: SACK,
          dust: 0.1,
          edge: 0.4,
          soil: 0.7,
          mud: 1,
          relief: 0.005 * s,
        }),
      ),
      size: t.pick([
        [116, 24],
        [64, 12],
        [26, 6],
      ]),
    };
    // The hood: a thick roll of cloth lying round the neck, deepest at the nape.
    const rise = (a: number): number => 0.4 + 0.6 * (1 - near(a, 0, deg(150)));
    const hood: ClothSpec = {
      top: () => -0.035,
      bottom: (a) => 0.2 + 0.07 * rise(a) + 0.06 * near(a, 0, deg(50)),
      lift: (a, k) => {
        const x = Math.min(1, Math.max(0, (k + 0.035) / 0.27));
        return (0.006 + (0.008 + 0.014 * rise(a)) * swell(x * 1.02, 0.8)) * s;
      },
      thick: 0.0036 * s,
      tuck: 0.006 * s,
      relief: both(
        folded(
          t,
          mirrored([
            fold(s, [8, 0.12, 40, 0.06, 80, 0.05, 120, 0.06], 7, 4),
            fold(s, [20, 0.19, 60, 0.13, 110, 0.13, 160, 0.15, 184, 0.15], 9, 3.2, [0.25, 0]),
            fold(s, [30, 0.13, 70, 0.09, 120, 0.095, 158, 0.1], 6, -3),
            fold(s, [2, 0.2, 26, 0.25, 64, 0.2], 7, 3.5),
          ]),
        ),
        (a, k) => 0.0008 * s * dmath.sin(a * 17 + k * 30) * dmath.sin(a * 5 + 1),
      ),
      color: dyed(t, 'hood', {
        color: HOOD,
        dust: 0.25,
        edge: 0.45,
        soil: 0,
        sweat: 0.7,
        sun: 0.5,
        relief: 0.004 * s,
      }),
      size: t.pick([
        [108, 16],
        [56, 9],
        [24, 5],
      ]),
    };
    const pieces: Piece[] = [
      { mesh: clothPatch(form, sack), strip: LINEN },
      { mesh: clothPatch(form, hood), strip: WOOL },
    ];
    // Patches: another cloth, whipped on with twine.
    const patch = (a0: number, t0: number, w: number, h: number, skew: number, c: V): void => {
      const box = (u: number, v: number): Chart => [
        deg(a0 + w * (u - 0.5) + skew * (v - 0.5)),
        t0 + h * (v - 0.5),
      ];
      const spec: ClothSpec = {
        top: () => t0 - h / 2,
        bottom: () => t0 + h / 2,
        from: (v) => box(0, v)[0],
        to: (v) => box(1, v)[0],
        lift: 0.0094 * s,
        thick: 0.0018 * s,
        ...(sack.relief ? { relief: sack.relief } : {}),
        color: dyed(t, `patch${a0}`, { color: c, dust: 0.1, edge: 0.5, soil: 0.3 }),
        size: t.pick([
          [14, 14],
          [6, 6],
          [3, 3],
        ]),
      };
      pieces.push({ mesh: clothPatch(form, spec), strip: WOOL });
      if (t.lod > 0) return;
      const side = (p: (u: number) => Chart, lean: number): void => {
        pieces.push({
          mesh: stitches({
            on: faceOf(form, spec, 0.0003 * s),
            path: p,
            n: 24,
            long: 0.0085 * s,
            gap: 0.0015 * s,
            width: 0.0009 * s,
            color: TWINE,
            lean,
          }),
          strip: LINEN,
        });
      };
      side((u) => box(u, 0.02), 1.2);
      side((u) => box(u, 0.98), 1.2);
      side((u) => box(0.02, u), 1.2);
      side((u) => box(0.98, u), 1.2);
    };
    if (t.lod < 2) {
      patch(-34, 0.62, 26, 0.24, 5, PATCH);
      patch(62, 0.56, 24, 0.2, -6, HOOD);
      patch(158, 0.6, 26, 0.24, 6, PATCH);
      // The cord of teeth, over the hood's front.
      const neck = (u: number): Chart => {
        const k = 2 * u - 1;
        return [deg(64 * k), 0.24 + 0.19 * (1 - k * k)];
      };
      // (Closer at LOD1: its hood is flat between fewer rows, and the cord hung 2 mm clear of it.)
      const over = faceOf(form, { lift: t.pick([0.0105, 0.0075, 0.0075]) * s });
      const pts = Array.from(
        { length: t.pick([48, 22, 8]) },
        (_, i, all = t.pick([48, 22, 8])): V => {
          const q = over(...neck(i / (all - 1)));
          return add(q.p, mul(q.n, 0.001 * s));
        },
      );
      pieces.push({
        mesh: cord(pts, 0.0017 * s, t.pick([6, 4, 3]), () => mul(TWINE, 0.6), {
          twist: t.lod === 0 ? 0.01 * s : 0,
        }),
        strip: HIDE,
      });
      [0.22, 0.31, 0.4, 0.5, 0.59, 0.69, 0.78].forEach((u, i) => {
        const [a, v] = neck(u);
        pieces.push({
          mesh: tooth(over, [a, v + 0.006], {
            long: (0.014 + 0.006 * ((i * 5) % 3)) * s,
            r: (0.0027 + 0.0006 * (i % 2)) * s,
            lean: 0.5 * (u - 0.5) + (i % 2 ? 0.12 : -0.1),
            sides: t.pick([7, 5, 4]),
            color: BONE,
          }),
          strip: 'plain',
        });
      });
    }
    return pieces;
  },
};
