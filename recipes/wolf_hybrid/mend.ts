// What the wolf's maps get after the import (_lib/creature/hybrid/): the Blender paint step
// (wear.ts) left four scars as flat pink bands that read as tape, and the generator drew the chest
// and the flanks' lower half as smooth swirls that light up as wet clay. The scars are taken out
// (under a winter coat a healed scar does not show), hair is laid over the swirls along the way it
// lies on a wolf, and the paws, one smooth shoe each, get the clefts between their toes.

import type { ChainedModel, Vec3 } from '@developerz.ai/ts23d';
import { chest, chestBox, type Fur, fur } from '../_lib/creature/hybrid/fur.ts';
import { across, heal } from '../_lib/creature/hybrid/heal.ts';
import { sstep, strokeAt, strokesBox } from '../_lib/creature/hybrid/noise.ts';
import { each, ink, type Maps, mended } from '../_lib/creature/hybrid/paint.ts';
import { bonesOf, type RestBone } from '../_lib/creature/hybrid/rest.ts';
import { boxed } from '../_lib/creature/hybrid/surface.ts';
import { cutSide, wolfCuts } from './wear.ts';

export function mendWolf(built: ChainedModel): ChainedModel {
  if (!built.rig) return built;
  const [h, bone] = [built.rig.height, bonesOf(built.rig)];
  const model = mended(built.model, (maps) => {
    unscar(maps, bone, h);
    for (const patch of coat(bone, h)) fur(maps, patch);
    for (const leg of ['fore_l', 'fore_r', 'hind_l', 'hind_r']) toes(maps, bone(`${leg}_3`), h);
  });
  return { ...built, model };
}

/** The foremost skin on the midline. */
export function noseOf(maps: Maps, h: number): Vec3 {
  let nose: Vec3 = [Number.NEGATIVE_INFINITY, 0, 0];
  const midline = boxed({ y: [-0.03 * h, 0.03 * h] });
  each(
    maps.skin,
    (_, p) => {
      if (Math.abs(p[1]) < 0.03 * h && p[0] > nose[0]) nose = p;
    },
    midline,
  );
  return nose;
}

/** The four scars out: the lip divided back, the skin healed, on the side each was painted on. */
export function unscar(maps: Maps, bone: (name: string) => RestBone, h: number): void {
  const cuts = wolfCuts(bone, h, noseOf(maps, h));
  // The lip was a plain darkening, so it divides back out; the skin inside it was painted over.
  for (const [k, { lip }] of cuts.entries())
    maps.dab(
      (p) => (p[1] < cutSide(k, h) ? { shade: 1 / (1 - 0.5 * strokeAt(lip, p)) } : null),
      strokesBox([lip]),
    );
  const under = (from: number, to: number) => (p: Vec3) =>
    p[1] < cutSide(from, h)
      ? Math.max(...cuts.slice(from, to).map((c) => sstep(0, 0.2, strokeAt(c.skin, p, 1.25))))
      : 0;
  const round = (from: number, to: number) => strokesBox(cuts.slice(from, to).map((c) => c.skin));
  heal(maps, {
    mask: under(0, 3),
    within: round(0, 3),
    steps: across([0.86, 0, 0.5], [-0.15, 0.15], h),
    tone: 0.03 * h,
  });
  heal(maps, {
    mask: under(3, 4),
    within: round(3, 4),
    steps: [[-0.03 * h, 0, 0]],
    tone: 0.015 * h,
  });
}

/** The chest from under the jaw to the forelegs, the lower half of both flanks, the legs. */
export function coat(bone: (name: string) => RestBone, h: number): Fur[] {
  const [shoulder, hip] = [bone('fore_r_0').head, bone('hind_r_0').head];
  const band = (a: number, b: number, c: number, d: number, v: number) =>
    sstep(a * h, b * h, v) * (1 - sstep(c * h, d * h, v));
  const lock = { lock: 0.016 * h, length: 0.11 * h, depth: 0.5 };
  return [
    {
      ...lock,
      where: chest(bone, h),
      within: chestBox(bone, h),
      flow: [-0.35, 0, -1],
      seed: 71,
      tint: { to: ink('#a79f92'), amount: 0.35 },
    },
    {
      ...lock,
      where: (p) =>
        0.85 *
        band(0.4, 0.5, 0.68, 0.8, p[2]) *
        sstep(0.02 * h, 0.12 * h, p[0] - hip[0]) *
        (1 - sstep(-0.14 * h, -0.02 * h, p[0] - shoulder[0])),
      within: boxed({
        x: [hip[0] + 0.02 * h, shoulder[0] - 0.02 * h],
        z: [0.4 * h, 0.8 * h],
      }),
      flow: [-1, 0, -0.55],
      seed: 83,
    },
    // The legs' short hair, over mud flecks that stood on it like camouflage.
    {
      where: (p) => 0.7 * band(0.13, 0.2, 0.42, 0.52, p[2]),
      within: boxed({ z: [0.13 * h, 0.52 * h] }),
      flow: [-0.15, 0, -1],
      lock: 0.008 * h,
      length: 0.045 * h,
      depth: 0.4,
      seed: 97,
    },
  ];
}

/** Four toes: three clefts from the front of the paw back over its knuckles. */
function toes(maps: Maps, paw: RestBone, h: number): void {
  const reach = 0.09 * h;
  const at = (p: Vec3) =>
    p[2] < 0.075 * h &&
    Math.abs(p[0] - paw.head[0]) < reach &&
    Math.abs(p[1] - paw.head[1]) < reach;
  const [x, y] = paw.head;
  const within = boxed({
    x: [x - reach, x + reach],
    y: [y - reach, y + reach],
    z: [Number.NEGATIVE_INFINITY, 0.075 * h],
  });
  let [front, left, right] = [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY, 1e9];
  each(
    maps.coarse,
    (_, p) => {
      if (!at(p)) return;
      front = Math.max(front, p[0]);
      left = Math.max(left, p[1]);
      right = Math.min(right, p[1]);
    },
    within,
  );
  const width = left - right;
  const cleft = (p: Vec3): number => {
    if (!at(p)) return 0;
    const back = (front - p[0]) / (0.42 * width);
    // The toes fan out a little from the wrist, and the middle pair stands ahead of the outer.
    const across = (p[1] - (left + right) / 2) / (width * (1 - 0.12 * back));
    const off = Math.min(...[-0.25, 0, 0.25].map((k) => Math.abs(across - k))) * width;
    return (1 - sstep(0.12, 1, off / (0.05 * width))) * (1 - sstep(0.7, 1.25, back));
  };
  maps.dab((p) => ({ shade: 1 - 0.6 * cleft(p) }), within);
  maps.emboss(
    (p) => (at(p) ? 1 : 0),
    (p) => -0.05 * width * cleft(p),
    0.0015,
    within,
  );
}
