// For the hybrids' tests: how far a painted scar stands off the skin beside it, on a finished body.

import type { CompiledAsset, Vec3 } from '@developerz.ai/ts23d';
import { strokeAt } from './noise.ts';
import { each, Maps } from './paint.ts';
import type { Cut, RestBone } from './rest.ts';
import type { Box } from './surface.ts';

/** The maps of a finished asset's one textured body. */
export function bodyMaps(asset: Pick<CompiledAsset, 'parts'>): Maps {
  const body = asset.parts.find((p) => p.textures);
  return new Maps({
    lods: body?.mesh ? [body.mesh] : [],
    ...(body?.textures ? { textures: body.textures } : {}),
  });
}

/** Ratio of the redder, lighter side to the other, per channel, the largest: the colour inside
 *  the stroke against the skin just outside its lip. 1 = no trace. NaN when nothing was found. */
export function standsOff(maps: Maps, cut: Cut, where: (p: Vec3) => boolean): number {
  const [inside, beside] = [
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ] as const;
  const [skin, skirt]: [number[], number[]] = [[...inside], [...beside]];
  each(maps.skin, (o, p) => {
    if (!where(p)) return;
    const into =
      strokeAt(cut.skin, p) > 0.5
        ? skin
        : strokeAt(cut.lip, p) === 0 && strokeAt(cut.lip, p, 2) > 0
          ? skirt
          : null;
    if (into) for (const [k, c] of [...maps.colour(o), 1].entries()) into[k] = (into[k] ?? 0) + c;
  });
  const mean = (s: readonly number[], k: number) => (s[k] ?? 0) / (s[3] ?? 0);
  return Math.max(
    ...[0, 1, 2].map((k) => {
      const ratio = mean(skin, k) / mean(skirt, k);
      return ratio < 1 ? 1 / ratio : ratio;
    }),
  );
}

/** Of the places in a 1 m cube on the ground that a patch covers, how many there are and how many
 *  lie outside its box: those would be left bare. */
export function missed(where: (p: Vec3) => number, { lo, hi }: Box): { all: number; out: number } {
  const n = { all: 0, out: 0 };
  for (let i = 0; i <= 50; i++)
    for (let j = 0; j <= 50; j++)
      for (let k = 0; k <= 50; k++) {
        const p: Vec3 = [i / 50 - 0.5, j / 50 - 0.5, k / 50];
        if (!(where(p) > 0)) continue;
        n.all++;
        if (p.some((c, a) => c < (lo[a] ?? 0) || c > (hi[a] ?? 0))) n.out++;
      }
  return n;
}

/** The rest bones the patches are laid out by, on an animal 1 m tall. */
export const standing = (name: string): RestBone => {
  const heads: Record<string, Vec3> = {
    hind_r_0: [-0.4, -0.1, 0.6],
    fore_r_0: [0.1, -0.1, 0.6],
    neck_0: [0.15, 0, 0.8],
    head: [0.4, 0, 1],
  };
  return { head: heads[name] ?? [0, 0, 0], tail: [0, 0, 0] };
};
