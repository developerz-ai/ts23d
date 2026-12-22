// The tiger's coat on the far mesh: a hundred pointed locks (far-locks.ts) where its long winter hair
// stands in the outline. The stripes are far-stripes.ts.

import {
  CREATURE_MATERIALS,
  defineMaterial,
  dmath,
  type Mesh,
  type Rng,
  strandCells,
  type Vec3,
} from '@developerz.ai/ts23d';
import { farOutline } from '../_lib/creature/far-locks.ts';
import { smooth } from '../_lib/creature/wild-paint.ts';
import { type GroomLayer, groom } from '../_lib/creature/wild-parts.ts';
import { SK } from './skeleton.ts';

defineMaterial(CREATURE_MATERIALS.fur_clumps);

const dist = (p: Vec3, q: Vec3): number =>
  dmath.hypot(p[0] - q[0], Math.abs(p[1]) - Math.abs(q[1]), p[2] - q[2]);

/** The far coat: locks where a tiger's long hair breaks its outline (throat, chest, belly fringe,
 *  breeches), few and short along the smooth back. */
export function farCoat(
  body: Mesh,
  flow: Float32Array,
  rng: Rng,
  box: { readonly y: number; readonly z: number },
): Mesh | null {
  const outline = farOutline({ height: 0.95, shoulder: SK.fore.shoulder[0], hip: SK.hind.hip[0] });
  const locks: GroomLayer = {
    name: 'far',
    density: (p, n) =>
      125 *
      outline(p, n) *
      smooth(0.12, 0.2, dist(p, SK.tailRoot)) *
      (1 - 0.6 * smooth(0.5, 0.8, n[2])),
    length: (_p, n) => 0.09 - 0.045 * smooth(0.2, 0.7, n[2]),
    width: 0.036,
    lift: 0.32,
    bend: 0.5,
    droop: 0.14,
    roll: 0.4,
    cells: strandCells('fur_clumps', 'fur'),
    tone: [0.86, 1.02],
    sink: 0.005,
    segments: 1,
    pointed: true,
  };
  return groom(body, flow, [locks], rng, box);
}
