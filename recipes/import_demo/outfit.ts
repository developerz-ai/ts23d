// The clothes under the scan, cut on the bust's form (../_lib/bust/drape): a linen shirt that rises
// into the scan's collar, a slate-blue wool tunic with a leather-bound neck, and a brown cloak
// that covers the chest, the left shoulder and the back, its two edges pinned together on the
// right shoulder by one brass brooch. The folds run across the chest from that pin.

import { dmath, hex, type Mesh, MeshBuilder, stripRect } from '@developerz.ai/ts23d';
import { LINEN, WOOL } from '../_lib/bust/cloth-strips.ts';
import { type ClothSpec, clothPatch, faceOf } from '../_lib/bust/drape/cloth.ts';
import type { Form } from '../_lib/bust/drape/form.ts';
import { marked, mended } from '../_lib/bust/drape/mend.ts';
import {
  type Chart,
  calm,
  deg,
  dyed,
  fold,
  folded,
  handled,
  near,
  type Outfit,
  type Piece,
  type Tailor,
} from '../_lib/bust/drape/tailor.ts';
import { OLD_METAL, tarnished } from '../_lib/bust/drape/tarnish.ts';
import { band, boss, stitches } from '../_lib/bust/drape/trim.ts';
import { mul, type V } from '../_lib/bust/kit.ts';

/** Dyed wool, vegetable-tanned leather, old brass: muted, not toy colours. */
export const DYED = {
  linen: [0.6, 0.55, 0.45] as V,
  tunic: hex('#46587a'),
  cloak: hex('#74442c'),
  leather: hex('#4a3020'),
  thread: hex('#b09468'),
  brass: hex('#b8923c'),
};

/** Wet earth on the cloak's foot. */
const MUD: V = [0.05, 0.034, 0.022];

/** The pin on the right shoulder, and the cloak's two edges falling apart from it. */
const PIN: Chart = [deg(-56), 0.235];
const front = (k: number): number => deg(-60 + 34 * k * k);
const behind = (k: number): number => deg(298 - 32 * k * k);
const cloakTop = (a: number): number =>
  0.13 + 0.15 * near(a, deg(-6), deg(70)) + 0.06 * near(a, deg(-58), deg(26));
const tunicTop = (a: number): number => 0.1 + 0.09 * near(a, 0, deg(80));

/** How far down the form the collar's plane (`above` = 0) lies at angle `a`. */
function planeAt(form: Form, above: (p: V) => number, a: number): number {
  let lo = -0.12;
  let hi = 0.3;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    if (above(form.at(a, mid)) > 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** What closes the bust under the collar: the shirt over its shoulders, from the ring `k` on the form
 *  to the neck. The scan brings no body, and between collar and shirt one looked into a hollow one. */
function shoulders(form: Form, k: (a: number) => number, n: number): Mesh {
  const b = new MeshBuilder();
  const { u0, v0, v1 } = stripRect('plain');
  const vertex = (p: V): number =>
    b.vertex({ p, n: [0, 0, 1], uv: [u0, (v0 + v1) / 2], color: mul(DYED.linen, 0.45) });
  const ring = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * 2 * Math.PI;
    return form.at(a, k(a));
  });
  const mid = mul(
    ring.reduce((m, p): V => [m[0] + p[0], m[1] + p[1], m[2] + p[2]], [0, 0, 0] as V),
    1 / n,
  );
  const [hub, ids] = [vertex(mid), ring.map(vertex)];
  for (let i = 0; i < n; i++) b.tri(hub, ids[i] ?? 0, ids[(i + 1) % n] ?? 0);
  return b.build();
}

/** The outfit for a head whose collar lies on the plane `above(p) = 0`. */
export const demoOutfit = (above: (p: V) => number): Outfit => ({
  // (No skin of the bust's own: the scan brings its neck.)
  shows: () => -1,
  pieces: (t: Tailor): Piece[] => {
    const { form, s } = t;
    const collar = (a: number): number => planeAt(form, above, a);
    const shirt: ClothSpec = {
      top: collar,
      bottom: (a) => tunicTop(a) + 0.04,
      lift: 0.0042 * s,
      thick: 0.0024 * s,
      // Gathered into the neckband.
      relief: (a, k) =>
        0.0009 *
        s *
        dmath.sin(a * 46 + 2 * dmath.sin(a * 5)) *
        Math.max(0, 1 - 4 * (k - collar(a))),
      color: dyed(t, 'shirt', {
        color: DYED.linen,
        dust: 0.05,
        edge: 0.05,
        soil: 0,
        sweat: 0.6,
        relief: 0.002 * s,
      }),
      size: t.pick([
        [96, 7],
        [48, 4],
        [14, 1],
      ]),
    };
    const tunic: ClothSpec = {
      top: tunicTop,
      bottom: () => 1,
      lift: 0.0085 * s,
      thick: 0.0038 * s,
      relief: calm(
        folded(t, [
          fold(s, [-70, 0.36, -76, 0.56, -74, 0.98], 13, 4.6, [0.3, 0.1]),
          fold(s, [-88, 0.34, -96, 0.56, -94, 0.98], 13, 4.6, [0.3, 0.1]),
          fold(s, [-79, 0.35, -86, 0.56, -84, 0.98], 8, -4, [0.3, 0.1]),
          fold(s, [-52, 0.4, -50, 0.6, -46, 0.98], 12, 4.2, [0.3, 0.1]),
          fold(s, [-61, 0.4, -62, 0.6, -59, 0.98], 8, -4, [0.3, 0.1]),
        ]),
        (a) => tunicTop(a) + 0.09,
      ),
      color: dyed(t, 'tunic', { color: DYED.tunic, dust: 0.1, soil: 0.4, relief: 0.0045 * s }),
      size: t.pick([
        [84, 18],
        [44, 8],
        [14, 2],
      ]),
    };
    const swag = (
      from: number,
      low: number,
      to: readonly [number, number],
      width: number,
      amp: number,
    ): ReturnType<typeof fold> =>
      fold(
        s,
        [-53, from, -30, from + 0.55 * (low - from), 0, low, 34, (low + to[1]) / 2 + 0.03, ...to],
        width,
        amp,
        [0.12, 0.3],
      );
    const cloak: ClothSpec = {
      top: cloakTop,
      bottom: () => 1,
      from: front,
      to: behind,
      lift: (_a, k) => (0.0155 + 0.004 * k) * s,
      thick: 0.0052 * s,
      tuck: 0.012 * s,
      relief: calm(
        folded(t, [
          swag(0.27, 0.42, [70, 0.22], 11, 5.4),
          swag(0.3, 0.55, [82, 0.3], 13, 6.4),
          swag(0.285, 0.485, [76, 0.26], 8, -4.6),
          swag(0.33, 0.69, [92, 0.42], 14, 6.8),
          swag(0.315, 0.62, [87, 0.36], 8, -5),
          swag(0.37, 0.84, [100, 0.6], 14, 6.4),
          swag(0.35, 0.765, [96, 0.51], 8, -5),
          fold(s, [118, 0.2, 124, 0.45, 124, 0.98], 15, 6, [0.25, 0.1]),
          fold(s, [142, 0.18, 146, 0.42, 146, 0.98], 15, 6, [0.25, 0.1]),
          fold(s, [131, 0.2, 135, 0.42, 135, 0.98], 9, -5, [0.25, 0.1]),
          fold(s, [168, 0.16, 168, 0.4, 168, 0.98], 15, 5.6, [0.25, 0.1]),
          fold(s, [156, 0.18, 157, 0.4, 157, 0.98], 9, -4.6, [0.25, 0.1]),
          fold(s, [200, 0.16, 192, 0.4, 190, 0.98], 15, 5.8, [0.25, 0.1]),
          fold(s, [183, 0.18, 180, 0.4, 179, 0.98], 9, -4.6, [0.25, 0.1]),
          fold(s, [296, 0.26, 268, 0.34, 236, 0.6, 226, 0.98], 14, 6.2, [0.12, 0.1]),
          fold(s, [297, 0.3, 280, 0.42, 258, 0.68, 250, 0.98], 13, 6, [0.12, 0.1]),
          fold(s, [297, 0.28, 274, 0.38, 248, 0.64, 238, 0.98], 8, -5, [0.12, 0.1]),
        ]),
        (a) => cloakTop(a) + 0.02,
        0.08,
      ),
      color: marked(
        t,
        [
          { at: [deg(-34), 0.93], r: 0.03, color: MUD, by: 0.7 },
          { at: [deg(8), 0.96], r: 0.036, color: MUD, by: 0.7 },
        ],
        dyed(t, 'cloak', {
          color: DYED.cloak,
          dust: 0.14,
          edge: 0.25,
          soil: 0.4,
          mud: 0.7,
          sun: 0.4,
          relief: 0.0055 * s,
        }),
      ),
      size: t.pick([
        [112, 27],
        [56, 14],
        [18, 4],
      ]),
    };
    const pieces: Piece[] = [
      { mesh: clothPatch(form, shirt), strip: LINEN },
      { mesh: shoulders(form, (a) => collar(a) + 0.005, t.pick([32, 24, 8])), strip: LINEN },
      { mesh: clothPatch(form, tunic), strip: WOOL },
      { mesh: clothPatch(form, cloak), strip: WOOL },
      ...mended(
        t,
        form,
        cloak,
        {
          path: [
            [deg(-14), 0.48],
            [deg(-6), 0.57],
            [deg(4), 0.62],
          ],
          slit: mul(DYED.cloak, 0.12),
          thread: DYED.thread,
          every: 0.008,
        },
        WOOL,
      ),
    ];
    const onCloak = faceOf(form, cloak);
    // The brooch: a domed disc in a beaded rim, over the place where the two edges meet.
    pieces.push({
      mesh: tarnished(
        t,
        'brooch',
        'brass',
        boss(
          faceOf(form, cloak, 0.001 * s),
          PIN,
          [
            [0.021, -0.006],
            [0.021, 0.0026],
            [0.0192, 0.0044],
            [0.017, 0.0044],
            [0.0158, 0.0026],
            [0.0124, 0.0026],
            [0.0102, 0.0056],
            [0.0056, 0.0082],
            [0, 0.0089],
          ]
            .filter((_, i) => t.lod < 2 || i % 4 === 0)
            .map(([r = 0, h = 0]) => [r * s, h * s] as const),
          t.pick([34, 12, 6]),
          (i) => mul(DYED.brass, i === 4 || i === 5 ? 0.45 : 1.1),
        ),
      ),
      strip: OLD_METAL,
    });
    if (t.lod === 2) return pieces;
    // The tunic's neck, bound in leather.
    pieces.push({
      mesh: band({
        on: faceOf(form, tunic),
        path: (u): Chart => {
          const a = (u - 0.5) * 2 * Math.PI;
          return [a, tunicTop(a) + 0.026];
        },
        closed: true,
        n: t.pick([96, 44, 12]),
        width: 0.009 * s,
        thick: 0.0016 * s,
        color: handled(DYED.leather),
      }),
      strip: 'leather',
    });
    // The cloak's neckline and its front edge, turned and whipped in pale thread.
    if (t.lod === 0)
      for (const [n, path] of [
        [
          230,
          (u: number): Chart => {
            const a = front(0.04) + deg(3) + (behind(0.04) - front(0.04) - deg(6)) * u;
            return [a, cloakTop(a) + 0.034];
          },
        ],
        [
          84,
          (u: number): Chart => {
            const k = 0.1 + 0.88 * u;
            const a = front(k) + deg(3.2);
            const top = cloakTop(a);
            return [a, top + (1 - top) * k];
          },
        ],
      ] as const)
        pieces.push({
          mesh: stitches({
            on: onCloak,
            path,
            n,
            long: 0.0046 * s,
            gap: 0.0032 * s,
            width: 0.0008 * s,
            color: DYED.thread,
          }),
          strip: LINEN,
        });
    return pieces;
  },
});
