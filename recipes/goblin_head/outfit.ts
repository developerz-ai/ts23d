// The goblin's clothes, cut on the bust's form (../_lib/bust/drape): a grey sacking shirt, a hide
// vest with its raw edges whipped over and laced across the chest through horn toggles, and a red
// scarf wound twice round the neck and knotted, its tails hanging.

import { dmath } from '@developerz.ai/ts23d';
import { HIDE, LINEN, WOOL } from '../_lib/bust/cloth-strips.ts';
import { type ClothSpec, clothPatch, faceOf } from '../_lib/bust/drape/cloth.ts';
import { marked, mended } from '../_lib/bust/drape/mend.ts';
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
  ramp,
  swell,
  type Tailor,
} from '../_lib/bust/drape/tailor.ts';
import { cord, stitches } from '../_lib/bust/drape/trim.ts';
import { add, lerp, mul, type V } from '../_lib/bust/kit.ts';

const SACKING: V = [0.34, 0.31, 0.235];
const VEST: V = [0.13, 0.062, 0.03];
const SCARF: V = [0.36, 0.035, 0.022];
const TWINE: V = [0.5, 0.41, 0.26];
const HORN: V = [0.62, 0.52, 0.34];

/** The vest: open in front, cut away round the arms. */
const front = (s: number): number => deg(17 + 9 * s) + 0.012 * dmath.sin(s * 21);
const vestTop = (a: number): number => 0.12 + 0.07 * near(a, 0, deg(60));
const ragged = (a: number): number => 0.006 * dmath.sin(a * 31) * dmath.sin(a * 13 + 2);

export const GOBLIN_OUTFIT: Outfit = {
  shows: (a) => 0.16 + 0.1 * near(a, 0, deg(60)),
  pieces: (t: Tailor): Piece[] => {
    const { form, s } = t;
    const shirt: ClothSpec = {
      top: () => 0.08,
      bottom: () => 1,
      lift: 0.0045 * s,
      thick: 0.003 * s,
      relief: folded(
        t,
        mirrored([
          fold(s, [6, 0.36, 5, 0.6, 7, 0.98], 9, 3.6, [0.3, 0.1]),
          fold(s, [14, 0.36, 14, 0.6, 15, 0.98], 6, -3.2, [0.3, 0.1]),
          fold(s, [72, 0.44, 70, 0.62, 66, 0.98], 12, 4.6, [0.3, 0.1]),
          fold(s, [92, 0.46, 92, 0.66, 90, 0.98], 13, 5, [0.3, 0.1]),
          fold(s, [82, 0.46, 81, 0.65, 78, 0.98], 8, -4.4, [0.3, 0.1]),
          fold(s, [108, 0.46, 110, 0.66, 108, 0.98], 12, 4.6, [0.3, 0.1]),
          fold(s, [100, 0.46, 101, 0.66, 99, 0.98], 7, -4, [0.3, 0.1]),
        ]),
      ),
      color: dyed(t, 'shirt', {
        color: SACKING,
        dust: 0.05,
        edge: 0.2,
        soil: 0.6,
        mud: 0.9,
        relief: 0.004 * s,
      }),
      size: t.pick([
        [88, 15],
        [46, 8],
        [18, 3],
      ]),
    };
    // Two fronts and a back in one, the armholes left bare: a patch each side of them.
    const hole = (k: number): number => deg(24) * swell((k - 0.26) / 0.74);
    const vest = (
      from: (k: number) => number,
      to: (k: number) => number,
      cols: number,
    ): ClothSpec => ({
      top: (a) => vestTop(a) + ragged(a),
      bottom: () => 1,
      from,
      to,
      lift: 0.0105 * s,
      thick: 0.0044 * s,
      tuck: 0.0095 * s,
      relief: folded(
        t,
        mirrored([
          fold(s, [40, 0.3, 34, 0.5, 30, 0.74], 12, 4, [0.2, 0.4]),
          fold(s, [54, 0.34, 48, 0.56, 42, 0.98], 12, 4.2, [0.2, 0.1]),
          fold(s, [47, 0.32, 41, 0.54, 36, 0.9], 7, -3.6, [0.2, 0.3]),
          fold(s, [138, 0.3, 143, 0.55, 140, 0.98], 12, 4, [0.3, 0.1]),
          fold(s, [160, 0.26, 164, 0.5, 163, 0.98], 13, 4, [0.3, 0.1]),
          fold(s, [148, 0.3, 152, 0.55, 150, 0.98], 8, -3.6, [0.3, 0.1]),
        ]),
      ),
      color: marked(
        t,
        [{ at: [deg(-70), 0.42], r: 0.02, color: mul(VEST, 1.8), by: 0.45 }],
        dyed(t, 'vest', { color: VEST, dust: 0.1, edge: 0.75, soil: 0.4, relief: 0.004 * s }),
      ),
      size: t.pick([
        [cols, 20],
        [Math.round(cols / 2), 10],
        [Math.round(cols / 6), 6],
      ]),
    });
    const left = vest(front, (k) => deg(90) - hole(k), 30);
    const right = vest(
      (k) => -deg(90) + hole(k),
      (k) => -front(k),
      30,
    );
    const back = vest(
      (k) => deg(90) + hole(k) - deg(0.6),
      (k) => deg(270) - hole(k) + deg(0.6),
      72,
    );
    const pieces: Piece[] = [{ mesh: clothPatch(form, shirt), strip: LINEN }];
    for (const c of [left, right, back]) pieces.push({ mesh: clothPatch(form, c), strip: HIDE });
    pieces.push(
      ...mended(
        t,
        form,
        right,
        {
          path: [
            [deg(-56), 0.5],
            [deg(-50), 0.6],
            [deg(-49), 0.71],
          ],
          slit: mul(VEST, 0.12),
          thread: TWINE,
        },
        LINEN,
      ),
    );

    // The scarf: two turns of twisted cloth.
    const rise = (a: number): number => 1 - near(a, 0, deg(150));
    const wound = (i: number): ClothSpec => {
      const [top, bottom] = i === 0 ? [-0.075, 0.09] : [0.03, 0.235];
      return {
        top: (a) => top + 0.05 * near(a, 0, deg(110)),
        bottom: (a) => bottom + (i === 0 ? 0.06 : 0.13) * near(a, 0, deg(80)) - 0.03 * rise(a),
        // (The outer turn lies over the inner one's lower half, clear of it all round.)
        lift: (_a, k) => {
          const x = Math.min(1, Math.max(0, (k - top) / (bottom - top + 0.06)));
          const [low, high] = i === 0 ? [0.0035, 0.007] : [0.0115, 0.0095];
          return (low + high * swell(x * 1.05, 0.7)) * s;
        },
        thick: 0.0034 * s,
        tuck: 0.007 * s,
        relief: both(
          (a, k) => {
            // The twist: slanting ridges round the roll, uneven.
            const w =
              dmath.sin(a * 9 + k * 34 + 1.4 * dmath.sin(a * 2 + i)) +
              0.5 * dmath.sin(a * 5 - k * 60 + i * 2);
            return i * 0.0009 * s * w;
          },
          folded(t, [
            fold(
              s,
              [
                -70,
                0.12 + 0.08 * i,
                -30,
                0.16 + 0.1 * i,
                0,
                0.22 + 0.1 * i,
                34,
                0.15 + 0.1 * i,
                80,
                0.1 + 0.08 * i,
              ],
              6,
              3.2,
            ),
            fold(
              s,
              [-60, 0.08 + 0.09 * i, -20, 0.1 + 0.1 * i, 26, 0.1 + 0.1 * i, 70, 0.06 + 0.09 * i],
              4.5,
              -3,
            ),
          ]),
        ),
        color: dyed(t, `scarf${i}`, {
          color: SCARF,
          dust: 0.1,
          edge: 0.3,
          soil: 0,
          sweat: 0.8,
          sun: 0.6,
          relief: 0.004 * s,
        }),
        size: t.pick([
          [96, 11],
          [44, 5],
          [16, 2],
        ]),
      };
    };
    for (const i of [0, 1]) pieces.push({ mesh: clothPatch(form, wound(i)), strip: WOOL });
    // Its tails and its knot, a little to the left.
    const at = deg(9);
    const tail = (turn: number, long: number, name: string): Piece => {
      const mid = (k: number): number => at + deg(turn) * k;
      const half = (k: number): number => deg(3.6 + 6.4 * dmath.pow(k, 0.7));
      const top = 0.36;
      return {
        mesh: clothPatch(form, {
          top: () => top,
          bottom: (a) => top + long + 0.02 * dmath.sin(a * 60),
          from: (k) => mid(k) - half(k),
          to: (k) => mid(k) + half(k),
          lift: (_a, k) => (0.0185 - 0.0035 * ramp(k, 0.4, 0.5)) * s,
          thick: 0.0028 * s,
          tuck: 0.004 * s,
          relief: (a, k) => {
            const u = (k - top) / long;
            return 0.0026 * s * dmath.sin(((a - mid(u)) / half(u)) * 7 + 1) * (1 - 0.4 * u);
          },
          color: dyed(t, name, {
            color: mul(SCARF, 0.92),
            dust: 0.05,
            edge: 0.5,
            soil: 0.2,
            relief: 0.0026 * s,
          }),
          size: t.pick([
            [14, 18],
            [7, 9],
            [3, 4],
          ]),
        }),
        strip: WOOL,
      };
    };
    pieces.push(tail(-9, 0.25, 'tail0'), tail(7, 0.18, 'tail1'));
    const seat = faceOf(form, { lift: 0.0175 * s });
    const knot = [-1, -0.5, 0, 0.5, 1].map((k): V => {
      const q = seat(at + deg(5.2 * k), 0.335 + 0.018 * k);
      return add(q.p, mul(q.n, 0.004 * s * (1 - k * k)));
    });
    pieces.push({
      mesh: cord(
        knot,
        (u) => (0.0085 + 0.0045 * dmath.sin(Math.PI * u)) * s,
        t.pick([12, 8, 5]),
        (_u, turn) => mul(SCARF, 0.95 + 0.18 * turn),
        {
          twist: 0.05 * s,
          up: [0, 0, 1],
        },
      ),
      strip: WOOL,
    });
    if (t.lod === 2) return pieces;

    // Raw edges whipped over with twine.
    if (t.lod === 0)
      for (const [c, sgn] of [
        [left, 1],
        [right, -1],
      ] as const)
        pieces.push({
          mesh: stitches({
            on: faceOf(form, c, 0.0003 * s),
            path: (u): Chart => {
              const k = 0.32 + 0.64 * u;
              const a = sgn * (front(k) + deg(2.2));
              const top = c.top(a);
              return [a, top + (1 - top) * k];
            },
            n: 60,
            long: 0.0085 * s,
            gap: 0.0022 * s,
            width: 0.0009 * s,
            color: TWINE,
            lean: 1.15,
          }),
          strip: LINEN,
        });
    // Laced across the chest: a loop from one edge, a horn toggle on the other.
    const onVest = faceOf(form, left);
    for (const v of [0.46, 0.6]) {
      const a = deg(25);
      const [l, r] = [onVest(a, v), onVest(-a, v)];
      for (const d of [-1, 1]) {
        const pts = Array.from(
          { length: t.pick([14, 8, 4]) },
          (_, i, all = t.pick([14, 8, 4])): V => {
            const u = i / (all - 1);
            const q = onVest(a + -2 * a * u, v + 0.012 * d * dmath.sin(Math.PI * u));
            return add(lerp(lerp(l.p, r.p, u), q.p, 0.7), mul(q.n, 0.0022 * s));
          },
        );
        pieces.push({
          mesh: cord(pts, 0.0018 * s, t.pick([6, 4, 3]), () => mul(TWINE, 0.7)),
          strip: LINEN,
        });
      }
      const toggle = [-1, -0.4, 0.3, 1].map((k): V => {
        const q = onVest(-a - deg(1.6 * k), v + 0.036 * k);
        return add(q.p, mul(q.n, (0.0052 + 0.0012 * k * k) * s));
      });
      pieces.push({
        mesh: cord(
          toggle,
          (u) => (0.0018 + 0.0029 * dmath.sin(Math.PI * (0.1 + 0.72 * u))) * s,
          t.pick([9, 6, 4]),
          (u) => mul(HORN, 0.6 + 0.6 * u),
        ),
        strip: 'plain',
      });
    }
    return pieces;
  },
};
