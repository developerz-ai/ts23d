// The elf's clothes, cut on the bust's form (../_lib/bust/drape): a moss-green silk tunic with a
// gold-worked neckline, and over it a capelet of slate-blue wool, corded in gold along
// its pointed hem, closed at the throat by a silver leaf, on a darker cloak that falls to the socle.

import { dmath } from '@developerz.ai/ts23d';
import { SILK, WOOL } from '../_lib/bust/cloth-strips.ts';
import { type ClothSpec, clothPatch, faceOf, type OnCloth } from '../_lib/bust/drape/cloth.ts';
import { leaf } from '../_lib/bust/drape/fittings.ts';
import { marked } from '../_lib/bust/drape/mend.ts';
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
  ramp,
  type Tailor,
} from '../_lib/bust/drape/tailor.ts';
import { OLD_METAL, tarnished } from '../_lib/bust/drape/tarnish.ts';
import { band, boss, cord, stitches } from '../_lib/bust/drape/trim.ts';
import { add, mul, type V } from '../_lib/bust/kit.ts';
import { C } from './spec.ts';

const GOLD: V = [0.62, 0.42, 0.14];

const tunicTop = (a: number): number => 0.03 + 0.2 * near(a, 0, deg(52));
/** The capelet's front edges: they meet at the clasp and part below it. */
const parting = (t: number): number => deg(3 + 46 * ramp(t, 0.28, 0.95));
const capeTop = (a: number): number => 0.08 + 0.2 * near(a, 0, deg(68));

/** Dried mud on the points that drag through wet grass. */
const CLAY: V = [0.27, 0.21, 0.14];

/** The capelet's hem: nine shallow points, longest at the back. */
const POINTS = 9;
const hem = (a: number): number =>
  0.6 + 0.06 * dmath.cos(a * POINTS + Math.PI) + 0.06 * (1 - near(a, 0, deg(150)));

export const ELF_OUTFIT: Outfit = {
  shows: (a) => tunicTop(a) + 0.012,
  pieces: (t: Tailor): Piece[] => {
    const { form, s } = t;
    const tunic: ClothSpec = {
      top: tunicTop,
      bottom: () => 1,
      lift: 0.005 * s,
      thick: 0.0026 * s,
      relief: folded(
        t,
        mirrored([
          fold(s, [20, 0.44, 17, 0.62, 15, 0.98], 10, 3.4, [0.3, 0.1]),
          fold(s, [36, 0.4, 34, 0.62, 31, 0.98], 11, 3.6, [0.3, 0.1]),
          fold(s, [28, 0.44, 25, 0.62, 23, 0.98], 7, -3, [0.3, 0.1]),
          fold(s, [8, 0.5, 6, 0.7, 6, 0.98], 7, -3, [0.3, 0.1]),
        ]),
      ),
      color: dyed(t, 'tunic', {
        color: C.tunic,
        dust: 0.03,
        edge: 0.05,
        soil: 0.25,
        relief: 0.0035 * s,
      }),
      size: t.pick([
        [96, 16],
        [60, 12],
        [22, 4],
      ]),
    };
    const pieces: Piece[] = [{ mesh: clothPatch(form, tunic), strip: SILK }];
    // The gold work at the neckline: a band between two cords.
    const ring =
      (d: number) =>
      (u: number): Chart => {
        const a = (u - 0.5) * 2 * Math.PI;
        return [a, tunicTop(a) + d];
      };
    const onTunic = faceOf(form, tunic);
    pieces.push({
      mesh: band({
        on: onTunic,
        path: ring(0.042),
        closed: true,
        n: t.pick([128, 60, 24]),
        width: 0.0066 * s,
        thick: 0.0014 * s,
        color: (_u, x) => (Math.abs(x) > 0.7 ? mul(GOLD, 0.6) : mul(GOLD, 1.15)),
      }),
      strip: SILK,
    });
    const line = (
      on: OnCloth,
      path: (u: number) => Chart,
      n: number,
      r: number,
      twist = 0,
    ): void => {
      const pts = Array.from({ length: n }, (_, i): V => {
        const q = on(...path(i / (n - 1)));
        return add(q.p, mul(q.n, r * 0.55 * s));
      });
      pieces.push({
        mesh: cord(pts, r * s, t.pick([6, 4, 3]), handled(GOLD, 0.1), { twist: twist * s }),
        strip: SILK,
      });
    };
    const drop = [
      fold(s, [52, 0.22, 60, 0.4, 62, 0.62, 60, 0.98], 14, 4.6, [0.25, 0.1]),
      fold(s, [68, 0.2, 78, 0.4, 80, 0.62, 80, 0.98], 14, 5, [0.25, 0.1]),
      fold(s, [60, 0.24, 69, 0.42, 71, 0.62, 70, 0.98], 9, -4, [0.25, 0.1]),
      fold(s, [92, 0.2, 98, 0.4, 100, 0.62, 100, 0.98], 15, 5, [0.25, 0.1]),
      fold(s, [80, 0.24, 88, 0.42, 90, 0.62, 90, 0.98], 9, -4, [0.25, 0.1]),
      fold(s, [116, 0.18, 119, 0.4, 120, 0.98], 15, 4.6, [0.25, 0.1]),
      fold(s, [104, 0.22, 109, 0.42, 110, 0.98], 9, -4, [0.25, 0.1]),
      fold(s, [138, 0.16, 140, 0.4, 140, 0.98], 15, 4.4, [0.25, 0.1]),
      fold(s, [127, 0.2, 129, 0.42, 130, 0.98], 9, -3.6, [0.25, 0.1]),
      fold(s, [160, 0.16, 160, 0.4, 160, 0.98], 14, 4.2, [0.25, 0.1]),
      fold(s, [149, 0.2, 150, 0.42, 150, 0.98], 9, -3.6, [0.25, 0.1]),
    ];
    const hung = calm(folded(t, mirrored(drop)), (a) => capeTop(a) + 0.04, 0.16);
    const cloak: ClothSpec = {
      // (Lower far off: over the turn of the shoulder the cape's few flat panels sag through it.)
      top: (a) => Math.max(capeTop(a) + 0.14, t.pick([0, 0, 0.35])),
      bottom: () => 1,
      from: (k) => parting(0.42 + 0.58 * k) + deg(5),
      to: (k) => 2 * Math.PI - parting(0.42 + 0.58 * k) - deg(5),
      lift: 0.0095 * s,
      thick: 0.0036 * s,
      tuck: 0.007 * s,
      relief: hung,
      color: dyed(t, 'cloak', {
        color: mul(C.cloak, 0.6),
        edge: 0.2,
        soil: 0.4,
        mud: 0.6,
        relief: 0.004 * s,
      }),
      size: t.pick([
        [100, 20],
        [60, 12],
        [20, 5],
      ]),
    };
    // (A front edge is given by its share of the cape's drop: here, how far down the form that is.)
    const open = (k: number): number => 0.28 + (hem(deg(26)) - 0.28) * k;
    const cape: ClothSpec = {
      ...cloak,
      top: capeTop,
      bottom: hem,
      from: (k) => parting(open(k)),
      to: (k) => 2 * Math.PI - parting(open(k)),
      lift: (_a, k) => (0.0155 + 0.003 * ramp(k, 0.3, 0.6)) * s,
      color: marked(
        t,
        [1, 3, 5, 7].flatMap((k) =>
          [-1, 1].map((side) => {
            const a = (side * k * Math.PI) / POINTS;
            return {
              at: [a, hem(a) - 0.03] as const,
              r: 0.024 + 0.004 * (k % 4),
              color: CLAY,
              by: side < 0 ? 0.85 : 0.65,
            };
          }),
        ),
        dyed(t, 'cape', {
          color: C.cloak,
          dust: 0.2,
          edge: 0.2,
          soil: 0,
          mud: 0.5,
          sun: 0.35,
          relief: 0.004 * s,
        }),
      ),
      size: t.pick([
        [128, 20],
        [78, 12],
        [28, 5],
      ]),
    };
    for (const c of [cloak, cape]) pieces.push({ mesh: clothPatch(form, c), strip: WOOL });
    if (t.lod === 2) return pieces;
    const onCape = faceOf(form, cape);
    // Gold along the neck, down both fronts and round the points of the hem.
    const wide = deg(3);
    line(
      onCape,
      (u) => {
        const a = wide + deg(6) + (2 * Math.PI - 2 * wide - deg(12)) * u;
        return [a, capeTop(a) + 0.022];
      },
      t.pick([130, 56, 16]),
      0.0019,
      t.lod === 0 ? 0.01 : 0,
    );
    const inset = (k: number): number => parting(k) + deg(3);
    const first = inset(0.6);
    const cordage = 0.0016;
    line(
      onCape,
      (u) => {
        const a = first + (2 * Math.PI - 2 * first) * u;
        return [a, hem(a) - 0.024];
      },
      t.pick([200, 84, 20]),
      cordage,
    );
    for (const k of [1, -1])
      line(
        onCape,
        (u) => {
          const v = 0.31 + (hem(first) - 0.024 - 0.31) * u;
          return [k * inset(v), v];
        },
        t.pick([40, 16, 6]),
        cordage,
      );
    // The hem's turning, sewn down a finger above the cord.
    if (t.lod === 0)
      pieces.push({
        mesh: stitches({
          on: onCape,
          path: (u) => {
            const a = first + deg(5) + (2 * Math.PI - 2 * first - deg(10)) * u;
            return [a, hem(a) - 0.06];
          },
          n: 200,
          long: 0.0052 * s,
          gap: 0.0042 * s,
          width: 0.0007 * s,
          color: mul(GOLD, 0.7),
        }),
        strip: SILK,
      });
    // The clasp: a silver leaf with two smaller ones behind it and a green stone.
    const seat = faceOf(form, { lift: 0.0215 * s });
    const c: Chart = [0, 0.33];
    for (const [turn, long, wide] of [
      [-90, 0.027, 0.014],
      [28, 0.026, 0.011],
      [152, 0.026, 0.011],
    ] as const)
      pieces.push({
        mesh: tarnished(
          t,
          'leaf',
          'silver',
          leaf(seat, c, {
            turn: deg(turn),
            long: long * s,
            wide: wide * s,
            high: 0.0036 * s,
            steps: t.pick([9, 5, 3]),
            color: C.silver,
          }),
        ),
        strip: OLD_METAL,
      });
    pieces.push({
      mesh: boss(
        seat,
        c,
        [
          [0.0062, -0.012],
          [0.0062, 0.0042],
          [0.0048, 0.0054],
          [0.004, 0.0054],
          [0.0022, 0.0076],
          [0, 0.0082],
        ].map(([x = 0, y = 0]) => [x * s, y * s] as const),
        t.pick([18, 10, 6]),
        (i) => (i < 3 ? C.silver : [0.02, 0.18, 0.09]),
      ),
      strip: 'chrome',
    });
    return pieces;
  },
};
