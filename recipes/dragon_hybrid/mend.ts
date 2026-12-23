// What the drake's maps and membranes get after the import (_lib/creature/hybrid/): the Blender
// paint step (wear.ts) left tape-pink bands across the flank, the haunch and the neck, and three
// slashes whose plane lies almost along the wing, so they ran over the leather like contour lines.
// All nine come out. The two tears were cut with a sine for a ragged edge, which reads as a saw:
// their rims are drawn out into one rip each.

import type { ChainedModel, Mesh, Vec3 } from '@developerz.ai/ts23d';
import { dmath } from '@developerz.ai/ts23d';
import { heal } from '../_lib/creature/hybrid/heal.ts';
import { sstep, strokeAt, strokesBox } from '../_lib/creature/hybrid/noise.ts';
import { each, type Maps, mended } from '../_lib/creature/hybrid/paint.ts';
import { bonesOf, type Cut } from '../_lib/creature/hybrid/rest.ts';
import { smoothMesh } from '../_lib/creature/hybrid/smooth.ts';
import { boxed } from '../_lib/creature/hybrid/surface.ts';
import { drakeCuts, wingAt } from './wear.ts';

export function mendDrake(built: ChainedModel): ChainedModel {
  if (!built.rig) return built;
  const [h, bone] = [built.rig.height, bonesOf(built.rig)];
  const wing = wingAt(bone, h);
  const model = mended(
    built.model,
    (maps) => {
      const { hide, wing: slashes } = drakeCuts(bone, h, sailCentre(maps, wing));
      const right = (part: (p: Vec3) => number) => (p: Vec3) => (p[1] < 0 ? part(p) : 0);
      const off = 0.1 * h;
      unscar(maps, hide, {
        where: right((p) => 1 - wing(p)),
        steps: [
          [off, 0, 0.75 * off],
          [0, 0, 1.5 * off],
          [-off, 0, 0],
        ],
        // Over the whole lip: divided back out it stands up to twice as bright as the hide beyond it,
        // so it must neither show nor set the tone.
        wider: 2.3,
        tone: 0.04 * h,
      });
      unscar(maps, slashes, {
        where: right(wing),
        // Back along the open membrane first: across it lie the red spars.
        steps: [
          [-1.2 * off, 0, 0],
          [-0.6 * off, 0, -0.6 * off],
          [off, 0, 0],
        ],
        // The slashes graze the leather: their feathered edge is three times as wide as on the hide.
        wider: 1.6,
        tone: 0.05 * h,
      });
    },
    (mesh: Mesh) =>
      smoothMesh(mesh, {
        where: (p) => wing(p) * (1 - sstep(0.4 * h, 0.6 * h, fromTear(p))),
        radius: 0.12 * h,
        rim: true,
      }),
  );
  return { ...built, model };
}

/** Where the Blender program cut the two tears into the trailing edges (steps.ts TEARS; its log in
 *  neural/: "tear -1 at", "tear 1 at"), metres. */
const TEARS: readonly Vec3[] = [
  [-0.498, -0.59, 1.653],
  [-0.554, 0.687, 1.677],
];
const fromTear = (p: Vec3): number =>
  Math.min(...TEARS.map((t) => dmath.hypot(p[0] - t[0], p[1] - t[1], p[2] - t[2])));

/** The middle of the right wing's skin, texel by texel, as the paint step took it. */
export function sailCentre(maps: Maps, wing: (p: Vec3) => number): Vec3 {
  let [x, y, z, n] = [0, 0, 0, 0];
  each(
    maps.skin,
    (_, p) => {
      const w = p[1] < 0 ? wing(p) : 0;
      if (w === 0) return;
      x += p[0] * w;
      y += p[1] * w;
      z += p[2] * w;
      n += w;
    },
    boxed({ y: [Number.NEGATIVE_INFINITY, 0] }),
  );
  return [x / n, y / n, z / n];
}

interface Patch {
  readonly where: (p: Vec3) => number;
  readonly steps: readonly Vec3[];
  /** How far past the painted skin the patch reaches. */
  readonly wider: number;
  readonly tone: number;
}

/** The lip divides back out (it was multiplied by 0.4); the skin inside takes the hide near by. */
function unscar(maps: Maps, cuts: readonly Cut[], o: Patch): void {
  for (const { lip } of cuts)
    maps.dab(
      (p) => {
        const painted = strokeAt(lip, p);
        return painted === 0 ? null : { shade: 1 / (1 - 0.6 * o.where(p) * painted) };
      },
      strokesBox([lip]),
    );
  const within = strokesBox(cuts.map((c) => c.lip));
  heal(maps, { mask: healMask(cuts, o), within, steps: o.steps, tone: o.tone });
}

/** 0..1: how much of a place is healed, by how strongly the cut, its skin or the lip that runs on past
 *  its ends, was painted there: next to nothing at
 *  a hundredth, where hide runs into wing, and all of it from a fifth on. (Healed by the painted
 *  share itself, half a scar would keep a quarter.) */
export const healMask =
  (cuts: readonly Cut[], o: Pick<Patch, 'where' | 'wider'>) =>
  (p: Vec3): number => {
    const painted = Math.max(
      ...cuts.flatMap(({ skin, lip }) => [
        strokeAt(skin, p, o.wider),
        // As wide a band as round the skin: the lip's own half is wider already.
        strokeAt(lip, p, (o.wider * skin.half) / lip.half),
      ]),
    );
    return painted === 0 ? 0 : sstep(0, 0.2, Math.max(0, o.where(p)) * painted);
  };
