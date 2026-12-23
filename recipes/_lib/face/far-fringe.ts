// A full beard from afar. Sculpted at the far cell it was a box with a flat lid (the orc's) or a smooth
// bib with five tentacles (the dwarf's), at twice the triangles. Here it is built: a closed fringe round the
// jaw that lies on the cheek where the beard begins, swells over the jaw, and hangs from the chin in
// uneven points, the middle ones lowest, their ends lighter.

import {
  dmath,
  type Field,
  type Mesh,
  MeshBuilder,
  mappedOnto,
  type Vec3,
} from '@developerz.ai/ts23d';
import { cross, norm, sub } from '../bust/kit.ts';

export interface FarFringe {
  /** The head's skin (≤ 0 inside) and where on it the beard grows (≤ 0). */
  readonly face: Field;
  readonly region: Field;
  /** The upright axis it goes round, ahead of the ears: x, and how far round to each side, radians. */
  readonly axis: number;
  readonly round: number;
  /** Heights of the mouth, where the beard may begin, and of the chin. */
  readonly mouth: number;
  readonly chin: number;
  /** How far it hangs under the jaw, in the middle and at the sides, metres. */
  readonly long: readonly [number, number];
  /** How far down the notches between its points reach, a share of the points' own length. */
  readonly notch: number;
  /** How far it stands off the jaw, in the middle and at the sides, metres. */
  readonly full: readonly [number, number];
  /** Its colour from root (0) to tip (1). */
  readonly tone: (t: number) => Vec3;
  /** Columns round the jaw: every other one is a point. */
  readonly cols: number;
}

/** The colour of its rows, root 0 … tip 1. */
const SHADE = [0.08, 0.16, 0.12, 0.2, 0.6, 0.05] as const;

export function farFringe(o: FarFringe): Mesh {
  /** The skin at height z, straight out from the axis at angle a: metres from the axis. */
  const skin = (a: number, z: number): number => {
    let r = 0.24;
    while (r > 0.02 && o.face([o.axis + r * dmath.cos(a), r * dmath.sin(a), z]) > 0) r -= 0.002;
    return r;
  };
  const rings: Vec3[][] = [];
  for (let i = 0; i <= o.cols; i++) {
    const a = o.round * ((2 * i) / o.cols - 1);
    const at = (r: number, z: number): Vec3 => [o.axis + r * dmath.cos(a), r * dmath.sin(a), z];
    const side = Math.abs(a) / o.round;
    const between = ([mid, end]: readonly [number, number]): number => mid + (end - mid) * side;
    let top = o.mouth;
    while (top > o.chin + 0.02 && o.region(at(skin(a, top), top)) > 0) top -= 0.002;
    // (Under the place the beard begins: where that is low, the rows crossed and stood out as horns.)
    const jaw = Math.min(o.chin + 0.012 + 0.03 * side, top - 0.008);
    const hem = jaw - 0.02;
    const full = between(o.full);
    const low = skin(a, jaw);
    const middle = (top + jaw) / 2;
    rings.push([
      at(skin(a, top) - 0.004, top + 0.004),
      at(skin(a, middle) + full * 0.7, middle),
      at(low + full, jaw),
      at((low + full) * 0.96, hem),
      at((low + full) * (0.92 - 0.1 * side), hem - between(o.long) * (i % 2 ? 1 : o.notch)),
      at(low * 0.62, hem),
    ]);
  }
  const mb = new MeshBuilder();
  const last = SHADE.length - 1;
  const ids = rings.map((ring, i) =>
    ring.map((p, j) => {
      const beside = (k: number): Vec3 => rings[Math.min(o.cols, Math.max(0, k))]?.[j] ?? p;
      const [up, down] = [ring[Math.max(0, j - 1)] ?? p, ring[Math.min(last, j + 1)] ?? p];
      const n = norm(cross(sub(beside(i + 1), beside(i - 1)), sub(up, down)));
      return mb.vertex({ p, n, uv: [0, 0], color: o.tone(SHADE[j] ?? 0) });
    }),
  );
  for (let i = 0; i < o.cols; i++)
    for (let j = 0; j < last; j++) {
      const [a, b] = [ids[i], ids[i + 1]];
      mb.quad(a?.[j + 1] ?? 0, b?.[j + 1] ?? 0, b?.[j] ?? 0, a?.[j] ?? 0);
    }
  return mappedOnto(mb.build(), 'plain');
}
