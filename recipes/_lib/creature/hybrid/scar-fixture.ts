// For the hybrids' tests: how far a painted scar stands off the skin beside it, on a finished body.

import type { CompiledAsset, Vec3 } from '@developerz.ai/ts23d';
import { strokeAt } from './noise.ts';
import { each, Maps } from './paint.ts';
import type { Cut } from './rest.ts';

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
