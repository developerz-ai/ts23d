// Elf bust assembly: the shared dressed bust (../_lib/bust/draped.ts) with the elf spec, long hair
// (hair.ts) and outfit (outfit.ts). The skin parts (`head`, `bust`: pore strip, `skin` finish) end a
// finger under the neckline; everything worn is one `clothes` part under the same `face` node, so it
// breathes with the chest. Parts: `head`, `bust` (split under the collar), `clothes`, `brows`,
// `hair`, `eye_l` / `eye_r`, `plinth`. At LOD2 the long hair is the sculpted mass alone.

import { type BuildContext, type Field, hex, type SculptEdit } from '@developerz.ai/ts23d';
import type { BustRecipe } from '../_lib/bust/bust.ts';
import { browPart, buildDraped } from '../_lib/bust/draped.ts';
import { earGraft } from '../_lib/bust/ear-graft.ts';
import { structureEdits } from '../_lib/bust/face-forms.ts';
import { earCut, farEars } from '../_lib/bust/far-ear.ts';
import { mix } from '../_lib/bust/hair.ts';
import { clayOn, type Surface, type V } from '../_lib/bust/kit.ts';
import { lipLine } from '../_lib/bust/lip-line.ts';
import { armCut } from '../_lib/bust/torso.ts';
import { cardHair } from '../_lib/face/hair-cards.ts';
import { CAP, comb, elfCardHair, FAR_TONE, hairBaseEdits, hairline } from './hair.ts';
import { ELF_OUTFIT } from './outfit.ts';
import { C, CHARACTER, EAR, EYE, GRAFT, L, NECK, SK, SPEC, STRUCTURE, TORSO } from './spec.ts';
import { bodyEdits } from './torso.ts';

/** How far the capelet stands off the form: what the hair falls over. */
const OVER = 0.023;

/** The scalp paint under the cards: the cap's gold in deeper shade (a parting reads as depth). */
export const SCALP = mix(CAP, [0, 0, 0], 0.3);

/** The dressed elf as one sculpt: what the proportion and cloth checks measure and the hair
 *  falls round. */
export const ELF_BUST: BustRecipe = {
  spec: SPEC,
  skull: CHARACTER,
  // Smooth and youthful: soft planes, high cheekbones, no expression lines, no beard shadow.
  forms: { planes: 0.5, brow: 0.35, cheek: 0.6, jaw: 0.1, neck: 0.7, lines: 0.25, lips: 0.8 },
  // Skin zones: rose on cheeks, nose and ears, cooler sockets, a pale forehead.
  zones: {
    lips: C.lips,
    flush: hex('#e9b9a6'),
    socket: hex('#dab49e'),
    brows: hex('#b09070'),
    ridge: true,
    forehead: hex('#f4dcc6'),
    lashes: hex('#5a4030'),
  },
  l: L,
  eye: EYE,
  ear: EAR,
  torso: TORSO,
  saw: armCut(L, TORSO),
  neck: NECK,
  tone: { skin: C.skin, warm: C.warm, cool: C.cool, cavity: C.cavity },
  // A wider curvature stencil (the skull's mesh field rings in 4 mm); no vertex speckle (its
  // 6 mm specks added to the sandy grain, D520: the strips carry the pores and freckles).
  paint: { stencil: 0.007 },
  // Fine skin: freckles gathered over the bridge and cheekbones, coarse pores only on the nose
  // and the cheeks' centres (D520).
  complexion: { freckles: 0.85, fine: true },
  // Light through the thin rims and long tips of the ears: a red-orange glow, painted so it
  // reads under the hero's front key and in any engine (D522).
  translucent: hex('#e07a5c'),
  // The scalp under the cards: the cap's shadowed gold, never skin (D57).
  scalp: [{ line: hairline, color: SCALP }],
  combed: { region: hairline, comb },
  plinth: { radius: 0.132, color: C.plinth },
  cells: { head: [0.0064, 0.011, 0.021], bust: [0.01, 0.012, 0.03] },
  pores: true,
  finish: 'skin',
  body: () => bodyEdits(),
  // The bones and the lids over the soft base (D570–D572).
  features: (_stage, skin, lod) => [
    ...structureEdits(SK, EYE, SPEC.H, skin, STRUCTURE, lod),
    ...fullCheek(skin),
    lipLine(SK, SPEC.H, mix(C.lips, C.cavity, 0.6)),
    // The ears as leaf blades of real thickness (D573); LOD1's cell holds none: built (farEars).
    ...(lod === 0 ? earGraft(SK, GRAFT) : [earCut(SK, GRAFT)]),
  ],
  // The far LOD's orbit, brow and cheekbones, as masses its face box holds (D614).
  // (Without the lateral rim's plane: at that cell the cut opened the orbit's side.)
  far: (skin) => structureEdits(SK, EYE, SPEC.H, skin, { ...STRUCTURE, rim: 0 }, 2),
  hair: hairBaseEdits,
  outfit: () => [],
};

/** The far LOD's hairline: the built one, off the ears. A cell thick there, they stand out of the
 *  7 mm it keeps clear. */
export const farHairline: Field = (p) =>
  Math.max(
    hairline(p),
    Math.min(
      Math.abs(p[1]) - Math.abs(SK.tragion[1]) - 0.002,
      SK.tragion[0] + 0.012 - p[0],
      SK.earTip[2] + 0.01 - p[2],
    ),
  );

/** Flesh between the cheekbone and the corner of the mouth, 2 mm: without it a young face looked starved. It
 *  starts ahead of the bone: under it, it took away the step that makes the cheekbone (D572). */
const fullCheek = (skin: Surface): SculptEdit[] => {
  const H = SPEC.H;
  const under = (k: number, z: number): V => [
    SK.zygion[0] + (SK.cheilion[0] - SK.zygion[0]) * k,
    Math.abs(SK.zygion[1]) + (Math.abs(SK.cheilion[1]) - Math.abs(SK.zygion[1])) * k,
    z,
  ];
  const z = (SK.cheek[2] + SK.cheilion[2]) / 2;
  return [
    clayOn(
      skin,
      [under(0.5, z + 0.02 * H), under(0.6, z - 0.02 * H), under(0.68, z - 0.07 * H)],
      0.05 * H,
      0.002,
      { blend: 0.05 * H, tips: 0.6 },
    ),
  ];
};

export function buildElf(ctx: BuildContext): void {
  const { form } = buildDraped(ctx, ELF_BUST, {
    outfit: ELF_OUTFIT,
    body: bodyEdits,
    farPieces: (lod) => farEars(SK, GRAFT, C.skin, mix(C.skin, C.cavity, 0.35), lod),
    // (The far head has no cards: its scalp paint is the hair itself, not the shade under it. LOD1's
    // cards leave gaps along the parting: half way between the two.)
    built:
      ctx.lod === 0
        ? {}
        : {
            scalp: [
              ctx.lod === 1
                ? { line: hairline, color: mix(SCALP, FAR_TONE, 0.4) }
                : { line: (p: V) => farHairline(p) - 0.006, color: FAR_TONE },
            ],
          },
  });
  browPart(ctx, ELF_BUST, SK, mix(mix(C.hairRoot, C.hairTip, 0.12), C.cavity, 0.1), {
    thick: 0.0034,
    long: 0.008,
    count: 255,
    // (Level with the arch, the inner ends frowned.)
    raise: 0.002,
  });
  const over = (p: V): number => form.field(p) - OVER;
  cardHair(ctx, elfCardHair(ELF_BUST, ctx.lod, over), 'hair', { far: false });
}
