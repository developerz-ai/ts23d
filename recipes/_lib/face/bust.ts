// The face bust assembly: one character's warped base (bust-skin.ts: the imported CC0 base painted
// at a Catmull–Clark level at LOD0 and at base topology below, then brought to its LOD's triangle
// count by base-lod.ts, so the ears and the face's colour zones survive at every distance), dressed
// in an outfit cut on the torso's form (../bust/drape, `clothes`: it ends the bust, tapering into
// the socle); code eyeballs from the bust library in the warped sockets; brows; teeth (and an orc's
// tusks); hair and beard as a mass (`hair`) under strand cards (`hair_strands`: dense at LOD0,
// fewer and wider at LOD1, none at LOD2); a turned, weathered stone plinth.
// Finishes the asset may declare: `skin` (sheen), `cornea`. Draws: skin, cards, cornea, the rest.

import {
  type BuildContext,
  bakeAo,
  type Mesh,
  merge,
  translate,
  type Vec3,
  weather,
} from '@developerz.ai/ts23d';
import type { Form } from '../bust/drape/form.ts';
import { type Outfit, sewn } from '../bust/drape/tailor.ts';
import { type EyeSpec, eyes } from '../bust/eye.ts';
import { plinth } from '../bust/plinth.ts';
import { browHairs } from './brow-hairs.ts';
import { faceBrows } from './brow-line.ts';
import { bared, browTone, onPores, skinOf } from './bust-skin.ts';
import { combed } from './combed.ts';
import { farBrows } from './far-brow.ts';
import { farFall } from './far-fall.ts';
import { type HairSculpt, type HairStyle, hairSculpt, scalpTone } from './hair.ts';
import { type CardHairStyle, cardHair } from './hair-cards.ts';
import { midStyle } from './hair-mid.ts';
import { faceCardStyle } from './hair-strands.ts';
import { type FaceHead, faceHead } from './head.ts';
import { LEFT, MIDLINE, mirrorY } from './landmarks.ts';
import { lashes } from './lashes.ts';
import { skinFront } from './skin-front.ts';
import { onFineStrip } from './skin-strip.ts';
import type { Character } from './spec.ts';
import { teethRows } from './teeth.ts';
import { BASE_Z, torsoForm } from './torso-form.ts';
import { tusks, wrapTusks } from './tusks.ts';

export interface FaceBust {
  readonly character: Character;
  readonly hair: HairStyle;
  readonly plinth: Vec3;
  /** The clothes, cut on the bust's form (../bust/drape). */
  readonly outfit: Outfit;
}

/** Height of the plinth top (the clothes run in to it), and its foot's radius on a human. */
export const PLINTH_TOP = 0.05;
const SOCLE = 0.135;
/** How far an outfit stands off the form, about: what hair falls round. */
const CLOTHED = 0.016;

/** The brows as hairs on the near LODs' skin, as two bands on the far LOD's. */
function brows(ctx: BuildContext, skin: Mesh, head: FaceHead, b: FaceBust): Mesh | undefined {
  if (b.hair.cut === 'none') return undefined;
  const s = head.scale;
  // (As paint.ts lays the skin's shade under them.)
  const [left, right] = faceBrows(head);
  const front = skinFront(skin, head.map(LEFT.tragion)[0], [...left, ...right], 0.014 * s);
  if (ctx.lod === 2)
    return onFineStrip(
      farBrows([left, right], front, 0.0034 * s, browTone(b.character, b.hair)),
      'plain',
      1,
    );
  const hairs = browHairs({
    path: left,
    other: (p) => right[left.indexOf(p)] ?? p,
    skin: front,
    thick: 0.0042 * s,
    color: browTone(b.character, b.hair),
    count: ctx.pick([400, 75, 0]),
    long: 0.009 * s,
    wide: ctx.pick([0.00055, 0.0018, 0]) * s,
    rng: ctx.rng.fork('brows'),
  });
  return onFineStrip(hairs, 'plain', 1);
}

/** The lashes on the built skin (./lashes.ts); from afar they are less than a pixel. */
function lashesOn(ctx: BuildContext, skin: Mesh, head: FaceHead, c: Character): Mesh | undefined {
  if (ctx.lod === 2) return undefined;
  const eyes = [LEFT.eye, mirrorY(LEFT.eye)].map((at) => ({
    centre: head.map(at),
    r: 0.0128 * head.sizeAt(at),
  }));
  return lashes(skin, eyes, {
    color: LASH,
    count: ctx.pick([33, 0, 0]),
    steps: ctx.pick([18, 8, 0]),
    ...(ctx.lod === 0 ? { lower: { color: rimOf(c), steps: 20 } } : {}),
  });
}
/** The lower lid's rim: blood-warm skin in the lashes' shade. */
const rimOf = (c: Character): Vec3 => {
  const { base, flush } = c.tone;
  return [0, 1, 2].map((k) => ((base[k] ?? 0) + (flush[k] ?? 0)) * 0.34) as unknown as Vec3;
};
const LASH: Vec3 = [0.018, 0.012, 0.009];

/** The strand cards of a bust's hair. Long hair drapes over the clothes: it needs the whole bust to
 *  fall round, and what the plinth stands on to end above. */
export function bustCards(
  head: FaceHead,
  b: FaceBust,
  hair: HairSculpt,
  form: Form,
  lod = 0,
): CardHairStyle | null {
  const round = (p: Vec3): number => Math.min(hair.field(p), form.field(p) - CLOTHED * head.scale);
  const near = faceCardStyle(head, b.hair, hair, round, BASE_Z - PLINTH_TOP);
  return near && lod === 1 ? midStyle(head, b.hair, near) : near;
}

export function buildFaceBust(ctx: BuildContext, b: FaceBust): void {
  const c = b.character;
  // (An orc's lower lip swells round its tusks' bases: tusks.ts `wrapTusks`.)
  const raw = faceHead(c, ctx.rng.fork('face'));
  const head = c.tusks ? wrapTusks(raw, c.tusks) : raw;
  const s = head.scale;
  const lift: Vec3 = [0, 0, PLINTH_TOP - BASE_Z];
  const up = (m: Mesh): Mesh => translate(m, lift);
  const form = torsoForm(head, c.race.body.shoulders, b.outfit.inset);
  const bare = bared(skinOf(ctx, head, c, b.hair), form, b.outfit);
  const parts: Record<string, Mesh> = {
    skin: bare,
    clothes: sewn(
      b.outfit.pieces({
        form,
        lod: ctx.lod,
        s,
        rng: ctx.rng.fork('outfit'),
        pick: (v) => ctx.pick(v),
      }),
    ),
  };

  // Teeth only where the lips part enough to show them (a closed mouth hides them).
  const shows = (c.mouth ?? 1) > 0.2 || (c.tusks ?? 0) > 0;
  if (ctx.lod < 2 && shows) parts['teeth'] = teethRows(head, ctx.lod, c.teeth);
  if (c.tusks) {
    const t = tusks(head, c.tusks, ctx.lod);
    parts['tusk_l'] = t.l;
    parts['tusk_r'] = t.r;
  }
  const hair = hairSculpt(head, b.hair, ctx.lod);
  const style = hair && bustCards(head, b, hair, form, ctx.lod);
  // (Strands on the mass under the cards; from afar they are stripes.)
  if (hair) parts['hair'] = style && ctx.lod < 2 ? combed(hair.mesh, style.comb, s) : hair.mesh;
  if (hair && b.hair.cut === 'long' && ctx.lod === 2) {
    const under = merge([hair.mesh, parts['clothes'] ?? hair.mesh]);
    const fall = farFall(under, head.map(MIDLINE.nape), s, scalpTone(b.hair, 2));
    parts['hair'] = merge([hair.mesh, fall]);
  }
  const all = merge(Object.values(parts));
  // (The far skin is 1 000 flat-toned triangles: six AO rays a vertex is noise at that size, so
  // it takes more rays and a lighter hand.)
  const ao = (m: Mesh): Mesh =>
    bakeAo(
      m,
      { samples: ctx.pick([12, 8, 24]), radius: 0.06 * s, strength: ctx.pick([0.5, 0.5, 0.3]) },
      all,
    );
  // (As it ships, thinned to its LOD's count: the lashes and brows lie on this one.)
  const skin = onPores(ctx, ao(bare), head, c, b.hair);
  for (const [name, m] of Object.entries(parts)) {
    ctx.part(name, up(name === 'skin' ? skin : ao(m)), {
      ...(name === 'teeth' ? { connect: { as: 'rest' as const, to: 'skin' } } : {}),
      ...(name === 'skin' ? { finish: name } : {}),
    });
  }
  // (A part of their own: open sheets in the skin, the eyeball's seat could not be measured.)
  const lash = lashesOn(ctx, skin, head, c);
  if (lash) ctx.part('lashes', up(lash));
  const brow = brows(ctx, skin, head, b);
  if (brow) ctx.part('brows', up(brow));
  if (style) cardHair(ctx, style, 'hair_strands', { move: up });
  // The plinth: turned stone that has stood about (chipped arrises, dust on its ledges, damp
  // creeping up from the floor), under the body's middle, not the head's: the origin is a hand
  // behind it, and there the chest hung off the front of its cap.
  const stone = translate(plinth(ctx, { radius: SOCLE * s, top: PLINTH_TOP, color: b.plinth }), [
    form.axis[0],
    0,
    0,
  ]);
  const aged = weather(
    ctx,
    { plinth: stone },
    {
      name: 'plinth',
      seed: 5,
      age: 0.6,
      resolution: [0.03, 0.06, 0],
      groundBand: 0.03,
      under: [b.plinth[0] * 1.5, b.plinth[1] * 1.5, b.plinth[2] * 1.45],
      effects: {
        chips: { where: 'convex-edges', amount: 0.35 },
        dust: { where: 'up-facing', amount: 0.5, strength: 0.3 },
        mud: { where: 'ground-near & side-facing', amount: 0.4 },
      },
    },
  );
  ctx.part('plinth', aged.plinth);
  const centre = head.map(LEFT.eye);
  const eye: EyeSpec = {
    centre: [centre[0], centre[1], centre[2] + lift[2]],
    r: 0.0128 * head.sizeAt(LEFT.eye),
    iris: 0.0058 * head.sizeAt(LEFT.eye),
    upper: 0.25,
    lower: 0.12,
    lid: 0.002,
    colours: {
      sclera: c.eyes.sclera ?? [0.86, 0.84, 0.8],
      iris: c.eyes.iris,
      pupil: [0.03, 0.02, 0.02],
      wet: [0.8, 0.5, 0.5],
      caruncle: [0.8, 0.5, 0.5],
    },
    ...(c.eyes.pupil ? { pupil: c.eyes.pupil } : {}),
  };
  eyes(ctx, eye, {
    cell: ctx.pick([0.0017, 0.0034, 0.009]),
    finish: 'cornea',
    host: 'skin',
    lidShadow: 0.55,
  });
}
