// Coconut palm (Cocos nucifera), the tall kind of beaches: 20 m to the top of its fronds on a slim,
// bowed, pale grey stem 0.35 m thick, ringed with leaf scars; a crown 9 m across of ~28 pinnate fronds,
// spears upright in the middle, the oldest yellowing below, dead ones hanging; hands of coconuts
// between the frond bases. stem.ts, crown.ts and nuts.ts build the three; every LOD draws one frond
// plan. recipes/palm/README.md.

import {
  type BuildContext,
  defineAsset,
  hex,
  merge,
  type Vec3,
  valueNoise,
} from '@developerz.ai/ts23d';
import { type Floor, floorPatch, groundStrip } from '../_lib/trees/floor.ts';
import { rootedReal } from '../_lib/trees/real.ts';
import { frondCards, leaflets, midribs, planFronds } from './crown.ts';
import { coconuts } from './nuts.ts';
import { axis, FOOT, fibre, type Stem, stem } from './stem.ts';

const SIZE = { height: 20, spread: 9, dbh: 0.35 } as const;
const STEM: Stem = { top: 17.1, dbh: SIZE.dbh, bow: 1.5 };
export const CROWN = { live: 25, dead: 3, length: 4.8 } as const;
/** Coconut hands: how many, husk radius, metres under the bud. */
const NUTS = { bunches: 4, radius: 0.15, below: 0.35 } as const;

/** Coral sand: pale, matt, flecked with shell and dead leaf, damp where the palm shades it. */
const FLOOR: Floor = {
  radius: 3.6,
  sides: [28, 16, 8],
  ground: groundStrip('palm_sand', 4, {
    tones: ['#bdac88', '#cbbb98', '#d6c9aa'],
    bits: { tone: '#b5a27c', share: 0.2 },
    painted: 1.2,
  }),
  mix: [hex('#d2c6b4'), hex('#efe8dc'), hex('#ffffff')],
  rim: hex('#ffffff'),
  wobble: 0.16,
};

export const palm = defineAsset({
  name: 'palm',
  kind: 'vegetation',
  tags: ['vegetation', 'tree', 'palm'],
  description:
    'Coconut palm (Cocos nucifera): slender bowed ringed stem, crown of drooping pinnate fronds, coconuts and dead fronds',
  sources: [
    'https://en.wikipedia.org/wiki/Coconut (up to 30 m; pinnate leaves 4–6 m long)',
    'https://en.wikipedia.org/wiki/Cocos_nucifera',
  ],
  real: rootedReal({ ...SIZE, source: 'recipes/palm/README.md' }),
  // Low, looking up under the frond bases at the coconuts.
  hero: { elDeg: 3 },
  budget: { triangles: [25000, 6000, 400] },
  build(ctx: BuildContext) {
    const lod = ctx.lod;
    const rng = ctx.rng.fork('palm');
    const bud = axis(STEM, STEM.top);
    const fronds = planFronds(bud, CROWN, rng.fork('fronds'));
    ctx.part('roots', stem(STEM, 0, FOOT, lod, rng.fork('foot')));
    ctx.part('trunk', stem(STEM, FOOT, STEM.top, lod, rng.fork('stem')));
    ctx.group('crown', {
      at: bud,
      motion: { kind: 'sway', axis: [1, 0, 0], degrees: 2, hz: 0.4 },
      clearOf: ['trunk', 'roots'],
    });
    const nuts: Vec3 = [0, 0, -NUTS.below];
    if (lod === 2) ctx.part('branches', fibre(STEM, lod, bud), { parent: 'crown' });
    else
      ctx.part(
        'branches',
        merge([
          fibre(STEM, lod, bud),
          midribs(fronds, lod, bud),
          coconuts(nuts, STEM.dbh / 2, NUTS.bunches, NUTS.radius, lod),
        ]),
        { parent: 'crown' },
      );
    ctx.part(
      'leaves',
      lod === 2
        ? frondCards(fronds, bud)
        : lod === 0
          ? leaflets(fronds, 48, 1.3, bud)
          : leaflets(fronds, 18, 2.8, bud),
      {
        parent: 'crown',
        surface: 'cutout',
        connect: { as: 'rest', why: 'leaflets grow from a point on the midrib' },
      },
    );
    const ground = valueNoise(ctx.rng.fork('ground'), { scale: 1.3, octaves: 2 });
    ctx.part('ground', floorPatch(FLOOR, lod, ground));
  },
});
