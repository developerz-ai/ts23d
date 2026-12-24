// The orc's gear: a hide jerkin left open on the chest and laced with a chain, a fur-less hide
// mantle with a cut fringe over the shoulders, three iron-studded leather lames on the sword arm
// and a harness strap that carries the weight.

import { dmath } from '@developerz.ai/ts23d';
import { HIDE } from '../../_lib/bust/cloth-strips.ts';
import { type ClothSpec, clothPatch, faceOf } from '../../_lib/bust/drape/cloth.ts';
import { buckle, chain, tooth } from '../../_lib/bust/drape/fittings.ts';
import { marked, mended } from '../../_lib/bust/drape/mend.ts';
import {
  beneath,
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
import { band, boss, studs } from '../../_lib/bust/drape/trim.ts';
import { mul, type V } from '../../_lib/bust/kit.ts';

const RUST_HIDE: V = [0.17, 0.066, 0.034];
const DARK: V = [0.05, 0.03, 0.021];
/** Run out of the chain's rings into the hide under them. */
const RUST: V = [0.2, 0.062, 0.018];
const IRON: V = [0.12, 0.115, 0.11];
const BONE: V = [0.72, 0.62, 0.42];

/** Bare down to here: the neck, the traps and a deep opening on the chest. */
const open = (a: number): number => 0.2 + 0.36 * near(a, 0, deg(46));
/** The mantle's fringe: cut in tongues, no two alike. */
const fringe = (a: number): number => {
  const k = (a / (2 * Math.PI)) * 34;
  const i = Math.floor(k);
  const f = k - i;
  const deep = 0.045 + 0.03 * Math.abs(dmath.sin(i * 12.9898) % 1);
  return 0.5 - 0.05 * near(a, 0, deg(80)) + deep * (1 - dmath.pow(Math.abs(2 * f - 1), 3));
};

/** Where the mantle lies over the jerkin: 1 well inside its edges. */
const mantled = (a: number, v: number): number =>
  Math.min(ramp(v, 0.15, 0.2), ramp(-v, -0.49, -0.44), ramp(Math.abs(a), deg(64), deg(74)));

export const RAIDER: Outfit = {
  inset: 0.018,
  shows: (a) => open(a) + 0.02,
  pieces: (t: Tailor): Piece[] => {
    const { form, s } = t;
    const jerkin: ClothSpec = {
      top: open,
      bottom: () => 1,
      lift: beneath(t, 0.007 * s, mantled),
      thick: 0.0045 * s,
      relief: folded(
        t,
        mirrored([
          fold(s, [60, 0.5, 40, 0.66, 22, 0.86], 14, 4.5, [0.2, 0.3]),
          fold(s, [72, 0.56, 56, 0.74, 40, 0.97], 15, 5, [0.2, 0.1]),
          fold(s, [66, 0.53, 48, 0.7, 31, 0.92], 9, -4.5, [0.2, 0.2]),
          fold(s, [96, 0.55, 92, 0.75, 82, 0.98], 16, 5, [0.2, 0.1]),
          fold(s, [84, 0.55, 74, 0.75, 61, 0.98], 10, -4.5, [0.2, 0.1]),
          fold(s, [150, 0.5, 156, 0.75, 152, 0.98], 18, 5, [0.3, 0.1]),
        ]),
      ),
      color: marked(
        t,
        [
          { at: [deg(-30), 0.36], r: 0.016, color: RUST, by: 0.7 },
          { at: [deg(30), 0.36], r: 0.016, color: RUST, by: 0.7 },
        ],
        dyed(t, 'jerkin', {
          color: RUST_HIDE,
          dust: 0.12,
          edge: 0.45,
          soil: 0.55,
          mud: 0.9,
          relief: 0.005 * s,
        }),
      ),
      size: t.pick([
        [120, 22],
        [64, 12],
        [26, 6],
      ]),
    };
    // Behind and over the shoulders only: the chest stays open.
    const mantle: ClothSpec = {
      top: (a) => 0.13 + 0.06 * near(a, 0, deg(120)),
      bottom: t.lod === 2 ? () => 0.53 : fringe,
      from: (k) => deg(52 + 10 * k),
      to: (k) => 2 * Math.PI - deg(52 + 10 * k),
      lift: (_a, k) => (0.012 + 0.012 * k) * s,
      thick: 0.005 * s,
      tuck: 0.012 * s,
      relief: folded(
        t,
        mirrored([
          fold(s, [75, 0.18, 80, 0.36, 82, 0.56], 11, 3.4),
          fold(s, [104, 0.18, 104, 0.36, 102, 0.56], 16, 4.5),
          fold(s, [90, 0.18, 92, 0.36, 92, 0.56], 9, -3),
          fold(s, [140, 0.16, 146, 0.36, 148, 0.56], 16, 4.5),
          fold(s, [122, 0.16, 126, 0.36, 126, 0.56], 10, -3.5),
        ]),
      ),
      color: dyed(t, 'mantle', { color: DARK, dust: 0.22, edge: 0.6, soil: 0, sun: 0.35 }),
      size: t.pick([
        [170, 20],
        [102, 6],
        [22, 3],
      ]),
    };
    const pieces: Piece[] = [
      { mesh: clothPatch(form, jerkin), strip: HIDE },
      { mesh: clothPatch(form, mantle), strip: HIDE },
      ...mended(
        t,
        form,
        jerkin,
        {
          path: [
            [deg(-47), 0.44],
            [deg(-37), 0.5],
            [deg(-30), 0.6],
          ],
          slit: mul(RUST_HIDE, 0.1),
          thread: mul(RUST_HIDE, 3),
          // Rawhide thong, through punched holes.
          long: 0.014,
          every: 0.0095,
        },
        HIDE,
      ),
    ];
    // The lames on the left shoulder, each lapped over the one below.
    const lames = t.lod === 2 ? 1 : 3;
    for (let i = lames - 1; i >= 0; i--) {
      const [v0, v1] = [0.29 + 0.115 * i, 0.29 + 0.115 * i + (lames === 1 ? 0.36 : 0.155)];
      const half = deg(37 - 4 * i);
      const lame: ClothSpec = {
        top: (a) => v0 + 0.05 * (1 - dmath.pow((a - deg(88)) / half, 2)) - 0.05,
        bottom: (a) => v1 + 0.05 * (1 - dmath.pow((a - deg(88)) / half, 2)) - 0.02,
        from: () => deg(88) - half,
        to: () => deg(88) + half,
        // (The far one stands on the mantle itself: the lames that carried it are gone.)
        lift: (_a, k) =>
          ((t.lod === 2 ? 0.0205 : 0.031) - 0.0035 * i + 0.022 * Math.max(0, k - v0)) * s,
        thick: 0.0042 * s,
        tuck: 0.009 * s,
        color: dyed(t, `lame${i}`, { color: mul(DARK, 1.5), dust: 0.1, edge: 0.8, soil: 0 }),
        size: t.pick([
          [34, 8],
          [16, 4],
          [8, 3],
        ]),
      };
      pieces.push({ mesh: clothPatch(form, lame), strip: HIDE });
      if (t.lod < 2)
        pieces.push({
          mesh: tarnished(
            t,
            'stud',
            'iron',
            studs({
              on: faceOf(form, lame),
              path: (u) => {
                const a = deg(88) + half * (1.78 * u - 0.89);
                return [a, lame.bottom(a) - 0.026];
              },
              n: 40,
              r: 0.0036 * s,
              step: 0.0165 * s,
              sides: t.pick([10, 6, 5]),
              color: mul(IRON, 2.6),
            }),
            0.55,
          ),
          strip: OLD_METAL,
        });
    }
    if (t.lod === 2) return pieces;
    // The chain across the opening, from ring to ring.
    const seat = (u: number): Chart => {
      const k = 2 * u - 1;
      return [deg(38 * k), 0.36 + 0.13 * (1 - k * k)];
    };
    const bare = faceOf(form, { lift: 0.004 * s });
    pieces.push({
      mesh: tarnished(
        t,
        'chain',
        'iron',
        chain({
          on: (a, v) => {
            const lift = v > open(a) ? 0.0125 * s : 0.003 * s;
            const q = bare(a, v);
            return {
              p: [q.p[0] + q.n[0] * lift, q.p[1] + q.n[1] * lift, q.p[2] + q.n[2] * lift],
              n: q.n,
            };
          },
          path: seat,
          n: 60,
          long: 0.0155 * s,
          wire: 0.0017 * s,
          around: t.pick([10, 7, 6]),
          sides: t.pick([5, 3, 3]),
          color: (i) => mul(IRON, 1.9 + 0.5 * ((i * 7) % 3)),
        }),
        0.55,
      ),
      strip: OLD_METAL,
    });
    for (const k of [1, -1])
      pieces.push({
        mesh: tarnished(
          t,
          'boss',
          'iron',
          boss(
            faceOf(form, jerkin),
            [deg(40 * k), 0.36],
            [
              [0.0125, 0],
              [0.012, 0.003],
              [0.0082, 0.0045],
              [0.006, 0.0088],
              [0, 0.0105],
            ].map(([x = 0, y = 0]) => [x * s, y * s] as const),
            t.pick([18, 10, 6]),
            (i) => mul(IRON, i < 2 ? 1.5 : 2.8),
          ),
          0.55,
        ),
        strip: OLD_METAL,
      });
    // Teeth taken from something large, on the chain.
    for (const [u, long] of [
      [0.36, 0.021],
      [0.5, 0.03],
      [0.65, 0.023],
    ] as const) {
      const [a, v] = seat(u);
      pieces.push({
        mesh: tooth(faceOf(form, { lift: 0.0075 * s }), [a, v + 0.012], {
          long: long * s,
          r: 0.0043 * s,
          lean: 0.14 * (u - 0.5) * 6,
          sides: t.pick([8, 5, 4]),
          color: BONE,
        }),
        strip: 'plain',
      });
    }
    // The harness strap, right shoulder to left hip.
    const strap = through([
      [deg(-158), 0.98],
      [deg(-128), 0.62],
      [deg(-94), 0.5],
      [deg(-62), 0.56],
      [deg(-34), 0.72],
      [deg(-8), 0.88],
      [deg(14), 0.99],
    ]);
    const onStrap = faceOf(form, {
      lift: (a, v) => (v > 0.52 || Math.abs(a) < deg(56) ? 0.0125 : 0.0245) * s,
    });
    pieces.push({
      mesh: band({
        on: faceOf(form, { lift: (a) => (0.0125 + 0.013 * near(a, deg(-104), deg(46))) * s }),
        path: strap,
        n: t.pick([90, 40, 12]),
        width: 0.0165 * s,
        thick: 0.0042 * s,
        color: handled(mul(DARK, 1.7)),
      }),
      strip: HIDE,
    });
    pieces.push({
      mesh: tarnished(
        t,
        'buckle',
        'iron',
        buckle(onStrap, strap(0.66), {
          turn: deg(-38),
          long: 0.03 * s,
          wide: 0.044 * s,
          bar: 0.0026 * s,
          sides: t.pick([6, 4, 3]),
          color: mul(IRON, 2.4),
        }),
        0.55,
      ),
      strip: OLD_METAL,
    });
    return pieces;
  },
};
