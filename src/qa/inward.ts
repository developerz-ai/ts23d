// The open half of the `inside-out` gate: a tube, a rib, a casting with an open end has no volume to
// tell its inside from its outside. It is inside out when its faces look towards its own middle and,
// from where they turn their backs, nothing hides them: whoever stands there looks through it.
// A lining looks inward and is right, because the body it lines stands behind it.

import type { CompiledAsset, Vec3 } from '../core/index.ts';
import type { BvhNodes } from './bvh-build.ts';
import { boxMet, boxTree, covered, rayMeets } from './bvh-ray.ts';
import type { Shell } from './connections-shells.ts';
import { probeOf } from './contact-probe.ts';
import { glob } from './inspect.ts';
import { looksInward } from './shell-lean.ts';

/** Share of the skin whose back must be in the open: a quarter. Under that its neighbours hide most
 *  of it (the wall of a hole in a wheel whose rim stands round it). */
const OPEN = 0.25;
/** Two faces this close are the two sides of one card, metres. */
const SKIN = 5e-4;

/** A face of the shell seen from behind: its middle, the way its back looks, its size. */
interface Back {
  readonly p: Vec3;
  readonly out: Vec3;
  readonly size: number;
}

/** The faces of the shell that have a size. */
function backsOf({ mesh: { positions: P } }: Shell): Back[] {
  const out: Back[] = [];
  for (let i = 0; i < P.length; i += 9) {
    const [ax, ay, az] = [P[i] ?? 0, P[i + 1] ?? 0, P[i + 2] ?? 0];
    const [ux, uy, uz] = [(P[i + 3] ?? 0) - ax, (P[i + 4] ?? 0) - ay, (P[i + 5] ?? 0) - az];
    const [vx, vy, vz] = [(P[i + 6] ?? 0) - ax, (P[i + 7] ?? 0) - ay, (P[i + 8] ?? 0) - az];
    const [x, y, z] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const size = Math.sqrt(x * x + y * y + z * z);
    if (size < 1e-12) continue;
    out.push({
      p: [ax + (ux + vx) / 3, ay + (uy + vy) / 3, az + (uz + vz) / 3],
      out: [-x / size, -y / size, -z / size],
      size,
    });
  }
  return out;
}

/** Looking square at its faces from behind, nothing hides a share OPEN of them. `boxes`: a tree over
 *  the bounds of `all`. */
export function showsItsBack(s: Shell, all: readonly Shell[], boxes: BvhNodes): boolean {
  const backs = backsOf(s);
  const area = backs.reduce((sum, b) => sum + b.size, 0);
  // What hid the last face likely hides the next one.
  let last: Shell | undefined;
  const isSeen = ({ p, out }: Back): boolean => {
    const hides = (h: Shell): boolean =>
      rayMeets(h.bounds, p, out, SKIN) && covered(probeOf(h).bvh.nodes, p, out, SKIN);
    if (last && hides(last)) return false;
    const by = boxMet(boxes, p, out, SKIN, (i) => {
      const h = all[i];
      return h !== undefined && hides(h);
    });
    if (by !== undefined) last = all[by];
    return by === undefined;
  };
  // Every face counts, until the rest cannot change the answer.
  let [seen, left] = [0, area];
  for (const back of backs) {
    left -= back.size;
    if (isSeen(back)) seen += back.size;
    if (seen >= OPEN * area) return true;
    if (seen + left < OPEN * area) return false;
  }
  return false;
}

/** The parts whose backs are no fault: cutout sheets are drawn from both sides, and what a recipe
 *  declares `open` is covered in use, by the ground or the next module. For open shells: a closed
 *  one has no side to cover. */
export function excused(asset: CompiledAsset): Set<string> {
  const covered = (asset.gaps ?? []).flatMap((g) => (g.open ? g.parts.map((s) => glob(s)) : []));
  return new Set(
    asset.parts.flatMap(({ name, surface }) =>
      surface === 'cutout' || covered.some((g) => g.test(name)) ? [name] : [],
    ),
  );
}

/** Those of the `open` shells that are drawn inside out, of parts that may not show their backs; any
 *  of `all` may hide them. */
export function inwardOpen(
  asset: CompiledAsset,
  open: readonly Shell[],
  all: readonly Shell[],
): Shell[] {
  const fine = excused(asset);
  const inward = open.filter((s) => !fine.has(s.part) && looksInward(s));
  if (inward.length === 0) return [];
  const boxes = boxTree(all.map((s) => s.bounds));
  return inward.filter((s) => showsItsBack(s, all, boxes));
}
