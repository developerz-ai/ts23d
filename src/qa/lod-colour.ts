// Does an asset keep its colour when an engine switches LODs? A far coat without its cards, a rust
// that is dropped, a leaf card with another cell: each LOD is right on its own, and at the switch
// the whole thing turns grey or pink. Each far LOD is drawn beside LOD0 as an engine shows them from
// afar (lod-colour-raster.ts), averaged over a coarse grid, and compared cell by cell in L*a*b*.
// What counts is the way all cells go together: a stripe that moved darkens one cell and lightens
// the next, and cancels out. So do two parts that go opposite ways, or a small one beside a large:
// a shark whose far fins were half white read 0.1. The part that moves most is given besides, for who
// paints it (lod-colour-parts.ts). `t3d review` warns of the whole, no gate (docs/idea/06-qa.md,
// "Colour across LODs"). Unlit, in the rest pose; the underside is not seen.

import { type CompiledAsset, SHEET_EYES, type Vec3 } from '../core/index.ts';
import type { Lab } from './coherence-colour.ts';
import { CELL, type Cell, type ColourPair, cellsOf, common, pairOf } from './lod-colour-cells.ts';
import { type PartColour, partsOf, type View } from './lod-colour-parts.ts';
import { type Drawn, type Frame, frameOf, type Picture, pictureOf } from './lod-colour-raster.ts';
import { drawnOf } from './lod-colour-tones.ts';

/** From here on `t3d review` warns, in units of L*a*b*. */
export const LOD_COLOUR_WARN = 5;
/** Longer side of LOD0 in the picture, pixels: a cell is a sixteenth of it. */
const SIZE = 128;
/** Pixels of a cell that both LODs must cover for it to count. */
const LEAST = 16;
/** The views from which one sees most of an asset at once: every side but the lower one. */
const EYES = SHEET_EYES.filter((e) => e.label.startsWith('3/4'));

/** How far the colour of a far LOD stands from LOD0's, in the view where it is farthest. */
export interface LodColour {
  readonly lod: number;
  /** L*a*b* units that all of the asset moves together: 0 none, about 5 is seen at the switch. */
  readonly apart: number;
  readonly view: string;
  /** The mean of the whole view. */
  readonly whole: ColourPair;
  /** The region that takes most part in it: an eighth of the picture wide. */
  readonly most: ColourPair & {
    /** The part of the far LOD that fills it. */
    readonly part: string;
    /** A point on it, metres in the asset's frame. */
    readonly at: Vec3;
  };
  /** The part that moves most by itself, in the view where it does; none when no part shows much in
   *  both LODs. Two that go opposite ways leave `apart` at 0: read both numbers. */
  readonly part?: PartColour;
}

/** The block of 2 × 2 cells that goes farthest that way. */
function mostOf(cells: readonly Cell[], way: Lab): readonly Cell[] {
  const at = new Map(cells.map((c) => [`${c.x},${c.y}`, c]));
  const gain = (c: Cell): number =>
    (c.way[0] * way[0] + c.way[1] * way[1] + c.way[2] * way[2]) * c.n;
  let best: readonly Cell[] = [];
  let most = -Infinity;
  for (const { x, y } of cells) {
    const block = [0, CELL].flatMap((u) =>
      [0, CELL].flatMap((v) => at.get(`${x + u},${y + v}`) ?? []),
    );
    const g = block.reduce((s, c) => s + gain(c), 0);
    if (g > most) {
      most = g;
      best = block;
    }
  }
  return best;
}

/** The part that fills the block in the far picture, and the point of it nearest the middle. */
function placeOf(
  block: readonly Cell[],
  parts: readonly Drawn[],
  far: Picture,
  f: Frame,
): { part: string; at: Vec3 } {
  const count = new Map<number, number>();
  const pixels = block.flatMap(({ x, y }) =>
    Array.from({ length: CELL * CELL }, (_, i) => [x + (i % CELL), y + Math.floor(i / CELL)]),
  );
  const of = (x = 0, y = 0): number =>
    x < f.width && y < f.height ? (far.part[y * f.width + x] ?? -1) : -1;
  for (const [x, y] of pixels)
    if (of(x, y) >= 0) count.set(of(x, y), (count.get(of(x, y)) ?? 0) + 1);
  const top = [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
  const [mx, my] = [0, 1].map((k) => pixels.reduce((s, p) => s + (p[k] ?? 0), 0) / pixels.length);
  const off = ([x = 0, y = 0]: readonly number[]): number =>
    (x - (mx ?? 0)) * (x - (mx ?? 0)) + (y - (my ?? 0)) * (y - (my ?? 0));
  const [x = 0, y = 0] =
    pixels.filter(([u, v]) => of(u, v) === top).sort((a, b) => off(a) - off(b))[0] ?? [];
  const [r, u, d] = [
    f.x0 + (x + 0.5) * f.px,
    f.y1 - (y + 0.5) * f.px,
    far.depth[y * f.width + x] ?? 0,
  ];
  const on = (k: 0 | 1 | 2): number => f.right[k] * r + f.up[k] * u + f.ahead[k] * d;
  return { part: parts[top]?.name ?? '', at: [on(0), on(1), on(2)] };
}

/**
 * How far the colour of LOD1 and LOD2 stands from LOD0's, each in its worst view; nothing without
 * LOD0. Print it while colouring a far LOD:
 * @example
 * for (const c of lodColour([0, 1, 2].map((lod) => compile(fox, { lod })))) console.log(c.lod, c.apart, c.whole, c.part);
 */
export function lodColour(lods: readonly CompiledAsset[]): LodColour[] {
  const near = lods.find((a) => a.lod === 0);
  const rest = lods.filter((a) => a.lod !== 0);
  if (!near || rest.length === 0) return [];
  const [base = [], ...others] = drawnOf([near, ...rest]);
  const views = EYES.map((eye) => {
    const frame = frameOf(base, eye, SIZE);
    return { label: eye.label, frame, seen: pictureOf(base, frame) };
  });
  return rest.flatMap((a, i): LodColour[] => {
    const parts = others[i] ?? [];
    const both = views.map(
      (v): View => ({ ...v, near: base, parts, far: pictureOf(parts, v.frame) }),
    );
    const [worst] = both
      .map((v) => {
        const cells = cellsOf(v.seen, v.far, v.frame, LEAST);
        return { ...v, cells, ...common(cells) };
      })
      .sort((p, q) => q.apart - p.apart);
    if (!worst || worst.cells.length === 0) return [];
    const block = mostOf(worst.cells, worst.way);
    const [part] = both.flatMap(partsOf).sort((p, q) => q.apart - p.apart);
    return [
      {
        lod: a.lod,
        apart: worst.apart,
        view: worst.label,
        whole: pairOf(worst.cells),
        most: { ...pairOf(block), ...placeOf(block, parts, worst.far, worst.frame) },
        ...(part ? { part } : {}),
      },
    ];
  });
}

/** What `t3d review` says of the LODs that stand LOD_COLOUR_WARN or more from LOD0. */
export const lodColourWarnings = (
  lods: readonly CompiledAsset[],
): { code: string; message: string; fix: string }[] =>
  lodColour(lods)
    .filter((c) => c.apart >= LOD_COLOUR_WARN)
    .map(({ lod, apart, view, whole, most }) => ({
      code: 'T3D_REVIEW_LOD_COLOUR',
      message: `LOD${lod} changes colour, ${apart.toFixed(1)} from LOD0 in ${view} (warned from ${LOD_COLOUR_WARN}): ${whole.near} turns ${whole.far} over all, most on '${most.part}' at (${most.at.map((v) => v.toFixed(2)).join(', ')}) m, ${most.near} to ${most.far}`,
      fix: `see lods.png. Give '${most.part}' at LOD${lod} the colour LOD0 has from afar, its vertex colour times the mean of its texture: skin takes the colour of the fur or leaves it stands in for, and detail that is dropped leaves its mean behind`,
    }));
