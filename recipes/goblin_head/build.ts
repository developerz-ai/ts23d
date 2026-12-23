// Goblin bust assembly: the shared dressed bust (../_lib/bust/draped.ts) with the goblin spec,
// features (grin, teeth, worried brow, warts), wispy hair and outfit (outfit.ts). The skin parts
// (`head`, `bust`: pore strip, `skin` finish) end a finger under the neckline; everything worn is one
// `clothes` part under the same `face` node, so it breathes with the chest. Parts: `head`, `bust`
// (split under the scarf), `clothes`, `teeth` (LOD0/1), `brows`, `hair`, `eye_l` / `eye_r`, `plinth`.
// LOD2 keeps the ears (features.ts), the garments in their colours and a few wisps of hair.

import { type BuildContext, hex } from '@developerz.ai/ts23d';
import type { BustRecipe } from '../_lib/bust/bust.ts';
import { browPart, buildDraped } from '../_lib/bust/draped.ts';
import { structureEdits } from '../_lib/bust/face-forms.ts';
import { farEars } from '../_lib/bust/far-ear.ts';
import { mix } from '../_lib/bust/hair.ts';
import { armCut, neckSeam } from '../_lib/bust/torso.ts';
import { cardHair, farStyle } from '../_lib/face/hair-cards.ts';
import { featureEdits, goblinTeeth } from './features.ts';
import { goblinCardHair, hairBaseEdits } from './hair.ts';
import { GOBLIN_OUTFIT } from './outfit.ts';
import { C, CHARACTER, EAR, EYE, GRAFT, L, LT, NECK, SK, SPEC, STRUCTURE, TORSO } from './spec.ts';
import { bodyEdits } from './torso.ts';

const SEAM = neckSeam(LT).field;

/** The dressed goblin as one sculpt: what the proportion and cloth checks measure and the hair
 *  falls round. */
export const GOBLIN_BUST: BustRecipe = {
  spec: SPEC,
  skull: CHARACTER,
  // Gnarled: hard planes, bony brow and cheeks, deep lines, a stringy neck.
  forms: { planes: 1.2, brow: 1.3, cheek: 1.3, jaw: 0.8, neck: 1.2, lines: 1.6, lips: 0.6 },
  // Skin zones that read at arm's length: bruise-brown lips, a flushed nose, cheeks and ears,
  // sallow yellow forehead, cold dark sockets.
  zones: {
    lips: C.lips,
    flush: hex('#b07a48'),
    socket: hex('#56622f'),
    brows: hex('#747650'),
    ridge: true,
    forehead: hex('#a0a854'),
    lashes: hex('#3a3a20'),
  },
  l: L,
  eye: EYE,
  ear: EAR,
  torso: TORSO,
  saw: armCut(LT, TORSO),
  neck: NECK,
  tone: { skin: C.skin, warm: C.warm, cool: C.cool, cavity: C.cavity },
  // A wider curvature stencil (the skull's mesh field rings in 4 mm); a warty hide's speckle.
  paint: { stencil: 0.006, speckle: 0.2 },
  plinth: { radius: 0.1, color: C.plinth },
  cells: { head: [0.006, 0.0116, 0.0207], bust: [0.01, 0.0135, 0.026] },
  pores: true,
  dryLips: true,
  finish: 'skin',
  // The parts split at the neck seam, bent up over the shoulders: the shoulder cloth above the
  // tilted seam (D61) belongs to `bust`, so `head` stays a neck-wide piece seated on it.
  // (Bent only below the ear lobes: carried on up, it gave the ears' outer halves to `bust`,
  // whose box ends at the chin, and sawed them off, D574.)
  split: (p) =>
    SEAM(p) -
    2 *
      Math.max(0, Math.abs(p[1]) - 0.055) *
      Math.min(1, Math.max(0, (LT.mz + 0.02 - p[2]) / 0.01)),
  body: () => bodyEdits(),
  features: (stage, skin, lod, rng) => featureEdits(stage, skin, lod, rng),
  // The far LOD's orbit, brow and cheekbones as masses its face box holds, and with them the inked
  // mouth and brows (../_lib/bust/draped.ts): without, the goblin had no mouth from ten metres.
  far: (skin) => structureEdits(SK, EYE, SPEC.H, skin, { ...STRUCTURE, rim: 0 }, 2),
  // The teeth: their own part, finer than the head's cell (features.ts `goblinTeeth`).
  extras: (ctx) => (ctx.lod < 2 ? { teeth: goblinTeeth(ctx.lod) } : {}),
  hair: hairBaseEdits,
  outfit: () => [],
};

export function buildGoblin(ctx: BuildContext): void {
  const lod = ctx.lod;
  buildDraped(ctx, GOBLIN_BUST, {
    outfit: GOBLIN_OUTFIT,
    body: bodyEdits,
    farEars: (lod) => farEars(SK, GRAFT, C.skin, mix(C.skin, C.cavity, 0.35), lod),
  });
  browPart(ctx, GOBLIN_BUST, SK, C.hairRoot, { thick: 0.005, long: 0.012, count: 190 });
  // Far LOD: the crown wisps and ear tufts stay as a handful of wide cards.
  cardHair(ctx, goblinCardHair(GOBLIN_BUST, lod), 'hair', {
    far: (style) => ({
      ...farStyle(style, {
        keep: style.layers.filter((l) => l.kind === 'wisp').map((l) => l.name),
        density: 0.5,
        width: 0.5,
      }),
      cell: style.cell,
    }),
  });
}
