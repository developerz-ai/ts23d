// Leafy dogwood twigs on cards, what the lower LODs draw in place of leaves: a spray of one shoot at
// LOD1, a bough of seven at LOD2. Their pictures are put together from the near leaves' own painter, so
// a bush keeps its green when cards take over. (The library's broadleaf twig is painted 1.7 times
// darker than these leaves, and a tint can only darken.)

import { createRng, defineMaterial, dmath, hex, type Rng, type Vec3 } from '@developerz.ai/ts23d';
import { type CellPaint, cellPainter, cellUv, mix, scale, smooth } from '../_lib/surface/cells.ts';
import { add, type Cards, mul } from './cards.ts';
import { LEAF_CELLS, leaf } from './strips.ts';

/** Cells of the strip: the first half sprays, the others boughs. */
const CELLS = 8;
const SPRAYS = CELLS / 2;
const SHOOT = hex('#8f2f2c');
/** What lies past the edge of every leaf, so that filtering pulls no other colour in. */
const LEAFY = mix(hex('#6da342'), hex('#467a31'), 0.5);

/** A line from (x, y) on, `turn` radians off the card's middle line, in metres of the picture. */
interface Line {
  readonly x: number;
  readonly y: number;
  readonly turn: number;
  readonly long: number;
}
interface Picture {
  /** Metres that the cell shows. */
  readonly long: number;
  readonly wide: number;
  readonly shoots: readonly Line[];
  /** From the lowest to the one on top; `kind` is its cell on the leaf strip, `age` how deep a green. */
  readonly leaves: readonly (Line & { readonly kind: number; readonly age: number })[];
}

/** Opposite pairs from `from` of a shoot's length to its end, the last pair young and running on. */
function pairs(rng: Rng, s: Line, count: number, from: number, size: number): Picture['leaves'] {
  const [c, d] = [dmath.cos(s.turn), dmath.sin(s.turn)];
  return Array.from({ length: count * 2 }, (_, i) => {
    const k = Math.floor(i / 2);
    const last = k === count - 1;
    const at = s.long * (from + ((1 - from) * (k + rng.range(0, 0.25))) / Math.max(1, count - 1));
    const off = (last ? 0.62 : 1.1 - 0.06 * k) + rng.range(-0.15, 0.15);
    return {
      x: s.x + c * Math.min(at, s.long),
      y: s.y + d * Math.min(at, s.long),
      turn: s.turn + (i % 2 === 0 ? -off : off),
      // The last pair is young; full-grown, the two ran together into a mitten.
      long: size * rng.range(0.86, 1.06) * (last ? 0.8 : 1),
      kind: last ? 0 : rng.int(1, LEAF_CELLS - 3),
      age: rng.range(0, 1),
    };
  });
}
function spray(rng: Rng): Picture {
  const shoot = { x: 0, y: 0, turn: 0, long: 0.24 };
  return { long: 0.35, wide: 0.26, shoots: [shoot], leaves: pairs(rng, shoot, 4, 0.08, 0.115) };
}
function bough(rng: Rng): Picture {
  const main = { x: 0, y: 0, turn: 0, long: 0.66 };
  const side = Array.from({ length: 6 }, (_, i): Line => {
    const k = Math.floor(i / 2);
    const turn = (0.78 - 0.1 * k + rng.range(-0.1, 0.1)) * (i % 2 === 0 ? 1 : -1);
    return { x: 0.05 + 0.17 * k + rng.range(0, 0.04), y: 0, turn, long: 0.27 - 0.03 * k };
  });
  return {
    long: 0.8,
    // No wider: a row has two dozen texels across, and a leaf needs a few of them.
    wide: 0.6,
    shoots: [main, ...side],
    leaves: [
      ...side.flatMap((s) => pairs(rng, s, 3, 0.34, 0.14)),
      ...pairs(rng, main, 5, 0.2, 0.14),
    ],
  };
}
const PICTURES = Array.from({ length: CELLS }, (_, cell) =>
  (cell < SPRAYS ? spray : bough)(createRng(cell + 1)),
);

const twig: CellPaint = (a, v, _n, cell) => {
  const p = PICTURES[cell] ?? spray(createRng(1));
  const [x, y] = [a * p.long, (v - 0.5) * p.wide];
  /** The point as a line sees it: how far along it and how far off, metres. */
  const on = (s: Line): readonly [number, number] => {
    const [c, d] = [dmath.cos(s.turn), dmath.sin(s.turn)];
    const [dx, dy] = [x - s.x, y - s.y];
    return [dx * c + dy * d, dy * c - dx * d];
  };
  const shoot = Math.max(
    ...p.shoots.map((s) => {
      const [t, b] = on(s);
      return Math.min(0.0035 - Math.abs(b), t, s.long - t) / p.wide;
    }),
  );
  let top = { color: shoot > 0 ? SHOOT : LEAFY, inside: shoot, relief: 0.3, rough: 0.5 };
  for (const s of p.leaves) {
    const [t, b] = on(s);
    const [along, across] = [t / s.long, b / (0.5 * s.long) + 0.5];
    if (along < 0 || along > 1 || across < 0 || across > 1) continue;
    // No grain: stretched along the card, it would streak.
    const one = leaf(along, across, { fine: 0.5, broad: 0, cell: () => s.age }, s.kind);
    const inside = (one.inside * 0.5 * s.long) / p.wide;
    // Leaves lie on the ones before them, and a darker rim tells two apart.
    if (inside > Math.min(0, top.inside))
      top = {
        ...one,
        inside,
        color: scale(one.color, 0.7 + 0.3 * smooth(0, 0.035, inside)),
        // A leaf's sheen on a whole flat card is a grey sheet of sky: these stand for leaves at all angles.
        rough: 0.8,
      };
  }
  return top;
};
export const TWIG = defineMaterial({
  id: 'gc_dogwood_twig',
  row: 5,
  kind: 'flat',
  scaleMetres: 0.26,
  spanMetres: CELLS * 0.35,
  roughness: 0.48,
  paint: cellPainter(CELLS, twig),
  description: 'Leafy red-osier sprays and boughs along U for the lower LODs, alpha cut.',
  sources: ['https://en.wikipedia.org/wiki/Cornus_sericea'],
});

const uv = cellUv(TWIG, CELLS);
const cellOf = (what: 'spray' | 'bough', i: number): number =>
  (i % SPRAYS) + (what === 'bough' ? SPRAYS : 0);

const seats = new Map<number, readonly [number, number]>();
/** Where on the `i`-th bough's card a disc of `radius` (share of the card) has most leaf behind it, as
 *  shares of the card's width and length, 0..1: the place for a head of berries. */
export function seatOf(i: number, radius: number): readonly [number, number] {
  const cell = cellOf('bough', i);
  const known = seats.get(cell);
  if (known) return known;
  const still = { fine: 0, broad: 0, cell: () => 0 };
  let best: readonly [number, number] = [0.5, 0.5];
  let most = -1;
  for (let a = 0; a < 169; a++) {
    const [x, y] = [0.35 + 0.025 * (a % 13), 0.45 + 0.025 * Math.floor(a / 13)];
    let leafy = 0;
    for (let k = 0; k < 40; k++) {
      const r = radius * Math.sqrt((k + 0.5) / 40);
      const [u, v] = [x + r * dmath.cos(k * 2.4), y + r * dmath.sin(k * 2.4)];
      if (twig(v, u, still, cell).inside > 0) leafy++;
    }
    // Of two as good, the one farther out on the bough: a head sits at a shoot's end.
    if (leafy >= most) [most, best] = [leafy, [x, y]];
  }
  seats.set(cell, best);
  return best;
}

/** The `i`-th spray or bough on a card `u` wide, its foot at `root`, growing along `v`. */
export function twigCard(
  c: Cards,
  what: 'spray' | 'bough',
  i: number,
  root: Vec3,
  u: Vec3,
  v: Vec3,
  tint: Vec3,
): void {
  const cell = cellOf(what, i);
  c.quad(add(root, u, -0.5), u, v, (x, y) => uv(cell, y, x), mul(tint, 0.88), tint);
}
