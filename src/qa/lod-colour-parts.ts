// The parts of a far LOD by themselves: two that go opposite ways, or a small one beside a large, leave
// the whole where it was (lod-colour.ts). A shark's far fins, half white, stood 19 off and the shark 0.1.
// A number to read, and no warning: a part that lost its number plate or its straps stands as far off as
// one of a wrong colour (docs/idea/06-qa.md, "Colour across LODs").

import { type ColourPair, cellsOf, common, pairOf } from './lod-colour-cells.ts';
import type { Drawn, Frame, Picture } from './lod-colour-raster.ts';

/** A part counts from this share of LOD0's picture on, where both LODs show it. */
const PART_SHARE = 0.02;
/** Pixels of it that a cell must have. */
const LEAST = 8;

export interface PartColour extends ColourPair {
  readonly name: string;
  /** As `LodColour.apart`, of this part alone. */
  readonly apart: number;
  /** The share of LOD0's picture where both LODs show it, 0–1. */
  readonly share: number;
  readonly view: string;
}

/** One view of LOD0 and of a far LOD, and the parts in it. */
export interface View {
  readonly label: string;
  readonly frame: Frame;
  readonly seen: Picture;
  readonly far: Picture;
  readonly near: readonly Drawn[];
  readonly parts: readonly Drawn[];
}

/** Each part of `v` where both LODs show it, compared with itself alone: a thin one that stands a pixel
 *  beside its place is not compared with what is behind it. */
export function partsOf(v: View): PartColour[] {
  const { frame, seen, far } = v;
  const names = v.near.map((p) => p.name);
  const all = seen.part.reduce((n, p) => n + (p >= 0 ? 1 : 0), 0) || 1;
  const wide = new Uint32Array(v.parts.length);
  for (const p of far.part) if (p >= 0) wide[p] = (wide[p] ?? 0) + 1;
  return v.parts.flatMap(({ name }, i): PartColour[] => {
    if ((wide[i] ?? 0) < PART_SHARE * all) return [];
    const itself = (k: number): boolean => far.part[k] === i && names[seen.part[k] ?? -1] === name;
    const cells = cellsOf(seen, far, frame, LEAST, itself);
    const share = cells.reduce((n, c) => n + c.n, 0) / all;
    if (share < PART_SHARE) return [];
    return [{ name, apart: common(cells).apart, share, view: v.label, ...pairOf(cells) }];
  });
}
