// The Delver's working kit over his coat: a waxed apron, the belt with its pouches and mallet, glove
// cuffs, knee pads and the pack's straps, all laid on the figure's own surfaces (panel.ts, skirt.ts).

import {
  box,
  dmath,
  type Lod,
  loft,
  type Mesh,
  merge,
  place,
  type Vec3,
} from '@developerz.ai/ts23d';
import { COAT } from '../_lib/rts/body.ts';
import { CORNER, farBelt, farCloth, TORSO_SIDES } from '../_lib/rts/far-marks.ts';
import type { FigurePoints } from '../_lib/rts/figure.ts';
import { type Surface, st } from '../_lib/rts/limb.ts';
import { hoop, panel, spotOn, strap } from '../_lib/rts/panel.ts';
import { drape } from '../_lib/rts/skirt.ts';
import { BRASS, CLOTH, IRON, LEATHER, mirrorY, pebble, SEG, tube } from '../_lib/rts/style.ts';
import { type Add, ASH } from './tools.ts';

/** The apron: brown waxed canvas, between the coat and the leather in value. */
export const WAXED: Vec3 = [0.17, 0.088, 0.045];
/** The coat's collar, faced in darker cloth. */
export const COLLAR: Vec3 = [CLOTH[0] * 0.7, CLOTH[1] * 0.62, CLOTH[2] * 0.48];

/** The neckerchief: undyed cloth, grey with salt. */
export const KERCHIEF: Vec3 = [0.36, 0.3, 0.22];

/** Metres along the coat's stations of a height over the ground (they start at its hem). */
const up = (z: number): number => z - 0.72;

/**
 * A split-leg apron: a bib up the chest, and under the belt two flaps
 * that lie on the skirt's own folds and part toward the hem.
 */
function apron(lod: Lod, on: Surface): Mesh {
  if (lod === 2) {
    // Ring to ring and corner to corner of the far torso, on its flats: the skirt round the front three,
    // the bib on the front one, and the pack's straps from its upper corners to the shoulders.
    const piece = (color: Vec3, ...rows: (readonly [number, readonly number[]])[]): Mesh =>
      farCloth({
        on,
        sides: TORSO_SIDES,
        rows: rows.map(([z, angles]) => ({ along: up(z), angles })),
        lift: 0.01,
        color,
      });
    const halter = piece(LEATHER, [1.31, [0.3, 0.42]], [1.45, [0.34, 0.5]]);
    return merge([
      piece(WAXED, [0.735, [-0.68, -CORNER, CORNER, 0.68]], [1.0, [-0.66, -CORNER, CORNER, 0.66]]),
      piece(WAXED, [1.0, [-CORNER, CORNER]], [1.31, [-0.42, 0.42]]),
      halter,
      mirrorY(halter),
    ]);
  }
  // Proud at the belt, where the coat blouses out under it.
  const bib = panel({
    lod,
    on,
    from: up(1.01),
    to: up(1.335),
    half: [0.66, 0.42],
    lift: [0.026, 0.012],
    rows: SEG(lod, 2, 2, 1),
    cols: SEG(lod, 6, 4, 2),
    color: WAXED,
  });
  const flap = (s: 1 | -1): Mesh =>
    drape({
      lod,
      on,
      ...COAT,
      round: s > 0 ? [0.015, 0.74] : [-0.74, -0.015],
      part: s > 0 ? [0.1, 0.02] : [-0.02, -0.1],
      down: [0.02, 0.9 + 0.03 * s],
      // Waxed canvas: it follows the coat under it and hardly folds itself.
      soft: 0.15,
      lift: 0.028,
      rows: SEG(lod, 5, 2, 1),
      cols: SEG(lod, 5, 3, 1),
      color: WAXED,
    });
  // It hangs by a short tab from each upper corner on the straps of the pack. Straps of its own up to the
  // collar crossed the one calm part of the figure.
  const tab = strap({
    on,
    path: [
      [up(1.312), 0.33],
      [up(1.325), 0.62],
    ],
    width: 0.02,
    thick: 0.004,
    color: LEATHER,
  });
  return merge([bib, tab, mirrorY(tab), flap(1), flap(-1)]);
}

/** A rolled cloth round the neck, high behind and low under the chin: it keeps the salt out of the coat, and
 *  the long neck and the skull's edge on it out of sight. */
function neckerchief(lod: Lod): Mesh {
  const n = SEG(lod, 12, 6, 5);
  const ring = (k: number, up: number): Vec3[] =>
    Array.from({ length: n }, (_, i): Vec3 => {
      const a = (i / n) * Math.PI * 2;
      const [c, s] = [dmath.cos(a), dmath.sin(a)];
      const behind = (1 - c) / 2;
      // Creased where it is rolled, no two folds alike.
      const fold = 1 + 0.035 * dmath.sin(a * 5 + up * 4);
      return [
        0.022 + c * (c > 0 ? 0.07 : 0.088) * k * fold,
        s * 0.079 * k * fold,
        1.496 + (0.034 + 0.052 * behind) * up,
      ];
    });
  const rings =
    lod === 0
      ? [
          [1, 0],
          [1.1, 0.35],
          [1.02, 0.65],
          [0.9, 1],
        ]
      : [
          [1, 0],
          [1.1, 0.5],
          [0.92, 1],
        ];
  return loft({ rings: rings.map(([k = 1, up = 0]) => ring(k, up)), color: KERCHIEF });
}

/** Metres along a far leg's stations to its knee. */
const KNEE = 0.477;

/** Apron, belt with its tools, cuffs and knee pads. */
export function workwear(add: Add, lod: Lod, p: FigurePoints): void {
  const torso = p.on.torso;
  add('apron', apron(lod, torso));
  if (lod === 2) {
    add('belt', farBelt(torso, up(0.985), up(1.04), 0.018, LEATHER));
    for (const k of ['l', 'r'] as const)
      add(
        `knee_pad_${k}`,
        // Under the knee, on the shin's front flat: one across its bend sinks into it.
        farCloth({
          on: p.on.legs[k],
          sides: 4,
          rows: [KNEE, KNEE + 0.13].map((along) => ({ along, angles: [-0.7, 0.7] })),
          lift: 0.003,
          color: LEATHER,
        }),
      );
    return;
  }
  // A stand collar turned out at the top, a shade under the coat. It stands past the coat's last ring.
  const standing: Surface = {
    ...torso,
    stations: [...torso.stations, st([0.006, 0, 1.53], 0.084, 0.09, 0.096)],
  };
  add(
    'collar',
    hoop({
      lod,
      on: standing,
      from: up(1.475),
      to: up(1.51),
      lift: [0.006, 0.02],
      segments: SEG(lod, 14, 8, 6),
      color: COLLAR,
    }),
  );
  add('neckerchief', neckerchief(lod));
  for (const k of ['l', 'r'] as const) {
    add(
      `knee_pad_${k}`,
      panel({
        lod,
        on: p.on.legs[k],
        from: 0.39,
        to: 0.54,
        half: [0.9, 0.82],
        centre: 0.05,
        lift: 0.01,
        dome: 0.024,
        rows: SEG(lod, 2, 2, 1),
        cols: SEG(lod, 6, 4, 1),
        color: LEATHER,
      }),
    );
    add(
      `glove_cuff_${k}`,
      hoop({
        lod,
        on: p.on.arms[k],
        from: 0.485,
        to: 0.6,
        lift: [0.018, 0.009],
        segments: SEG(lod, 12, 8, 4),
        color: LEATHER,
      }),
    );
  }
  const worn = (a: number, along: number, lift: number, m: Mesh): Mesh => {
    const s = spotOn(torso, along, a, lift);
    return place(m, { at: s.at, yaw: s.yaw });
  };
  const belt: Mesh[] = [
    hoop({
      lod,
      on: torso,
      from: up(0.982),
      to: up(1.03),
      lift: [0.024, 0.022],
      segments: SEG(lod, 18, 12, 6),
      color: LEATHER,
    }),
    worn(
      0,
      up(1.006),
      0.024,
      box({ size: [0.014, 0.055, 0.046], at: [0, 0, -0.023], color: BRASS }),
    ),
  ];
  if (lod === 0)
    belt.push(
      worn(0.75, up(1.0), 0.05, pebble(0, [0.05, 0.085, 0.11], [0, 0, -0.1], LEATHER)),
      worn(-0.8, up(1.0), 0.05, pebble(0, [0.05, 0.075, 0.09], [0, 0, -0.08], LEATHER)),
      // A mallet through the loop at the left hip.
      worn(1.5, up(1.0), 0.05, tube(1, [0, 0, 0.05], [0.02, 0, -0.2], 0.011, 0.011, ASH)),
      worn(1.5, up(1.0), 0.05, pebble(0, [0.05, 0.095, 0.05], [0, 0, 0.045], IRON)),
    );
  add('belt', merge(belt));
  const run = strap({
    on: torso,
    path: [
      [up(1.12), 2.62],
      [up(1.28), 2.52],
      [up(1.38), 2.3],
      [up(1.452), 1.92],
      [up(1.468), 1.4],
      [up(1.44), 0.98],
      [up(1.34), 0.66],
      [up(1.22), 0.72],
      [up(1.12), 1.05],
      [up(1.08), 1.45],
    ],
    width: 0.032,
    thick: 0.015,
    color: LEATHER,
  });
  add('straps', merge([run, mirrorY(run)]));
}
