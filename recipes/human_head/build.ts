// Human bust assembly: the shared dressed bust (../_lib/bust/draped.ts) with the human spec, card
// hair and beard (hair.ts) and outfit (outfit.ts). The skin parts (`head`, `bust`: pore strip, `skin`
// finish) end a finger under the neckline; everything worn is one `clothes` part under the same
// `face` node, so it breathes with the chest. Parts: `head`, `bust` (split under the collar),
// `clothes`, `brows`, `hair`, `eye_l` / `eye_r`, `plinth`. LOD2 keeps the orbit, brow and cheekbones
// as masses its face box holds, the mouth and brows inked on its mesh, and the garments' colours.

import { type BuildContext, hex } from '@developerz.ai/ts23d';
import type { BustRecipe } from '../_lib/bust/bust.ts';
import { browPart, buildDraped } from '../_lib/bust/draped.ts';
import { structureEdits } from '../_lib/bust/face-forms.ts';
import { mix } from '../_lib/bust/hair.ts';
import { neckEdits } from '../_lib/bust/human/neck.ts';
import { C, CHARACTER, EAR, EYE, L, SK, SPEC, STRUCTURE } from '../_lib/bust/human/spec.ts';
import { creaseOn } from '../_lib/bust/kit.ts';
import { lipLine } from '../_lib/bust/lip-line.ts';
import { armCut } from '../_lib/bust/torso.ts';
import { cardHair } from '../_lib/face/hair-cards.ts';
import { HERO_FORMS } from '../_lib/face/planes.ts';
import type { Character } from '../_lib/face/spec.ts';
import { beardline, hairBaseEdits, hairline, humanCardHair } from './hair.ts';
import { HERO_OUTFIT } from './outfit.ts';
import { bodyEdits, TORSO } from './torso.ts';

/** The scalp paint: a third of the way root → tip, in shade. */
export const SCALP = mix(mix(C.hairRoot, C.hairTip, 0.35), [0, 0, 0], 0.25);

/** The shared hero, his shoulders ×0.92 of the base's (the shared spec's ×1.1 stood wider than
 *  the torso under them). */
const HERO: Character = {
  ...CHARACTER,
  race: { ...CHARACTER.race, body: { ...CHARACTER.race.body, shoulders: 0.92 } },
};

/** A pale scar: an old cut through the left brow's tail and down onto the cheekbone. */
const SCAR = hex('#e6b8a4');
export function scarLine(): Array<[number, number, number]> {
  const b = SK.exocanthion;
  return [
    [b[0] + 0.012, Math.abs(b[1]) - 0.004, b[2] + 0.03],
    [b[0] + 0.01, Math.abs(b[1]) + 0.002, b[2] + 0.008],
    [b[0] + 0.008, Math.abs(b[1]) + 0.004, b[2] - 0.022],
  ];
}

/** The dressed hero as one sculpt: what the proportion and cloth checks measure and the hair
 *  falls round. */
export const HUMAN_BUST: BustRecipe = {
  spec: SPEC,
  skull: HERO,
  // The lid fold and the nasolabial fold a fifth deeper than the shared hero's (they read flat).
  forms: { ...HERO_FORMS, lines: 1.2 },
  // Skin zones that read at arm's length: a man who lives outdoors, sun on the nose, cheekbones
  // and ears, a paler forehead under the hair, shaded sockets. (No shaven-beard shadow zone: under
  // the full beard it showed above it as a grey band along the cheek, D523.)
  zones: {
    lips: C.lips,
    flush: hex('#c97a5c'),
    socket: hex('#b07c66'),
    // The painted brow is the skin under the brow cards: a soft brown, not a strip.
    brows: hex('#8a5a40'),
    ridge: true,
    forehead: hex('#dcaa80'),
    lashes: hex('#2a1810'),
  },
  l: L,
  eye: EYE,
  ear: EAR,
  torso: TORSO,
  saw: armCut(L, TORSO),
  tone: { skin: C.skin, warm: C.warm, cool: C.cool, cavity: C.cavity },
  // An 7 mm curvature stencil: the skull's mesh field rings in 4 mm (blotchy painted crevices).
  paint: { stencil: 0.007, speckle: 0.16 },
  // Hair-coloured scalp and chin under the cards (D57): a shaded mid-brown, so a gap between
  // locks reads as hair in shadow, not a hole; the beard's cheek line fades over 1 cm into the
  // stubble strip's cut hairs (a 1.8 cm paint fade was a muddy grey band, D523).
  scalp: [
    { line: hairline, color: SCALP },
    { line: beardline, color: SCALP, soft: 0.01 },
  ],
  stubble: beardline,
  plinth: { radius: 0.13, color: C.plinth },
  // (The head a little coarser than the bare-headed busts': hair and beard cover half of it.)
  cells: { head: [0.0066, 0.011, 0.028], bust: [0.012, 0.013, 0.03] },
  // Sun freckles over the bridge and cheekbones above the beard (D520).
  complexion: { freckles: 0.35 },
  pores: true,
  dryLips: true,
  finish: 'skin',
  body: () => bodyEdits(),
  features: (stage, skin, lod) => [
    // The bones and the lids over the soft base (D570–D572).
    ...structureEdits(SK, EYE, SPEC.H, skin, STRUCTURE, lod),
    // A man's neck: 118 mm across, sloping into the shoulders (D575).
    ...neckEdits(SK, SPEC.H, skin, { side: 0.008, traps: 0.012 }),
    lipLine(SK, SPEC.H, mix(C.lips, C.cavity, 0.75)),
    ...(stage >= 4
      ? [
          creaseOn(skin, scarLine(), 0.0024, 0.0012, {
            blend: 0.002,
            color: SCAR,
            mirror: false,
            tips: 0.3,
          }),
        ]
      : []),
  ],
  // The far LOD's orbit, brow shelf and cheekbones, as masses its face box holds (D614): the
  // shelf 2.8 mm and the orbit ×1.3, a fifth bolder than LOD0's so the 1.4 cm cell keeps them
  // (at LOD0's own values the far brow cards stood 32 mm off the melted ridge), and without the
  // lateral rim's plane: at that cell the cut opened the orbit's side and the ball showed
  // through beside the eye as a loose shard.
  far: (skin) =>
    structureEdits(SK, EYE, SPEC.H, skin, { ...STRUCTURE, brow: 0.012, depth: 1.3, rim: 0 }, 2),
  hair: hairBaseEdits,
  outfit: () => [],
};

export function buildHuman(ctx: BuildContext): void {
  // (The far beard has no cards over its paint: a shade darker, as the locks are in their gaps.)
  const far = { line: beardline, color: mix(SCALP, [0, 0, 0], 0.35), soft: 0.01 };
  const built = ctx.lod === 2 ? { scalp: [{ line: hairline, color: SCALP }, far] } : {};
  buildDraped(ctx, HUMAN_BUST, {
    outfit: HERO_OUTFIT,
    body: bodyEdits,
    built,
    farNeck: 0.012,
  });
  browPart(ctx, HUMAN_BUST, SK, mix(mix(C.hairRoot, C.hairTip, 0.12), C.cavity, 0.1));
  cardHair(ctx, humanCardHair(HUMAN_BUST, ctx.lod), 'hair', { far: false });
}
