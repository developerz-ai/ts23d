// What the bear's maps and chest get after the import (_lib/creature/hybrid/): the Blender paint
// step (wear.ts) left four claw scars as flat mauve bands that read as tape, and the generator
// hung a ragged fold with bald orange skin between the forelegs that reads as a torn flap. The
// scars come out, the fold is smoothed into a full chest, and long hair is laid over its bare
// skin.

import type { ChainedModel, Mesh, Vec3 } from '@developerz.ai/ts23d';
import { fur } from '../_lib/creature/hybrid/fur.ts';
import { across, heal } from '../_lib/creature/hybrid/heal.ts';
import { sstep, strokeAt, strokesBox } from '../_lib/creature/hybrid/noise.ts';
import { ink, type Maps, mended } from '../_lib/creature/hybrid/paint.ts';
import { bonesOf, type Cut, type RestBone } from '../_lib/creature/hybrid/rest.ts';
import { smoothMesh } from '../_lib/creature/hybrid/smooth.ts';
import { type Box, boxed } from '../_lib/creature/hybrid/surface.ts';
import { bearCuts } from './wear.ts';

export function mendBear(built: ChainedModel): ChainedModel {
  if (!built.rig) return built;
  const [h, bone] = [built.rig.height, bonesOf(built.rig)];
  const model = mended(
    built.model,
    (maps) => {
      const cuts = bearCuts(bone, h);
      unscar(maps, cuts.slice(0, 3), -1, 0.45, across([0.86, 0, 0.5], [-0.14, 0.14], h), h);
      unscar(maps, cuts.slice(3), 1, 0.6, across([0.55, 0, -0.83], [0.12, -0.12], h), h);
      const hair = { lock: 0.02 * h, length: 0.15 * h, depth: 0.6 };
      fur(maps, {
        ...hair,
        where: brisket(bone, h, 0.2),
        within: brisketBox(bone, h),
        flow: [-0.3, 0, -1],
        seed: 71,
        tint: { to: ink('#5a4632'), amount: 0.55 },
      });
    },
    (mesh: Mesh) => smoothMesh(mesh, { where: brisket(bone, h, 0), radius: 0.07 * h }),
  );
  return { ...built, model };
}

/** The ragged fold that hangs from the chest between the forelegs, and the bald orange skin the
 *  generator left on it. `deep`: how far below the line of the neck it starts, in heights. */
export function brisket(
  bone: (name: string) => RestBone,
  h: number,
  deep: number,
): (p: Vec3) => number {
  const [shoulder, neck, head] = [bone('fore_r_0').head, bone('neck_0').head, bone('head').head];
  const rise = (head[2] - neck[2]) / (head[0] - neck[0]);
  return (p) =>
    sstep(0.02 * h, 0.12 * h, p[0] - shoulder[0]) *
    sstep(0.34 * h, 0.46 * h, p[2]) *
    sstep(deep * h, (deep + 0.1) * h, neck[2] + rise * (p[0] - neck[0]) - p[2]) *
    (1 - sstep(-0.02 * h, 0.05 * h, p[0] - head[0]));
}

/** The box that holds all of `brisket`, however deep it starts. */
export function brisketBox(bone: (name: string) => RestBone, h: number): Box {
  const [shoulder, head] = [bone('fore_r_0').head, bone('head').head];
  return boxed({
    x: [shoulder[0] + 0.02 * h, head[0] + 0.05 * h],
    z: [0.34 * h, Number.POSITIVE_INFINITY],
  });
}

/** The lip divides back out (`dark` is what it was multiplied by); the skin takes a coat near by. */
function unscar(
  maps: Maps,
  cuts: readonly Cut[],
  side: 1 | -1,
  dark: number,
  steps: readonly Vec3[],
  h: number,
): void {
  const here = (p: Vec3) => p[1] * side > 0;
  for (const { lip } of cuts)
    maps.dab(
      (p) => (here(p) ? { shade: 1 / (1 - (1 - dark) * strokeAt(lip, p)) } : null),
      strokesBox([lip]),
    );
  const mask = (p: Vec3) =>
    here(p) ? Math.max(...cuts.map((c) => sstep(0, 0.2, strokeAt(c.skin, p, 1.2)))) : 0;
  heal(maps, { mask, within: strokesBox(cuts.map((c) => c.skin)), steps, tone: 0.04 * h });
}
