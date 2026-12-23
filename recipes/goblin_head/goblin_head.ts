// Stylised goblin bust — an original design: the measured human proportions bent goblin (bigger
// vault, eyes ×1.45 and wider set under heavy lids, a long hooked nose, a wide toothy grin, sharp
// small chin, huge notched leaf ears built on human ear anatomy), a worried brow, warts and pale
// wisps of hair; a skinny neck on bony shoulders in a sacking shirt, a hide vest laced through horn
// toggles and a knotted red scarf; a turned plinth. Sculpted by the shared bust library (stages
// block-out → planes → features → lines); dossier: recipes/goblin_head/README.md.

import { defineAsset, headClips } from '@developerz.ai/ts23d';
import { bustEdits } from '../_lib/bust/bust.ts';
import { portrait } from '../_lib/bust/hero.ts';
import { proportionCheck } from '../_lib/face/proportions.ts';
import { skinFinish } from '../_lib/face/skin-strip.ts';
import { buildGoblin, GOBLIN_BUST } from './build.ts';
import { GOBLIN_CREASES } from './creases.ts';
import { GOBLIN_PROPORTIONS, SK } from './spec.ts';

export const goblin_head = defineAsset({
  clips: headClips('face'),
  name: 'goblin_head',
  kind: 'character',
  description:
    'Stylised goblin bust: huge notched leaf ears, long hooked nose, toothy grin, big amber eyes under heavy lids, worried brow, warts, wispy hair, sacking shirt, laced hide vest and knotted red scarf',
  tags: ['character', 'fantasy', 'goblin', 'bust', 'sculpt'],
  license: 'CC0-1.0',
  sources: [
    'recipes/goblin_head/README.md (design dossier: proportions, exaggerations, palette)',
    'docs/research/head-analysis.md (human anchor ratios, Lee Perry-Smith scan, CC BY 3.0)',
  ],
  // Design spec (an invented character): overall size as built; the measure is the eye spacing.
  // Length is nose tip → back of the bust (0.223 m): card hair lies on the skull, where the old
  // sculpted wisps stood 2 cm proud behind it (0.235 m). Height is socle → crown: the wisps lie on the
  // dome too, where they stood 3 cm over it (0.482 m).
  real: {
    length: 0.223,
    width: 0.276,
    height: 0.45,
    measures: [
      {
        label: 'eye spacing (pupil to pupil)',
        value: 0.063,
        axis: 'y',
        between: ['eye_l', 'eye_r'],
        source: 'interpupil 0.331 H (human 0.265 × 1.25) × 0.19 m',
      },
    ],
  },
  // LOD0: the head's skin ≈ 30k (eyes and ears meshed finer), the four garment layers ≈ 17k.
  // Draws: skin, face-node cloth, static fittings, corneas, hair cards.
  // (LOD2 from 2700: its face box holds the sockets, nose and lips, ~400–630 triangles, D551.)
  budget: { triangles: [58000, 14500, 3300], draws: 5 },
  // The cornea's lacquer, and the skin: the pore strip's roughness under a dull olive sheen.
  // A portrait: the bust fills the frame (the default orbit leaves the face a thumbnail).
  hero: portrait(0.482, { fill: 1.4, at: 0.7 }),
  finishes: {
    cornea: { clearcoat: 1, clearcoatRoughness: 0.04 },
    skin: skinFinish('#6c7440'),
  },
  art: { focal: 'head', shape: 'aggressive' },
  // Intended creases (QA `connections` skips them): one small region per sculpted fold, from the
  // geometry that sculpts it (creases.ts) — never an area.
  creases: GOBLIN_CREASES,
  // Measured facial proportions against sourced bands (README "Proportions"), every LOD.
  checks: [
    proportionCheck(
      'goblin_head',
      SK,
      () => bustEdits(GOBLIN_BUST, 2, 1).skin.field,
      GOBLIN_PROPORTIONS,
    ),
  ],
  build(ctx) {
    buildGoblin(ctx);
  },
});
