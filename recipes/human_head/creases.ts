// The human bust's intended creases, from the geometry that sculpts them (../_lib/bust/creases.ts):
// lids, nose wings, lip line, nasolabial folds, ears; each swept hair lock and beard lock and the
// moustache; the hairline and beard edge. (The clothes declare the folds they drew.) Every
// region ≤ 3 cm. Anything else QA `connections` finds is a seam to blend.

import { type IntendedCrease, lazyList } from '@developerz.ai/ts23d';
import { torsoCreases } from '../_lib/bust/anatomy-creases.ts';
import { bustEdits, bustScalp } from '../_lib/bust/bust.ts';
import { creaseCurve, edgeCreases } from '../_lib/bust/creases.ts';
import { clothCreases } from '../_lib/bust/drape/creases.ts';
import { bustForm } from '../_lib/bust/draped.ts';
import { H, L, SK } from '../_lib/bust/human/spec.ts';
import { surface, type V } from '../_lib/bust/kit.ts';
import { skullCreases } from '../_lib/face/skull-creases.ts';
import { HUMAN_BUST, scarLine } from './build.ts';
import { beardLines, beardline, hairLines, hairline, moustache } from './hair.ts';

import { HERO_OUTFIT } from './outfit.ts';

function creases(): IntendedCrease[] {
  const { skin } = bustEdits(HUMAN_BUST, 2, 0);
  const scalp = bustScalp(HUMAN_BUST, 0);
  const headBox: [[number, number, number], [number, number, number]] = [
    [L.back - 0.02, -0.12, L.mz - 0.06 * H],
    [L.gx + 0.04, 0.12, L.crown + 0.02],
  ];
  // Lock lines lie on the hair: project them onto the scalp pushed out by the mass's thickness.
  const onHair = (line: V[], t: number): V[] => line.map((p) => sc.off(p, t));
  const sc = surface(scalp);
  return [
    ...clothCreases(HERO_OUTFIT, bustForm(HUMAN_BUST, skin.field), HUMAN_BUST.spec.H / 0.23, {
      skin: ['head', 'bust'],
    }),
    ...skullCreases(SK, H),
    ...torsoCreases(L),
    ...hairLines().flatMap((l, i) =>
      creaseCurve(
        `hair_lock${i}`,
        'head',
        onHair(l, 0.008),
        0.02,
        'groove beside a swept hair lock',
        true,
      ),
    ),
    ...beardLines().flatMap((l, i) =>
      creaseCurve(
        `beard_lock${i}`,
        'head',
        onHair(l, 0.006),
        0.02,
        'groove beside a beard lock',
        true,
      ),
    ),
    ...creaseCurve('moustache', 'head', moustache(), 0.015, 'moustache lock on the lip', true),
    // Where each mass's surface (the scalp pushed out, inside its line) meets the skin.
    ...edgeCreases(
      'hairline',
      'head',
      skin.field,
      (p) => Math.max(scalp(p) - 0.008, hairline(p)),
      headBox,
      0.02,
      'edge of the hair mass',
    ),
    ...edgeCreases(
      'beard_edge',
      'head',
      skin.field,
      (p) => Math.max(scalp(p) - 0.006, beardline(p)),
      headBox,
      0.02,
      'edge of the beard',
    ),
    ...creaseCurve('scar', 'head', scarLine(), 0.012, 'the old scar through the brow’s tail'),
  ];
}

// (Made on first read, by a compile: importing the recipe must stay cheap.)
export const HUMAN_CREASES: readonly IntendedCrease[] = lazyList(creases);
