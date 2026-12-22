// The goblin bust's intended creases, from the geometry that sculpts them
// (../_lib/bust/creases.ts): lids, nose wings, lip line, nasolabial folds, the huge ears; the
// grin and its teeth; the worried brow; each wart and wisp root. (The clothes declare the folds they drew.) Every region ≤ 3 cm. Anything else QA `connections` finds is a seam to blend.

import { type IntendedCrease, lazyList } from '@developerz.ai/ts23d';
import { torsoCreases } from '../_lib/bust/anatomy-creases.ts';
import { bustEdits, bustScalp } from '../_lib/bust/bust.ts';
import { creaseAt, creaseCurve } from '../_lib/bust/creases.ts';
import { clothCreases } from '../_lib/bust/drape/creases.ts';
import { bustForm } from '../_lib/bust/draped.ts';
import { graftLine } from '../_lib/bust/ear-graft.ts';
import { spline, surface } from '../_lib/bust/kit.ts';
import { skullCreases } from '../_lib/face/skull-creases.ts';
import { GOBLIN_BUST } from './build.ts';
import { browLines, grinLine, WARTS } from './features.ts';
import { WISPS, wispLine } from './hair.ts';
import { GOBLIN_OUTFIT } from './outfit.ts';
import { GRAFT, H, LT as L, SK } from './spec.ts';

function creases(): IntendedCrease[] {
  const form = bustForm(GOBLIN_BUST, bustEdits(GOBLIN_BUST, 2, 0).skin.field);
  const scalp = surface(bustScalp(GOBLIN_BUST, 0));
  return [
    ...clothCreases(GOBLIN_OUTFIT, form, GOBLIN_BUST.spec.H / 0.23, {
      skin: ['head', 'bust'],
    }),
    ...skullCreases(SK, H),
    ...creaseCurve(
      'ear_blade',
      'head',
      graftLine(SK, GRAFT),
      0.028,
      'the ear’s leaf: its rolled helix, antihelix, concha and notches',
      true,
    ),
    ...torsoCreases(L),
    ...creaseAt(
      'neck_root',
      'bust',
      form.at((113 * Math.PI) / 180, 0.05),
      0.02,
      'the thin neck’s root on the shoulder, under the scarf',
      true,
    ),
    ...creaseCurve('grin', 'head', grinLine(), 0.02, 'the grin’s slit and its pointed teeth', true),
    ...browLines().flatMap((l, i) =>
      creaseCurve(`brow${i}`, 'head', l, 0.015, 'a worried-brow crease', true),
    ),
    ...WARTS.flatMap(([p, r], i) =>
      creaseAt(`wart${i}`, 'head', p, Math.max(0.008, r * H * 1.6), 'a wart’s rim on the skin'),
    ),
    ...WISPS.flatMap(([dx, dy, len, lean], i) =>
      creaseCurve(
        `wisp${i}`,
        'head',
        spline(wispLine(scalp, dx, dy, len, lean), 10),
        0.012,
        'a hair wisp: its root in the scalp and the bends of the strand',
      ),
    ),
  ];
}

// (Made on first read, by a compile: importing the recipe must stay cheap.)
export const GOBLIN_CREASES: readonly IntendedCrease[] = lazyList(creases);
