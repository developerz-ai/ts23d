// The hero's clothes, cut on the bust's form (../_lib/bust/drape): a linen shirt with a stand
// collar, a blue wool tunic with a deep neckline and a placket, both edged in gold braid between
// two cords, and a red travelling mantle over the shoulders held by a twisted cord between two
// brass brooches.

import { LINEN, WOOL } from '../_lib/bust/cloth-strips.ts';
import { type ClothSpec, clothPatch, faceOf, type OnCloth } from '../_lib/bust/drape/cloth.ts';
import { mended } from '../_lib/bust/drape/mend.ts';
import {
  type Chart,
  calm,
  deg,
  dyed,
  fold,
  folded,
  handled,
  mirrored,
  near,
  type Outfit,
  type Piece,
  type Tailor,
} from '../_lib/bust/drape/tailor.ts';
import { OLD_METAL, tarnished } from '../_lib/bust/drape/tarnish.ts';
import { band, boss, cord, stitches } from '../_lib/bust/drape/trim.ts';
import { C } from '../_lib/bust/human/spec.ts';
import { add, lerp, mul, type V } from '../_lib/bust/kit.ts';

const LINEN_C: V = [0.66, 0.61, 0.51];
const BRAID: V = [0.5, 0.31, 0.075];
const CORD: V = [0.62, 0.42, 0.14];
const THREAD: V = [0.62, 0.5, 0.3];

const slit = (a: number): number => Math.max(0, 1 - Math.abs(a) / deg(15));
const shirtTop = (a: number): number => -0.045 + 0.3 * slit(a);
const tunicTop = (a: number): number => 0.09 + 0.3 * near(a, 0, deg(54));
/** The mantle's front edges, falling away from the brooches. */
const parting = (s: number): number => deg(44 + 20 * s * s);
const mantleTop = (a: number): number => 0.1 + 0.1 * near(a, 0, deg(95));

export const HERO_OUTFIT: Outfit = {
  // (Deep: past a stand collar one looks down into the shirt, and there was no neck in it.)
  shows: (a) => shirtTop(a) + 0.1,
  pieces: (t: Tailor): Piece[] => {
    const { form, s } = t;
    const shirt: ClothSpec = {
      top: shirtTop,
      bottom: (a) => tunicTop(a) + 0.05,
      lift: (_a, k) => (0.0045 + 0.02 * Math.max(0, 0.05 - k)) * s,
      thick: 0.0024 * s,
      relief: folded(
        t,
        mirrored([
          fold(s, [17, 0.12, 13, 0.24, 8, 0.36], 8, 2.8),
          fold(s, [34, 0.04, 28, 0.16, 19, 0.3], 9, 2.6),
          fold(s, [26, 0.05, 21, 0.18, 13, 0.31], 6, -2.2),
          fold(s, [64, 0.02, 56, 0.1, 44, 0.2], 10, 2.4),
        ]),
      ),
      color: dyed(t, 'shirt', {
        color: LINEN_C,
        dust: 0.06,
        edge: 0.1,
        soil: 0,
        sweat: 0.6,
        relief: 0.003 * s,
      }),
      size: t.pick([
        [104, 15],
        [56, 8],
        [28, 3],
      ]),
    };
    const tunic: ClothSpec = {
      top: tunicTop,
      bottom: () => 1,
      // (Its front: the mantle covers the rest.)
      from: () => deg(-100),
      to: () => deg(100),
      lift: 0.0085 * s,
      thick: 0.0038 * s,
      relief: calm(
        folded(
          t,
          mirrored([
            fold(s, [52, 0.24, 38, 0.42, 22, 0.58, 8, 0.68], 13, 4.2, [0.2, 0.5]),
            fold(s, [58, 0.32, 44, 0.52, 28, 0.7, 14, 0.84], 13, 4.6, [0.2, 0.4]),
            fold(s, [55, 0.28, 41, 0.47, 25, 0.64, 11, 0.77], 9, -4, [0.2, 0.45]),
            fold(s, [62, 0.44, 50, 0.64, 36, 0.82, 24, 0.98], 13, 4.6, [0.2, 0.15]),
            fold(s, [60, 0.38, 47, 0.58, 32, 0.76, 19, 0.92], 9, -4, [0.2, 0.3]),
          ]),
        ),
        (a) => tunicTop(a) + 0.1,
      ),
      color: dyed(t, 'tunic', {
        color: C.tunic,
        dust: 0.12,
        soil: 0.4,
        mud: 0.5,
        relief: 0.0045 * s,
      }),
      size: t.pick([
        [84, 32],
        [36, 11],
        [16, 8],
      ]),
    };
    const mantle: ClothSpec = {
      top: mantleTop,
      bottom: () => 1,
      from: parting,
      to: (k) => 2 * Math.PI - parting(k),
      lift: (_a, k) => (0.015 + 0.004 * k) * s,
      thick: 0.0052 * s,
      tuck: 0.015 * s,
      relief: folded(
        t,
        mirrored([
          fold(s, [54, 0.24, 64, 0.42, 70, 0.7, 70, 0.98], 13, 6.5, [0.1, 0.1]),
          fold(s, [62, 0.2, 78, 0.4, 87, 0.7, 87, 0.98], 15, 7, [0.15, 0.1]),
          fold(s, [58, 0.22, 71, 0.41, 78, 0.7, 79, 0.98], 9, -5.5, [0.15, 0.1]),
          fold(s, [78, 0.2, 96, 0.4, 105, 0.7, 104, 0.98], 16, 6.5, [0.2, 0.1]),
          fold(s, [70, 0.2, 87, 0.4, 96, 0.7, 95, 0.98], 9, -5.5, [0.2, 0.1]),
          fold(s, [104, 0.2, 118, 0.42, 124, 0.7, 122, 0.98], 16, 6, [0.25, 0.1]),
          fold(s, [92, 0.22, 107, 0.42, 115, 0.7, 113, 0.98], 9, -5, [0.25, 0.1]),
          fold(s, [134, 0.16, 142, 0.42, 144, 0.98], 16, 6, [0.25, 0.1]),
          fold(s, [120, 0.18, 131, 0.42, 134, 0.98], 9, -5, [0.25, 0.1]),
          fold(s, [158, 0.14, 163, 0.42, 164, 0.98], 14, 5.5, [0.25, 0.1]),
          fold(s, [147, 0.16, 153, 0.42, 154, 0.98], 9, -4.5, [0.25, 0.1]),
        ]),
      ),
      color: dyed(t, 'mantle', {
        color: C.mantle,
        dust: 0.3,
        edge: 0.3,
        soil: 0.4,
        mud: 0.8,
        sun: 0.45,
        relief: 0.006 * s,
      }),
      size: t.pick([
        [112, 34],
        [48, 12],
        [24, 8],
      ]),
    };
    const onTunic = faceOf(form, tunic);
    const pieces: Piece[] = [
      { mesh: clothPatch(form, shirt), strip: LINEN },
      { mesh: clothPatch(form, tunic), strip: WOOL },
      { mesh: clothPatch(form, mantle), strip: WOOL },
      ...mended(
        t,
        form,
        mantle,
        {
          path: [
            [deg(-58), 0.55],
            [deg(-66), 0.64],
            [deg(-70), 0.75],
          ],
          slit: mul(C.mantle, 0.12),
          thread: THREAD,
        },
        WOOL,
      ),
    ];
    // Woven braid: a lozenge every 7 mm, gold on brown.
    const braid = (
      on: OnCloth,
      path: (u: number) => Chart,
      metres: number,
      n: number,
      width: number,
    ): void => {
      pieces.push({
        mesh: band({
          on,
          path,
          n,
          width: width * s,
          thick: 0.0019 * s,
          color: (u, x) => {
            const k = Math.abs((((u * metres) / 0.0075) % 1) - 0.5) * 2;
            const lozenge = Math.abs(x) < 0.9 && k + Math.abs(x) < 0.95;
            return mul(BRAID, t.lod === 0 ? (lozenge ? 1.35 : 0.62) : 1);
          },
        }),
        strip: WOOL,
      });
    };
    const piping = (on: OnCloth, path: (u: number) => Chart, n: number, r: number): void => {
      const pts = Array.from({ length: n }, (_, i): V => {
        const q = on(...path(i / (n - 1)));
        return add(q.p, mul(q.n, r * 0.55 * s));
      });
      pieces.push({
        mesh: cord(pts, r * s, t.pick([6, 4, 3]), handled(CORD, 0.1), {
          twist: t.lod === 0 ? 0.008 * s : 0,
        }),
        strip: WOOL,
      });
    };
    const neckline =
      (d: number) =>
      (u: number): Chart => {
        const a = deg(-64 + 128 * u);
        return [a, tunicTop(a) + d];
      };
    braid(onTunic, neckline(0.052), 0.3, t.pick([150, 60, 16]), 0.0095);
    if (t.lod === 2) return pieces;
    piping(onTunic, neckline(0.026), t.pick([110, 48, 12]), 0.0017);
    piping(onTunic, neckline(0.079), t.pick([110, 48, 12]), 0.0014);
    // The placket down the breast, with three covered buttons.
    braid(onTunic, (u) => [0, 0.485 + 0.3 * u], 0.085, t.pick([44, 14, 4]), 0.0085);
    for (const v of [0.55, 0.65, 0.75])
      pieces.push({
        mesh: tarnished(
          t,
          'button',
          'brass',
          boss(
            faceOf(form, tunic, 0.0018 * s),
            [0, v],
            [
              [0.0052, 0],
              [0.005, 0.002],
              [0.0034, 0.0036],
              [0, 0.0043],
            ].map(([r = 0, h = 0]) => [r * s, h * s] as const),
            t.pick([12, 8, 5]),
            () => C.brass,
          ),
        ),
        strip: OLD_METAL,
      });
    // The mantle's hem, whipped in ochre a finger inside its front edges.
    const onMantle = faceOf(form, mantle);
    const front =
      (k: 1 | -1, d: number) =>
      (u: number): Chart => {
        const v = 0.03 + 0.95 * u;
        const a = parting(v) + deg(d);
        const top = mantleTop(a);
        return [k * a, top + (1 - top) * v];
      };
    for (const k of [1, -1] as const) {
      pieces.push({
        mesh: band({
          on: onMantle,
          path: front(k, 4.4),
          n: t.pick([64, 28, 8]),
          width: 0.0062 * s,
          thick: 0.0013 * s,
          color: handled(mul(C.mantle, 0.42)),
        }),
        strip: WOOL,
      });
      if (t.lod === 0)
        for (const d of [2.3, 6.5])
          pieces.push({
            mesh: stitches({
              on: onMantle,
              path: front(k, d),
              n: 90,
              long: 0.0048 * s,
              gap: 0.0034 * s,
              width: 0.0008 * s,
              color: THREAD,
            }),
            strip: LINEN,
          });
      // A brass brooch on each edge: a domed disc with a beaded rim.
      const seat: Chart = [k * deg(51), 0.255];
      const on = faceOf(form, mantle, 0.0004 * s);
      pieces.push({
        mesh: tarnished(
          t,
          'brooch',
          'brass',
          boss(
            on,
            seat,
            [
              [0.0165, -0.002],
              [0.0165, 0.0022],
              [0.0152, 0.0036],
              [0.0134, 0.0036],
              [0.0124, 0.0021],
              [0.0104, 0.0021],
              [0.0084, 0.0044],
              [0.0046, 0.0064],
              [0, 0.007],
            ].map(([r = 0, h = 0]) => [r * s, h * s] as const),
            t.pick([30, 14, 8]),
            (i) => mul(C.brass, i === 4 || i === 5 ? 0.5 : 1.15),
          ),
        ),
        strip: OLD_METAL,
      });
    }
    // The cord between them, in two swags.
    for (const [sag, r] of [
      [0.022, 0.0024],
      [0.038, 0.002],
    ] as const) {
      const n = t.pick([64, 26, 8]);
      const a = faceOf(form, mantle, 0.003 * s)(deg(48), 0.262).p;
      const pts = Array.from({ length: n }, (_, i): V => {
        const u = i / (n - 1);
        const k = 4 * u * (1 - u);
        const q = lerp(a, [a[0], -a[1], a[2]], u);
        const face = form.locate([q[0], q[1], q[2] - sag * k * s]);
        const on = faceOf(form, tunic, (0.0045 + 0.002 * k) * s)(face.a, face.t);
        const w = Math.min(1, 6 * Math.min(u, 1 - u));
        return lerp([q[0], q[1], q[2] - sag * k * s], on.p, w);
      });
      pieces.push({
        mesh: cord(pts, r * s, t.pick([7, 5, 3]), handled(CORD, 0.1), {
          twist: t.lod === 0 ? 0.011 * s : 0,
        }),
        strip: WOOL,
      });
    }
    return pieces;
  },
};
