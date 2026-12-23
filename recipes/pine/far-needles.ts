// The Scots pine's far needles: bushy clumps a third of a pad across, painted end to end along U, alpha
// cut, eight of them standing about in every pad. The sheet's needle cell is hair-thin strokes: an
// engine's box mips average those under the alpha cut, and the crown lost half its needles at the
// distances LOD2 is made for. Here every tuft is a star whose rays taper from touching at its heart to
// nothing at their tips, so its average crosses the cut half-way out: it keeps its area at every mip.

import {
  add,
  defineMaterial,
  dmath,
  type Mesh,
  MeshBuilder,
  mappedOnto,
  normalize,
  type Rng,
  scale,
  sub,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { type CellPaint, cellPainter, cellUv, clamp, mix } from '../_lib/surface/cells.ts';
import { facingSide, leafCard } from '../_lib/trees/cards.ts';
import { type CrownLight, lightAt, type Mass, outward } from '../_lib/trees/crown.ts';

const CLUMPS = 8;
/** Metres a painted clump is wide and tall. */
const [WIDE, TALL] = [1.9, 1.5];
const ASPECT = WIDE / TALL;
const TUFTS = 9;
const RAYS = 13;

/** Linear needle greens: the mean is the sheet's needle cell, so the crown keeps its colour. */
const DEEP: Vec3 = [0.016, 0.032, 0.012];
const LIGHT: Vec3 = [0.08, 0.145, 0.042];

/** 0..1 from two integers. */
const hash = (a: number, b: number): number => {
  let h = Math.imul(a + 3, 0x9e3779b1) ^ Math.imul(b + 5, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0x2c1b3c6d);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

interface Tuft {
  readonly at: Vec2;
  readonly r: number;
  readonly turn: number;
  readonly tone: number;
}

/** The tufts of one clump, clump heights: on shoots fanning up and out from its foot. */
const tufts = (clump: number): Tuft[] =>
  Array.from({ length: TUFTS }, (_, k): Tuft => {
    const lean = ((k + 0.5) / TUFTS - 0.5) * 2.5 + 0.3 * (hash(k, clump) - 0.5);
    const far = 0.2 + 0.36 * ((k * 0.618 + hash(3, clump)) % 1);
    const r = 0.2 + 0.09 * hash(k + 90, clump);
    return {
      at: [
        Math.min(ASPECT - r, Math.max(r, ASPECT / 2 + 1.05 * far * dmath.sin(lean))),
        Math.min(1 - r, Math.max(r, 0.2 + far * dmath.cos(lean))),
      ],
      r,
      turn: hash(k + 130, clump) * 6.28,
      tone: hash(k + 170, clump),
    };
  });
const ALL = Array.from({ length: CLUMPS }, (_, k) => tufts(k));

const clump: CellPaint = (a, v, n, cell) => {
  let [inside, tone, out, gap] = [-1, 0.5, 0, 0];
  for (const t of ALL[cell] ?? []) {
    const [dx, dy] = [a * ASPECT - t.at[0], v - t.at[1]];
    const d = dmath.hypot(dx, dy) / t.r;
    if (d > 1.1) continue;
    const ray = (dmath.atan2(dy, dx) + t.turn) * (RAYS / (2 * Math.PI));
    const c = Math.abs(ray - Math.floor(ray) - 0.5) * 2;
    const pitch = (2 * Math.PI * Math.max(0.12, d) * t.r) / RAYS;
    const e = (1 - d - c) * 0.5 * pitch;
    // A tuft in front hides the one behind: the whole star reads, not the union of all of them.
    if (e > 0 || e > inside) [inside, tone, out, gap] = [e, t.tone, d, c];
  }
  // Each tuft its own shade, needles bright along their middles and dark where they part, the
  // clump lit from above.
  const lit = clamp(0.1 + 0.4 * v + 0.5 * tone + 0.3 * out - 0.45 * gap + 0.12 * n.fine);
  return { color: mix(DEEP, LIGHT, lit), inside, relief: 1 - gap, rough: 0.6 };
};

export const FAR_NEEDLES = defineMaterial({
  id: 'pine_far_needles',
  row: 5,
  kind: 'flat',
  scaleMetres: TALL,
  spanMetres: CLUMPS * WIDE,
  roughness: 0.6,
  paint: cellPainter(CLUMPS, clump),
  description: 'Scots pine needle clumps for the far LOD, alpha cut.',
  sources: ['https://www.inaturalist.org/photos/171073483'],
});

/** The near crown is a tangle whose needles shade each other; a clump of the far one is a flat card. */
const SHADE = 0.56;

/** Clumps standing in one pad. */
const A_PAD = 8;

/** The far crown: clumps scattered through the outer part of every pad, each facing out of the crown. */
export function farNeedles(pads: readonly Mass[], light: CrownLight, rng: Rng, origin: Vec3): Mesh {
  const uv = cellUv(FAR_NEEDLES, CLUMPS);
  const mb = new MeshBuilder();
  pads.forEach((m, k) => {
    const r = rng.fork(`far_${k}`);
    const turn = r.next();
    for (let i = 0; i < A_PAD; i++) {
      // A Fibonacci sphere: even cover, no two clumps on one spot.
      const z = 1 - (2 * (i + 0.5)) / A_PAD;
      const yaw = 2 * Math.PI * ((i * 0.618033988749895 + turn) % 1);
      const ring = Math.sqrt(1 - z * z);
      const c: Vec3 = add(m.c, [
        0.7 * m.r[0] * ring * dmath.cos(yaw),
        0.7 * m.r[1] * ring * dmath.sin(yaw),
        0.55 * m.r[2] * z,
      ]);
      const size = m.r[0] * r.range(1.12, 1.32);
      const facing = outward(pads, light, c);
      const lean: Vec3 = [
        0.45 * ring * dmath.cos(yaw) + r.range(-0.2, 0.2),
        0.45 * ring * dmath.sin(yaw) + r.range(-0.2, 0.2),
        1,
      ];
      const dir = scale(normalize(lean), size);
      const spin = r.range(0, 2 * Math.PI);
      const side = facingSide(dir, facing, [dmath.cos(spin), dmath.sin(spin), 0]);
      const high = scale(lightAt(pads, light, c), SHADE);
      leafCard(mb, {
        uv: (across, along) => uv(k * A_PAD + i, across, along),
        root: sub(sub(c, scale(dir, 0.5)), origin),
        dir,
        side,
        width: size * ASPECT,
        facing,
        low: scale(high, 0.72),
        high,
        flip: r.next() < 0.5,
      });
    }
  });
  return mappedOnto(mb.build(), FAR_NEEDLES);
}
