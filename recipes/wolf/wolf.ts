// Grey wolf — an adult Eurasian wolf (Canis lupus lupus) standing relaxed in winter coat, built
// with the `creature` kind from a handful of sourced numbers (README.md: measurements, coat logic,
// photos per view). Everything else — skeleton landmarks, digitigrade legs, allometric limb
// thickness, head with seated eyes and grown ears, coat zones, creases, densities, balance — is
// the kind's job. The spec (the dossier as data) is recipes/_lib/creature/wolf-spec.ts, shared with
// the fox and the bear; the season outdoors is wild.ts.

import { CREATURE_MATERIALS, type CreatureSpec, defineMaterial } from '@developerz.ai/ts23d';
import { brisket } from '../_lib/creature/brisket.ts';
import { limbMarks } from '../_lib/creature/limb-marks.ts';
import { defineWildCreature } from '../_lib/creature/wild.ts';
import { WOLF as FAMILY, WOLF_REAL as REAL } from '../_lib/creature/wolf-spec.ts';
import { WOLF_WILD } from './wild.ts';

/** The family's skeleton, this one with its hocks a hand behind the hips: with the cannons under them
 *  (the 0.04 the fox and the bear stand on) the four legs were four posts, and the wolf stood like a toy.
 *  The forelegs carry 62 % that way, inside a dog's 55–66 %. */
export const WOLF: CreatureSpec = {
  ...FAMILY,
  // The chest just under half the withers deep, coat and all half: at 0.52 the belly left the legs two fifths of
  // the height, where a wolf's are half of it. As broad as before.
  build: { ...FAMILY.build, heel: 0.1, depth: 0.475, width: 0.536 },
};

const marks = limbMarks({ bone: 1.2, hollow: 1, toes: 1.4, waist: 1 });

export { REAL, WOLF_WILD };

// D24: a neutral-albedo fur strip, so the grizzled grey/ochre vertex colour is not muddied.
const FUR = defineMaterial(CREATURE_MATERIALS.fur_neutral);

export const wolf = defineWildCreature(
  {
    name: 'wolf',
    description:
      'Adult grey wolf (Canis lupus lupus) standing relaxed in winter coat: 1.15 m head and body, 0.42 m tail, 0.80 m at the shoulder, 40 kg; built with the creature kind from sourced numbers',
    tags: ['creature', 'animal', 'mammal', 'canid', 'wolf', 'sculpt'],
    license: 'CC0-1.0',
    sources: [
      'https://en.wikipedia.org/wiki/Wolf (length, shoulder height, tail, mass, skull, ears, fur, colour; after Heptner & Naumov 1998, Mech 1970)',
      'Campione & Evans 2012, BMC Biology 10:60 (limb allometry, via the creature kind)',
      'recipes/wolf/README.md (dossier, photos per view)',
    ],
    spec: WOLF,
    // Cells set directly: the default (0.165 × the limb radius, 8.9 mm) spent 74 k triangles on
    // smooth flanks under the cards; 14 mm on the body (13 mm with the split toes took LOD0 to
    // 120 k, D484) and 6.4 mm on the head hold every form
    // and leave the triangles to the coat. The far mesh is finer than the default (× 0.85 and
    // × 0.75): a head of 1 000 triangles keeps its wedge and ears at the switch.
    options: {
      strip: FUR,
      cells: { body: [1.6, 1.07, 0.84], head: [1.3, 1.2, 1] },
      // Elbow point, carpal pad, patella, the hock's point and Achilles cord, split toes: a lean
      // runner's legs show their bones through the short leg coat (1 × read as smooth tubes).
      body: (b, lod) => [
        ...marks(b, lod),
        ...brisket(b, { point: 0.17, elbow: 0.075, heights: [0.68, 0.46] }),
      ],
    },
    // Overall box measured off the posed skeleton (nose → hanging tail, paws → ear tips). Width is
    // the coated width: the README's 0.27 m is the body; winter guard hair (60–70 mm mid-back, up to 110–130 mm on the mane;
    // README coat table) stands ~1 cm proud on each flank, so the outline is ~0.29 m.
    real: {
      length: 1.31,
      width: 0.29,
      height: 0.9,
      tolerance: 0.05,
      mass: REAL.mass,
      massTolerance: 0.25,
    },
    budget: { triangles: [150000, 30000, 4000] },
    art: { focal: 'head', shape: 'friendly', grounded: true },
    // The mud-splashed right side to the lens, low enough to read the profile.
    hero: { azDeg: -52, elDeg: 10 },
  },
  WOLF_WILD,
);
