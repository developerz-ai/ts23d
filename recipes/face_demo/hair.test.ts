// The elf's long hair, over many seeds: none of it may lie across the face or the throat. One
// lucky seed hid the defect (a third of the locks grew inside the skull and came out at the neck).

import { describe, expect, it } from 'bun:test';
import { type BuildContext, createRng, type Mesh, type Vec3 } from '@developerz.ai/ts23d';
import { PLINTH_TOP } from '../_lib/face/bust.ts';
import { clipCap } from '../_lib/face/clip.ts';
import { hairSculpt, scalpOf } from '../_lib/face/hair.ts';
import { type CardHairStyle, cardHair } from '../_lib/face/hair-cards.ts';
import { faceCardStyle } from '../_lib/face/hair-strands.ts';
import { withoutStrays } from '../_lib/face/hair-stray.ts';
import { CUT_Z, faceHead } from '../_lib/face/head.ts';
import { LEFT, MIDLINE } from '../_lib/face/landmarks.ts';
import { meshField } from '../_lib/face/mesh-field.ts';
import { quadToMesh, stripUv } from '../_lib/face/quad.ts';
import { CHARACTERS } from './characters.ts';

const SEEDS = 14;
const GREY: Vec3 = [0.5, 0.5, 0.5];
const { character, hair } = CHARACTERS.elf;
const head = faceHead(character, createRng(1).fork('face'));
const s = head.scale;
const lobe = head.map(LEFT.earLobe);
/** What the plinth stands on, in the head's frame. */
const floor = CUT_Z - PLINTH_TOP;

function elfStyle(): CardHairStyle {
  const cap = hairSculpt(head, hair, 0);
  // The bust as `buildFaceBust` has it, unpainted: what the fall slides over.
  const skin = quadToMesh(head.mesh, () => GREY, stripUv('plain'));
  const bust = clipCap(skin, [{ at: [0, 0, CUT_Z], normal: [0, 0, -1] }], GREY);
  const solid = meshField(bust, 0.006 * s, 3).field;
  const style =
    cap && faceCardStyle(head, hair, cap, (p) => Math.min(cap.field(p), solid(p)), floor);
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
    let [front, under, all, kept] = [0, 0, 0, 0];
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
      under += vertices(free).filter(underFloor).length;
      all += free.positions.length;
      kept += hairs.positions.length;
      // The part itself: `cardHair` applies the style's rule.
      if (seed === 1) expect(grown({ ...loose, stray }, seed)).toEqual(hairs);
    }
    // Some seeds do both without the rule, or this proves nothing; it costs next to no hair.
    expect(front).toBeGreaterThan(0);
    expect(under).toBeGreaterThan(0);
    expect(kept / all).toBeGreaterThan(0.98);
  }, 120_000);
});
