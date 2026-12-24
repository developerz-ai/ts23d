// The elf's clothes: a warden's long robe of forest-green wool that wraps left over right, its
// high collar standing open at the throat, under a darker mantle that lies on both shoulders and
// falls apart below a silver leaf. Gold cord runs every edge a hand would touch.

import { LINEN, SILK, WOOL } from '../../_lib/bust/cloth-strips.ts';
import { type ClothSpec, clothPatch, faceOf, type OnCloth } from '../../_lib/bust/drape/cloth.ts';
import { leaf } from '../../_lib/bust/drape/fittings.ts';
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
} from '../../_lib/bust/drape/tailor.ts';
import { OLD_METAL, tarnished } from '../../_lib/bust/drape/tarnish.ts';
import { band, boss, cord } from '../../_lib/bust/drape/trim.ts';
import { add, mul, type V } from '../../_lib/bust/kit.ts';

const ROBE: V = [0.05, 0.15, 0.085];
const MANTLE: V = [0.022, 0.06, 0.045];
/** The road's dust, dried on the hem. */
const ROAD: V = [0.27, 0.215, 0.15];
const LINING: V = [0.42, 0.4, 0.3];
const GOLD: V = [0.8, 0.6, 0.28];
const SILVER: V = [0.86, 0.88, 0.9];

const robeTop = (a: number): number => 0.05 + 0.34 * near(a, 0, deg(40));
/** The mantle's front edges: together at the leaf, falling away down to the shoulders' sides. */
const parting = (s: number): number => deg(15 + 42 * s * s);
const mantleTop = (a: number): number => 0.13 + 0.3 * near(a, 0, deg(62));
/** Where the mantle lies over the robe: 1 well inside its edges. */
const mantled = (a: number, v: number): number => {
  const [top, edge] = [mantleTop(a), parting((v - mantleTop(a)) / (1 - mantleTop(a)))];
  return Math.min(
    ramp(v, top + 0.01, top + 0.05),
    ramp(Math.abs(a), edge + deg(3), edge + deg(11)),
  );
};

export const WARDEN: Outfit = {
  shows: (a) => robeTop(a) + 0.01,
  pieces: (t: Tailor): Piece[] => {
    const { form, s } = t;
    const robe: ClothSpec = {
      top: robeTop,
      bottom: () => 1,
      // (Its front: the mantle and the collar hide the rest.)
      from: () => deg(-74),
      to: () => deg(74),
      lift: beneath(t, 0.005 * s, mantled),
      thick: 0.003 * s,
      relief: folded(t, [
        // Drawn across to the hip it is tied at: long slanting folds.
        fold(s, [-34, 0.42, -10, 0.56, 18, 0.72, 44, 0.92], 11, 4),
        fold(s, [-42, 0.5, -18, 0.66, 8, 0.82, 30, 0.98], 11, 4),
        fold(s, [-38, 0.46, -14, 0.61, 13, 0.77, 37, 0.95], 8, -4),
        fold(s, [-22, 0.36, 2, 0.5, 30, 0.64, 54, 0.84], 10, 3.4),
      ]),
      color: dyed(t, 'robe', { color: ROBE, dust: 0.05, edge: 0.1, soil: 0.2 }),
      size: t.pick([
        [60, 26],
        [30, 12],
        [12, 5],
      ]),
    };
    const mantle: ClothSpec = {
      top: mantleTop,
      bottom: () => 1,
      from: parting,
      to: (k) => 2 * Math.PI - parting(k),
      lift: (_a, k) => (0.0105 + 0.004 * k) * s,
      thick: 0.0042 * s,
      tuck: 0.013 * s,
      relief: folded(
        t,
        mirrored([
          fold(s, [34, 0.42, 48, 0.56, 62, 0.76, 68, 0.98], 14, 6, [0.1, 0.15]),
          fold(s, [44, 0.36, 62, 0.52, 80, 0.74, 88, 0.98], 15, 6.5, [0.1, 0.1]),
          fold(s, [39, 0.39, 55, 0.54, 71, 0.75, 78, 0.98], 9, -5, [0.15, 0.1]),
          fold(s, [60, 0.32, 82, 0.48, 102, 0.72, 108, 0.98], 15, 6, [0.2, 0.1]),
          fold(s, [52, 0.34, 72, 0.5, 91, 0.73, 98, 0.98], 9, -5, [0.2, 0.1]),
          fold(s, [96, 0.4, 118, 0.6, 128, 0.98], 16, 5.5, [0.3, 0.1]),
          fold(s, [80, 0.38, 106, 0.58, 118, 0.98], 10, -4.5, [0.3, 0.1]),
          fold(s, [136, 0.24, 148, 0.5, 152, 0.98], 17, 6, [0.3, 0.1]),
          fold(s, [126, 0.3, 139, 0.54, 142, 0.98], 10, -4.5, [0.3, 0.1]),
          fold(s, [160, 0.2, 169, 0.5, 172, 0.98], 14, 5, [0.3, 0.1]),
        ]),
      ),
      color: marked(
        t,
        [
          { at: [deg(-40), 0.9], r: 0.026, color: ROAD, by: 0.75 },
          { at: [deg(-66), 0.96], r: 0.034, color: ROAD, by: 0.75 },
          { at: [deg(46), 0.93], r: 0.022, color: ROAD, by: 0.7 },
        ],
        dyed(t, 'mantle', {
          color: MANTLE,
          dust: 0.16,
          edge: 0.15,
          soil: 0.35,
          mud: 0.5,
          sun: 0.3,
          relief: 0.006 * s,
        }),
      ),
      size: t.pick([
        [116, 26],
        [54, 11],
        [26, 7],
      ]),
    };
    // The collar: stands off the neck, open in front, taller behind.
    const collarTop = (a: number): number => -0.075 - 0.05 * (1 - near(a, Math.PI, deg(110)) * 0.2);
    const collar: ClothSpec = {
      top: collarTop,
      bottom: (a) => mantleTop(a) + 0.02,
      from: () => deg(38),
      to: () => 2 * Math.PI - deg(38),
      lift: (_a, k) => (0.008 + 0.012 * Math.max(0, 0.12 - k)) * s + 0.0035 * s,
      thick: 0.003 * s,
      tuck: 0.0035 * s,
      color: dyed(t, 'collar', { color: ROBE, dust: 0.02, edge: 0.1, soil: 0 }),
      size: t.pick([
        [60, 8],
        [32, 4],
        [16, 2],
      ]),
    };
    const pieces: Piece[] = [
      { mesh: clothPatch(form, robe), strip: SILK },
      { mesh: clothPatch(form, mantle), strip: WOOL },
      ...mended(
        t,
        form,
        mantle,
        {
          path: [
            [deg(-72), 0.5],
            [deg(-67), 0.58],
            [deg(-66), 0.67],
          ],
          slit: mul(MANTLE, 0.15),
          thread: mul(ROBE, 2.4),
          // A neat hand: small stitches, close together.
          long: 0.007,
          every: 0.0042,
        },
        WOOL,
      ),
      { mesh: clothPatch(form, collar), strip: WOOL },
    ];
    // Its inner face: the lining, seen from the front.
    pieces.push({
      mesh: inward(
        clothPatch(form, {
          ...collar,
          lift: (a, k) => at(collar, a, k) - 0.0022 * s,
          tuck: 0.001 * s,
          thick: 0.0008 * s,
          color: () => mul(LINING, 0.8),
        }),
      ),
      strip: LINEN,
    });
    const n = t.pick([120, 60, 20]);
    const r = 0.0021 * s;
    const line = (on: OnCloth, path: (u: number) => Chart, k = 1): void => {
      const pts = Array.from({ length: Math.round(n * k) }, (_, i): V => {
        const q = on(...path(i / (Math.round(n * k) - 1)));
        return add(q.p, mul(q.n, r * 0.7));
      });
      pieces.push({
        mesh: tarnished(
          t,
          'cord',
          'brass',
          cord(pts, r, t.pick([7, 5, 3]), handled(GOLD, 0.12), {
            twist: t.lod === 0 ? 0.012 * s : 0,
          }),
        ),
        strip: OLD_METAL,
      });
    };
    const onMantle = faceOf(form, mantle);
    const down = (u: number): number => 0.02 + 0.97 * u;
    for (const k of [1, -1])
      line(
        onMantle,
        (u) => {
          const a = parting(down(u)) + deg(1.6);
          const v = mantleTop(a) + (1 - mantleTop(a)) * down(u);
          return [k * a, v];
        },
        0.6,
      );
    line(faceOf(form, collar), (u) => {
      const a = deg(40) + (2 * Math.PI - deg(80)) * u;
      return [a, collarTop(a) + 0.014];
    });
    if (t.lod === 2) return pieces;
    line(
      faceOf(form, robe),
      (u) => {
        const a = deg(-42 + 84 * u);
        return [a, robeTop(a) + 0.02];
      },
      0.7,
    );
    // The wrapped edge of the robe, left over right.
    pieces.push({
      mesh: band({
        on: faceOf(form, robe),
        path: (u) => [deg(-1 + 36 * u), 0.41 + 0.58 * u],
        n: t.pick([40, 20, 8]),
        width: 0.0055 * s,
        thick: 0.0022 * s,
        color: handled(mul(GOLD, 0.55), 0.1),
      }),
      strip: SILK,
    });
    // The clasp: three silver leaves over the mantle's parting, a dark stone where they meet.
    const seat = faceOf(form, { lift: 0.013 * s });
    const c: Chart = [0, 0.475];
    for (const [turn, long] of [
      [-90, 0.034],
      [18, 0.03],
      [162, 0.03],
      [58, 0.02],
      [122, 0.02],
    ] as const)
      pieces.push({
        mesh: tarnished(
          t,
          'leaf',
          'silver',
          leaf(seat, c, {
            turn: deg(turn),
            long: long * s,
            wide: 0.0125 * s,
            high: 0.0032 * s,
            steps: t.pick([8, 5, 3]),
            color: SILVER,
          }),
        ),
        strip: OLD_METAL,
      });
    pieces.push({
      mesh: boss(
        seat,
        c,
        [
          [0.0058, -0.009],
          [0.0058, 0.0042],
          [0.0046, 0.0052],
          [0.0038, 0.0052],
          [0.0022, 0.0072],
          [0, 0.0078],
        ].map(([x = 0, y = 0]) => [x * s, y * s] as const),
        t.pick([18, 10, 6]),
        (i) => (i < 3 ? SILVER : [0.02, 0.16, 0.1]),
      ),
      strip: 'chrome',
    });
    return pieces;
  },
};

const at = (c: ClothSpec, a: number, t: number): number =>
  typeof c.lift === 'number' ? c.lift : c.lift(a, t);

/** A patch turned to be seen from the body's side. */
function inward(m: ReturnType<typeof clothPatch>): ReturnType<typeof clothPatch> {
  const indices = Uint32Array.from(m.indices);
  for (let f = 0; f < indices.length; f += 3) {
    const b = indices[f + 1] ?? 0;
    indices[f + 1] = indices[f + 2] ?? 0;
    indices[f + 2] = b;
  }
  return { ...m, indices, normals: m.normals.map((v) => -v) };
}
