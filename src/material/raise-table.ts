// The raise (raise.ts) of every built-in strip and cell that has one, written down rather than
// measured each time: a GLB of one version and a shared sheet of the next must agree, so these move
// only with intent. Measured on the house sheet, the brightest texel over all four sizes, by
// `raiseFor(texelRange(…))`; raise-table.test.ts holds every texel under them. Whoever repaints a
// built-in brighter than its raise allows changes the number here and, with it, `SHEET_PREFIX`
// (export/textures.ts), or GLBs written before show the new sheet in the wrong colour.

import type { Raise } from './raise.ts';
import type { BuiltinStripId, CellId } from './strip-ids.ts';

export const RAISES: Readonly<Partial<Record<BuiltinStripId | CellId, Raise>>> = {
  oak: [0.471, 0.2551, 0.1079],
  pine: [0.8234, 0.5385, 0.2695],
  wood_weathered: [0.4009, 0.3714, 0.3183],
  iron_rust: [0.4997, 0.3339, 0.2666],
  iron_cast: [0.2756, 0.2567, 0.2407],
  brass: [1, 0.9024, 0.4874],
  copper: [1, 0.5476, 0.3798],
  rubber: [0.047, 0.047, 0.047],
  canvas: [1, 0.8611, 0.6029],
  leather: [0.3302, 0.1453, 0.0649],
  sand: [0.8666, 0.76, 0.4558],
  soil: [0.2634, 0.1635, 0.0929],
  gravel: [0.4807, 0.4118, 0.3306],
  mud: [0.1036, 0.0629, 0.0324],
  rock_strata: [0.5962, 0.3974, 0.2355],
  cliff: [0.4919, 0.4608, 0.3804],
  moss: [0.2796, 0.4824, 0.0667],
  grass: [0.4308, 0.6716, 0.114],
  ice: [0.7873, 1, 1],
  bark_oak: [0.3398, 0.2604, 0.1886],
  bark_pine: [0.4901, 0.1596, 0.0588],
  leaf_litter: [0.5602, 0.2462, 0.0448],
  cobblestone: [0.3446, 0.2992, 0.2456],
  asphalt: [0.2141, 0.2074, 0.1922],
  water: [0.0436, 0.2466, 0.3602],
  lava: [1, 0.5358, 0.2451],
  foliage_broadleaf: [0.1427, 0.298, 0.0566],
  foliage_maple: [0.1587, 0.3529, 0.0628],
  foliage_maple_autumn: [1, 0.3996, 0.0547],
  foliage_birch: [0.238, 0.4346, 0.079],
  foliage_acacia: [0.1721, 0.2805, 0.0898],
  foliage_palm: [0.4251, 0.7147, 0.1683],
  foliage_spruce: [0.0883, 0.202, 0.0919],
  foliage_willow: [0.3174, 0.4606, 0.1274],
  foliage_reeds: [0.3498, 0.4442, 0.1347],
  foliage_needles: [0.0983, 0.1683, 0.0586],
  foliage_spray: [0.2497, 0.4499, 0.0806],
};
