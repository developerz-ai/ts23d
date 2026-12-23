// The elf's long hair, over many seeds: none of it may lie across the face or the throat. One
// lucky seed hid the defect (a third of the locks grew inside the skull and came out at the neck).

import { describe, expect, it } from 'bun:test';
import { type BuildContext, createRng, type Mesh, type Vec3 } from '@developerz.ai/ts23d';
import { bustCards, PLINTH_TOP } from '../_lib/face/bust.ts';
import { hairSculpt, scalpOf } from '../_lib/face/hair.ts';
import { type CardHairStyle, cardHair } from '../_lib/face/hair-cards.ts';
import { faceCardStyle } from '../_lib/face/hair-strands.ts';
import { withoutStrays } from '../_lib/face/hair-stray.ts';
import { faceHead } from '../_lib/face/head.ts';
import { LEFT, MIDLINE } from '../_lib/face/landmarks.ts';
import { BASE_Z, torsoForm } from '../_lib/face/torso-form.ts';
import { CHARACTERS } from './characters.ts';

const SEEDS = 14;
const { character, hair, outfit } = CHARACTERS.elf;
const head = faceHead(character, createRng(1).fork('face'));
const s = head.scale;
const lobe = head.map(LEFT.earLobe);
/** What the plinth stands on, in the head's frame. */
const floor = BASE_Z - PLINTH_TOP;
const form = torsoForm(head, character.race.body.shoulders, outfit.inset);

function elfStyle(): CardHairStyle {
  const cap = hairSculpt(head, hair, 0);
  // As `buildFaceBust` has it: the dressed bust it slides over, the floor it ends above.
  const style = cap && bustCards(head, CHARACTERS.elf, cap, form);
  if (!style) throw new Error('the elf has no hair');
  return style;
}

/** The part `cardHair` emits for a style and seed at LOD0. */
function grown(style: CardHairStyle, seed: number): Mesh {
  let out: Mesh | null = null;
  const part = (_: string, m: Mesh): void => {
    out = m;
  };
  cardHair({ lod: 0, rng: createRng(seed), part } as unknown as BuildContext, style);
  if (!out) throw new Error('no hair part');
  return out;
}

const vertices = (m: Mesh): Vec3[] =>
  Array.from(
    { length: m.positions.length / 3 },
    (_, i): Vec3 => [
      m.positions[i * 3] ?? 0,
      m.positions[i * 3 + 1] ?? 0,
      m.positions[i * 3 + 2] ?? 0,
    ],
  );
/** Ahead of the ear lobes and lower than they are: cheeks, jaw, throat, the collar in front. */
const inFront = (p: Vec3): boolean => p[0] > lobe[0] && p[2] < lobe[2];
const underFloor = (p: Vec3): boolean => p[2] < floor;

describe('face_elf long hair', () => {
  it('the head it grows on is solid: an open neck made it a shell with an inner surface', () => {
    const { field } = scalpOf(head);
    const occ = head.map(MIDLINE.occiput);
    // From 1 cm inside the back of the skull to its middle: deeper all the way.
    let last = 0;
    for (let d = 0.01; d < 0.08; d += 0.01) {
      const v = field([occ[0] + d * s, 0, occ[2]]);
      expect(v).toBeLessThan(last);
      last = v;
    }
  });

  it('never lies over the throat or through the floor, whatever the seed, and is no thinner', () => {
    const { stray, ...loose } = elfStyle();
    if (!stray) throw new Error('the elf’s style has no rule against strays');
    let [front, all, kept] = [0, 0, 0];
    for (let seed = 1; seed <= SEEDS; seed++) {
      const free = grown(loose, seed);
      const hairs = withoutStrays(free, stray);
      const left = vertices(hairs);
      expect([seed, left.filter(inFront).length, left.filter(underFloor).length]).toEqual([
        seed,
        0,
        0,
      ]);
      front += vertices(free).filter(inFront).length;
      all += free.positions.length;
      kept += hairs.positions.length;
      // The part itself: `cardHair` applies the style's rule.
      if (seed === 1) expect(grown({ ...loose, stray }, seed)).toEqual(hairs);
    }
    // Some seeds lie on the throat without the rule, or this proves nothing; it costs next to no
    // hair. (None is long enough for the foot of the bust any more: the rule still refuses it.)
    expect(front).toBeGreaterThan(0);
    const occ = head.map(MIDLINE.occiput);
    // A floor half way down the back: hair on the clothes there ends at it, not a finger lower.
    const cap = hairSculpt(head, hair, 0);
    const half = BASE_Z + 0.08;
    const cut = cap && faceCardStyle(head, hair, cap, form.field, half)?.stray;
    if (!cut) throw new Error('the elf has no rule for a floor');
    const back = (dz: number): Vec3 => {
      const [a, z] = [Math.PI, half + dz];
      const t = Array.from({ length: 400 }, (_, i) => i / 400).find((v) => form.at(a, v)[2] < z);
      return [form.off(a, t ?? 0, 0.002)[0], 0, z];
    };
    expect([cut(back(0.002), occ), cut(back(-0.002), occ)]).toEqual([false, true]);
    expect(kept / all).toBeGreaterThan(0.98);
  }, 120_000);
});
