// What a swinging body holds (clashes gate). A sway's sweep is known by its skin (clash-sector.ts),
// and what stands deep in the body turns within it: the skin never comes there. So the samples are
// asked at rest too, whether they lie in the moving body.

import type { Bounds, CompiledAsset, Mesh } from '../core/index.ts';
import { assetShells, type Shell } from './connections-shells.ts';
import { meshBounds, solidIndex, triangleGrid } from './geometry-cache.ts';
import { bodyOf, senseOf } from './shell-sense.ts';
import { CLASH_EPS } from './types.ts';

/** The point lies in the box, `deep` from its faces or more. */
const boxed = ({ min, max }: Bounds, deep: number, x: number, y: number, z: number) =>
  x > min[0] + deep &&
  x < max[0] - deep &&
  y > min[1] + deep &&
  y < max[1] - deep &&
  z > min[2] + deep &&
  z < max[2] - deep;

/** The box `b`, its sides moved in by `deep` (out when negative), is still one and meets `at`. */
const meet = (b: Bounds, at: Bounds, deep: number): boolean =>
  [0, 1, 2].every((k) => {
    const [lo, hi] = [(b.min[k] ?? 0) + deep, (b.max[k] ?? 0) - deep];
    return lo <= hi && lo <= (at.max[k] ?? 0) && hi >= (at.min[k] ?? 0);
  });

/** Box `a` is round box `b`, or a length of what is: a hollow may run on into the next body. A bar
 *  through the hollow is longer than it, and that one way only. */
const round = (a: Bounds, b: Bounds): boolean =>
  [0, 1, 2].filter(
    (k) =>
      (a.min[k] ?? 0) <= (b.min[k] ?? 0) + CLASH_EPS &&
      (a.max[k] ?? 0) >= (b.max[k] ?? 0) - CLASH_EPS,
  ).length >= 2;

/** What the `moving` parts hold of a part that stands still: tells whether a point of it lies in
 *  their bodies as they stand, farther than CLASH_EPS from the skin. A closed body turned inside
 *  out is a hollow; an open one has no inside. Undefined when none is thick enough beside it. */
export function heldBy(
  asset: CompiledAsset,
  moving: ReadonlySet<string>,
): (still: Mesh) => ((x: number, y: number, z: number) => boolean) | undefined {
  const shells = assetShells(asset).filter((s) => moving.has(s.part));
  const known = new Map<Shell, Shell | undefined>();
  const body = (s: Shell): Shell[] => {
    if (!known.has(s)) known.set(s, bodyOf(s));
    return [known.get(s) ?? []].flat();
  };
  const senses = new Map<Shell, number>();
  const senseFor = (s: Shell): number => {
    const known = senses.get(s) ?? senseOf(s);
    senses.set(s, known);
    return known;
  };
  return (still) => {
    const at = meshBounds(still);
    // What is deep in a body is deep in its box: bolts and plates are never asked.
    const thick = shells.filter((s) => meet(s.bounds, at, CLASH_EPS)).flatMap(body);
    if (thick.length === 0) return undefined;
    const near = shells.filter((s) => meet(s.bounds, at, -CLASH_EPS)).flatMap(body);
    return (x, y, z) => {
      const inside = (s: Shell): boolean => solidIndex(s.mesh).insideAt(x, y, z);
      const clear = (s: Shell): boolean =>
        triangleGrid(s.mesh).nearest([x, y, z], CLASH_EPS) === Infinity;
      // A hollow is cut out of the body round it, and takes nothing from a core or bar in it.
      const cut = (body: Shell): boolean =>
        near.some(
          (s) =>
            s.volume < body.volume &&
            round(body.bounds, s.bounds) &&
            boxed(s.bounds, -CLASH_EPS, x, y, z) &&
            senseFor(s) < 0 &&
            (inside(s) || !clear(s)),
        );
      // Deep in one body is enough: the skin of another that is sunk into it is no surface.
      return thick.some(
        (s) =>
          boxed(s.bounds, CLASH_EPS, x, y, z) &&
          inside(s) &&
          senseFor(s) > 0 &&
          clear(s) &&
          !cut(s),
      );
    };
  };
}
