// The Delver's head: a hard hat with a rolled brim and a ridge (the team mark seen from above),
// amber goggles pushed up on its front, and under it a face that reads as a person up close: eyes
// under brows, a heavy moustache, ears and cropped hair.

import {
  cylinder,
  dmath,
  type Lod,
  loft,
  type Mesh,
  merge,
  place,
  planar,
  type Vec3,
} from '@developerz.ai/ts23d';
import { HEAD, HEAD_R, headAlong, headBack, headOn } from '../_lib/rts/head.ts';
import { panel, spotOn } from '../_lib/rts/panel.ts';
import {
  ellipsoid,
  GLOW,
  IRON,
  LEATHER,
  mirrorY,
  SEG,
  SKIN,
  TEAM,
  teamShade,
  tube,
} from '../_lib/rts/style.ts';

export const HAIR: Vec3 = [0.12, 0.08, 0.05];
export const EYE_WHITE: Vec3 = [0.4, 0.34, 0.29];
const IRIS: Vec3 = [0.05, 0.04, 0.03];

const C: Vec3 = [HEAD[0] - 0.006, 0, HEAD[2]];
/** The dome's reach over the skull, and its crown. */
const SHELL = { x: HEAD_R[0] + 0.022, y: HEAD_R[1] + 0.022, top: 0.168, foot: 0.05 } as const;

/** The dome's surface `up` 0 at the band … 1 at the crown, at angle `a` from the front. */
function dome(a: number, up: number, out = 0): Vec3 {
  const lie = up * (Math.PI / 2);
  const k = dmath.pow(dmath.cos(lie), 0.7);
  return [
    C[0] + dmath.cos(a) * (SHELL.x + out) * k,
    dmath.sin(a) * (SHELL.y + out) * k,
    C[2] + SHELL.foot + (SHELL.top - SHELL.foot + out) * dmath.sin(lie),
  ];
}

/** The brim: a lip all round, a hand deep in front and tipped down. */
function brim(a: number, k: number, z: number): Vec3 {
  const fore = Math.max(0, dmath.cos(a));
  const out = (0.016 + 0.05 * fore * fore) * k;
  const p = dome(a, 0, out);
  return [p[0], p[1], C[2] + SHELL.foot + z - 0.012 * fore * k];
}

/** The far dome's rings, and a point of it: the far head has fewer sides and a lower crown, so the
 *  shell draws in until it sits on it, as tall. */
const FAR_UPS = [0.34, 0.8] as const;
const farDome = (a: number, up: number): Vec3 => {
  const [x, y] = dome(a, up, -0.018);
  return [x, y, dome(a, up)[2]];
};

export function hardHat(lod: Lod): Mesh {
  const n = SEG(lod, 18, 10, 6);
  const angle = (i: number): number => ((i + (lod === 2 ? 0.5 : 0)) / n) * Math.PI * 2;
  const ring = (f: (a: number) => Vec3): Vec3[] => Array.from({ length: n }, (_, i) => f(angle(i)));
  // Far away two rings above the brim: with one the hat was an upturned bucket, with the first of them
  // low and the second narrow it was a cone.
  const ups =
    lod === 2
      ? FAR_UPS
      : Array.from({ length: SEG(lod, 5, 3, 1) }, (_, j) => (0.92 * (j + 1)) / SEG(lod, 5, 3, 1));
  return loft({
    rings: [
      ...(lod < 2 ? [ring((a) => dome(a, 0, -0.014))] : []),
      ring((a) => brim(a, 1, -0.006)),
      ...(lod < 2 ? [ring((a) => brim(a, 0.98, 0.004))] : []),
      ...(lod < 2 ? [ring((a) => brim(a, 0.06, 0.012))] : []),
      ...ups.map((up) => ring((a) => (lod === 2 ? farDome(a, up) : dome(a, up)))),
    ],
    color: TEAM,
    capEnd: true,
  });
}

/** The ridge pressed along the hat's midline. */
export const hatRidge = (lod: Lod): Mesh => {
  const n = SEG(lod, 8, 5, 3);
  const at = Array.from({ length: n + 1 }, (_, i) => 0.32 + (2.5 * i) / n);
  return loft({
    rings: at.map((th): Vec3[] => {
      const fore = th < Math.PI / 2;
      const up = fore ? th / (Math.PI / 2) : 2 - th / (Math.PI / 2);
      const p = dome(fore ? 0 : Math.PI, up, 0.009);
      const q = dome(fore ? 0 : Math.PI, up, -0.01);
      return [
        [q[0], 0.018, q[2]],
        [p[0], 0.011, p[2]],
        [p[0], -0.011, p[2]],
        [q[0], -0.018, q[2]],
      ];
    }),
    color: teamShade(0.62),
    capStart: true,
    capEnd: true,
  });
};

/** Goggles pushed up on the front of the hat, their strap round it. */
export function goggles(lod: Lod): { lenses: Mesh; frame: Mesh } {
  const cup = (r: number, length: number, off: number, color: Vec3): Mesh => {
    const p = dome(0.36, 0.3, off);
    return place(cylinder({ radius: r, length, segments: SEG(lod, 12, 8, 4), axis: 'x', color }), {
      at: p,
      yaw: 0.3,
      pitch: -0.42,
    });
  };
  const both = (m: Mesh): Mesh => merge([m, mirrorY(m)]);
  const strapN = SEG(lod, 18, 10, 6);
  const strapAt = (up: number, out: number): Vec3[] =>
    Array.from({ length: strapN }, (_, i) => dome((i / strapN) * Math.PI * 2, up, out));
  return {
    lenses: both(cup(0.0255, 0.03, 0.013, GLOW)),
    frame: merge([
      both(cup(0.032, 0.028, 0.006, IRON)),
      loft({
        rings: [
          strapAt(0.21, -0.004),
          strapAt(0.21, 0.005),
          strapAt(0.34, 0.005),
          strapAt(0.34, -0.004),
        ],
        color: LEATHER,
      }),
    ]),
  };
}

/** Far away: the goggles are one lit bar on the flat over the brim that faces front, `k` 0 at the
 *  brim's edge … 1 at the ring above it, a few millimetres proud. */
export function farGoggles(): Mesh {
  const [low, high] = [brim(Math.PI / 6, 1, -0.006), farDome(Math.PI / 6, FAR_UPS[0])];
  const at = (y: number, k: number): Vec3 => [
    low[0] + (high[0] - low[0]) * k + 0.002,
    y,
    low[2] + (high[2] - low[2]) * k + 0.002,
  ];
  return planar({
    points: [at(-0.048, 0.42), at(0.048, 0.42), at(0.044, 1), at(-0.044, 1)],
    color: GLOW,
  });
}

/** Far away: the moustache alone. */
export const farFace = (): Mesh =>
  panel({
    lod: 2,
    on: headOn(2),
    from: headAlong(2, -0.078),
    to: headAlong(2, -0.04),
    half: [0.62, 0.5],
    // On the flat of the far face, which lies inside the round the panel is laid on.
    lift: -0.007,
    rows: 1,
    cols: 1,
    color: HAIR,
  });

/** Everything of the face the shared head leaves to its owner (LOD0; ears and moustache to LOD1). */
export function features(lod: Lod): Mesh {
  const on = headOn(lod);
  const patch = (
    z0: number,
    z1: number,
    centre: number,
    half: number | readonly [number, number],
    lift: number,
    color: Vec3,
    dome = 0,
    [rows, cols]: readonly [number, number] = [1, 2],
    under = on,
  ): Mesh =>
    panel({
      lod,
      on: under,
      from: headAlong(lod, z0),
      to: headAlong(lod, z1),
      half: typeof half === 'number' ? [half, half * 0.9] : half,
      centre,
      lift,
      dome,
      rows,
      cols,
      color,
    });
  const ear = ((): Mesh => {
    const s = spotOn(on, headAlong(lod, -0.014), 1.68, 0.002);
    return ellipsoid(lod === 0 ? 1 : 2, s.at, [0.02, 0.011, 0.033], SKIN);
  })();
  const both = (m: Mesh): Mesh => merge([m, mirrorY(m)]);
  const parts = [
    both(ear),
    // The moustache hangs over the lip; cropped hair from temple to temple under the hat.
    patch(-0.072, -0.043, 0, [0.62, 0.3], 0.005, HAIR, 0.016, [2, 4]),
    patch(-0.06, 0.06, Math.PI, 1.42, 0.007, HAIR, 0, [2, SEG(lod, 8, 5, 2)], {
      ...on,
      flat: headBack(lod),
    }),
  ];
  if (lod === 0)
    parts.push(
      both(patch(0.001, 0.012, 0.4, 0.13, -0.004, EYE_WHITE)),
      both(patch(0.001, 0.0125, 0.385, 0.07, -0.002, IRIS)),
      both(patch(0.022, 0.032, 0.42, 0.24, 0.007, HAIR)),
    );
  return merge(parts);
}

/** Chin strap from the hat's band to under the jaw. */
export const chinStrap = (): Mesh => {
  const a = dome(1.35, 0, -0.004);
  const chin: Vec3 = [HEAD[0] + 0.045, 0.02, HEAD[2] - 0.137];
  const s = tube(1, a, chin, 0.0045, 0.0045, LEATHER);
  return merge([s, mirrorY(s)]);
};
