// The litter basket's sheet metal: its published sizes, the perforated skin (cutout, whole rows of
// holes) and one flat strap. bin.ts assembles them.

import {
  dmath,
  type Mesh,
  MeshBuilder,
  mappedOnto,
  merge,
  planar,
  stripRect,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { IN } from './inches.ts';
import { ENAMEL, GREEN, HOLE, PERF_BAND, PERFORATED } from './materials.ts';
import { bandOf, INSET } from './turned.ts';

export const BIN = {
  height: 29 * IN,
  top: 11 * IN,
  bottom: 8.75 * IN,
  band: 4 * IN,
  hoop: 10.5 * IN,
} as const;
export const STRAPS = 12;
const STRAP_W = 1.125 * IN;
export const STRAP_T = 0.1875 * IN;
/** The band is the drum's own top hoop: it stands inside the straps. */
export const BAND_R = 10.55 * IN;
export const BAND_Z = BIN.height - BIN.band;
/** The drum's skin under the straps, foot to band. */
export const SKIN: readonly [Vec2, Vec2] = [
  [BIN.bottom - STRAP_T, 0.02],
  [BAND_R - 0.004, BAND_Z],
];
export const skinR = (z: number): number =>
  SKIN[0][0] + ((SKIN[1][0] - SKIN[0][0]) * (z - SKIN[0][1])) / (SKIN[1][1] - SKIN[0][1]);

/** The perforated skin: whole bands of the strip stacked so the rows of holes run on unbroken. */
export function skin(segments: number, stack: number): Mesh {
  const r = stripRect(PERFORATED);
  const high = SKIN[1][1] - SKIN[0][1];
  const bands = Math.max(1, Math.round(high / PERF_BAND / stack));
  const mb = new MeshBuilder();
  const mean = (SKIN[0][0] + SKIN[1][0]) / 2;
  // A whole number of holes round the drum, so the seam falls between two of them.
  const holes = Math.round((Math.PI * 2 * mean) / HOLE.pitch);
  const girth = (holes * HOLE.pitch) / r.metres;
  const slope = (SKIN[1][0] - SKIN[0][0]) / high;
  const l = dmath.hypot(1, slope);
  for (let b = 0; b < bands; b++) {
    const row = [0, 1].map((e) => {
      const z = SKIN[0][1] + (high * (b + e)) / bands;
      return Array.from({ length: segments + 1 }, (_, s) => {
        const a = ((s % segments) / segments) * Math.PI * 2;
        const [c, q] = [dmath.cos(a), dmath.sin(a)];
        return mb.vertex({
          p: [skinR(z) * c, skinR(z) * q, z],
          n: [c / l, q / l, -slope / l],
          uv: [
            r.u0 + (s / segments) * girth * stack * (r.u1 - r.u0),
            r.v0 + (1 / 8 + (6 / 8) * e) * (r.v1 - r.v0),
          ],
          color: GREEN,
        });
      });
    });
    for (let s = 0; s < segments; s++) {
      const [a, c] = [row[0] ?? [], row[1] ?? []];
      mb.quad(a[s] ?? 0, a[s + 1] ?? 0, c[s + 1] ?? 0, c[s] ?? 0);
    }
  }
  return mappedOnto(mb.build(), PERFORATED);
}

const W = STRAP_W / 2;
/** Section edges of a strap, each with its outward normal: (out, across) from its face's middle. */
const STRAP_FACES: readonly (readonly [Vec2, Vec2, Vec3])[] = [
  [
    [0, -W],
    [0, W],
    [1, 0, 0],
  ],
  [
    [0, W],
    [-STRAP_T, W],
    [0, 1, 0],
  ],
  [
    [-STRAP_T, -W],
    [0, -W],
    [0, -1, 0],
  ],
  [
    [-STRAP_T, W],
    [-STRAP_T, -W],
    [-1, 0, 0],
  ],
];
/** Where a strap changes line: off the floor ring, over the hoop, out under the band, and against the
 *  band's lower edge, half a millimetre into it, which it carries: a band of `sides` flats lies nearer
 *  the axis than its circle. */
const bends = (sides: number): readonly Vec2[] => [
  [skinR(0.07) + STRAP_T, 0.07],
  [skinR(BIN.hoop) + STRAP_T, BIN.hoop],
  [skinR(BAND_Z - 0.05) + STRAP_T, BAND_Z - 0.05],
  [BAND_R * dmath.cos(Math.PI / sides) + STRAP_T - 0.0005, BAND_Z - 0.008],
];

/** Axis to the middle of a side of the far drum, for a radius of 1: it has a side for every strap. */
const FLAT = dmath.cos(Math.PI / STRAPS);

/** One flat strap at bearing 0: up the drum, then a kink out and over the band's lower edge. */
export function strap(lod: number): Mesh {
  const line: readonly Vec2[] =
    lod === 2
      ? // Flat on the drum all the way: a far strap is a pale stripe, never a line beside the drum.
        [
          [FLAT * SKIN[0][0] + 0.0004, SKIN[0][1]],
          // Above it the paint is clean: without this row the foot's rust runs up to the band.
          [FLAT * skinR(0.16) + 0.0004, 0.16],
          [FLAT * SKIN[1][0] + 0.0004, BAND_Z],
        ]
      : [
          [BIN.bottom, 0],
          ...(lod === 0 ? bends(36) : bends(18).slice(-1)),
          [BIN.top, BAND_Z + 0.006],
        ];
  const r = stripRect(ENAMEL);
  const mb = new MeshBuilder();
  // Front, two sides and the back, which shows where the strap leans off the drum.
  const faces = STRAP_FACES.slice(0, lod === 2 ? 1 : 4);
  // Outward normal (radial, up) of each straight run, and at each bend the mitre both runs share.
  const out = line.slice(1).map((hi, i): Vec2 => {
    const lo = line[i] ?? hi;
    const len = dmath.hypot(hi[0] - lo[0], hi[1] - lo[1]);
    return [(hi[1] - lo[1]) / len, (lo[0] - hi[0]) / len];
  });
  const mitre = line.map((_, i): Vec2 => {
    const a = out[Math.max(0, i - 1)] ?? [1, 0];
    const b = out[Math.min(out.length - 1, i)] ?? a;
    const k = 1 + a[0] * b[0] + a[1] * b[1];
    return [(a[0] + b[0]) / k, (a[1] + b[1]) / k];
  });
  const v = (q: Vec2): number => 0.3 + ((q[1] + q[0]) / STRAP_W) * 0.18;
  const put = (q: Vec2, i: number, n: Vec3, u: number): number => {
    const [e, m] = [line[i] ?? [0, 0], mitre[i] ?? [1, 0]];
    return mb.vertex({
      p: [e[0] + q[0] * m[0], q[1], e[1] + q[0] * m[1]],
      n,
      uv: [r.u0 + (u / r.metres) * (r.u1 - r.u0), r.v0 + v(q) * (r.v1 - r.v0)],
      color: GREEN,
    });
  };
  let run = 0;
  out.forEach(([nx, nz], i) => {
    const [lo, hi] = [line[i] ?? [0, 0], line[i + 1] ?? [0, 0]];
    const end = run + dmath.hypot(hi[0] - lo[0], hi[1] - lo[1]);
    for (const [a, b, n] of faces) {
      const nrm: Vec3 = [n[0] * nx, n[1], n[0] * nz];
      mb.quad(
        put(a, i, nrm, run),
        put(b, i, nrm, run),
        put(b, i + 1, nrm, end),
        put(a, i + 1, nrm, end),
      );
    }
    run = end;
  });
  // The sawn top end, which stands free of the band.
  if (lod < 2) {
    const [top, up]: [number, Vec3] = [line.length - 1, [0, 0, 1]];
    const corners: readonly Vec2[] = [
      [0, -W],
      [0, W],
      [-STRAP_T, W],
      [-STRAP_T, -W],
    ];
    const [a = 0, b = 0, c = 0, e = 0] = corners.map((q) => put(q, top, up, run));
    mb.quad(a, b, c, e);
  }
  return mappedOnto(mb.build(), ENAMEL);
}

/**
 * The floor plate as a net of `rows` by `columns`, `r` wide at `z`: rust needs corners of its own to lie in
 * patches. A fan from the middle drew it in slices of a pie.
 */
export function floorNet(r: number, z: number, rows: number, columns: number): Mesh {
  const rect = stripRect(ENAMEL);
  const mb = new MeshBuilder();
  // Rows closer together towards the ends, where the rim turns away fastest.
  const ys = Array.from({ length: rows + 1 }, (_, i) => -r * dmath.cos((Math.PI * i) / rows));
  // The strip's one band folds back wherever the next row would leave it.
  const band = bandOf(ENAMEL);
  let [v, way] = [0, 1];
  const ids = ys.map((y, i) => {
    const step = i > 0 ? (y - (ys[i - 1] ?? y)) / band : 0;
    if (v + way * step > 1 || v + way * step < 0) way = -way;
    v = Math.min(1, Math.max(0, v + way * step));
    const half = Math.sqrt(Math.max(0, r * r - y * y));
    return Array.from({ length: columns + 1 }, (_, k) => {
      const x = half * ((2 * k) / columns - 1);
      return mb.vertex({
        p: [x, y, z],
        n: [0, 0, 1],
        uv: [
          rect.u0 + ((x + r) / rect.metres) * (rect.u1 - rect.u0),
          rect.v0 + (INSET + (1 - 2 * INSET) * v) * (rect.v1 - rect.v0),
        ],
        color: GREEN,
      });
    });
  });
  for (let i = 0; i < rows; i++)
    for (let k = 0; k < columns; k++) {
      const [a = 0, b = 0] = [ids[i]?.[k], ids[i]?.[k + 1]];
      const [c = 0, d = 0] = [ids[i + 1]?.[k + 1], ids[i + 1]?.[k]];
      // The first and the last row are one point.
      if (i > 0) mb.tri(a, b, c);
      if (i < rows - 1) mb.tri(a, c, d);
    }
  return mappedOnto(mb.build(), ENAMEL);
}

/** Middle of a gap to either side of a far strap, and half its width, radians. */
const GAP = { off: (9.4 * Math.PI) / 180, half: (2.5 * Math.PI) / 180 } as const;

/** The far drum's holes: one see-through in five near by, from afar a dark gap to either side of the strap
 *  at bearing 0, flat on the drum's side. */
export function gaps(color: Vec3): Mesh {
  const [low, high] = [0.05, BAND_Z - 0.02];
  return merge(
    [-1, 1].map((side) =>
      planar({
        points: (
          [
            [-1, low],
            [1, low],
            [1, high],
            [-1, high],
          ] as const
        ).map(([k, z]): Vec3 => {
          const out = FLAT * skinR(z);
          return [out + 0.0004, out * dmath.tan(side * GAP.off + k * GAP.half), z];
        }),
        color,
        strip: ENAMEL,
      }),
    ),
  );
}
