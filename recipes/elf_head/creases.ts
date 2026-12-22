// The elf bust's intended creases, from the geometry that sculpts them (../_lib/bust/creases.ts):
// lids, nose wings, lip line, ears; each long lock and front ribbon lock; the hairline.
// (The clothes declare the folds they drew.) Every region ≤ 3 cm. Anything else QA `connections`
// finds is a seam to blend.

import { type IntendedCrease, lazyList } from '@developerz.ai/ts23d';
import { torsoCreases } from '../_lib/bust/anatomy-creases.ts';
import { bustEdits, bustScalp } from '../_lib/bust/bust.ts';
import { creaseCurve, edgeCreases } from '../_lib/bust/creases.ts';
import { clothCreases } from '../_lib/bust/drape/creases.ts';
import { bustForm } from '../_lib/bust/draped.ts';
import { graftLine } from '../_lib/bust/ear-graft.ts';
import { spline, surface } from '../_lib/bust/kit.ts';
import { skullCreases } from '../_lib/face/skull-creases.ts';
import { ELF_BUST } from './build.ts';
import { frontLocks, hairline, longLocks } from './hair.ts';
import { ELF_OUTFIT } from './outfit.ts';
import { GRAFT, H, L, SK } from './spec.ts';

function creases(): IntendedCrease[] {
  const { skin } = bustEdits(ELF_BUST, 2, 0);
  const scalp = bustScalp(ELF_BUST, 0);
  const hair = surface((p) => scalp(p) - 0.007);
  return [
    ...clothCreases(ELF_OUTFIT, bustForm(ELF_BUST, skin.field), ELF_BUST.spec.H / 0.23, {
      skin: ['head', 'bust'],
    }),
    ...skullCreases(SK, H),
    // The fine bridge of the nose where it leaves the brow: a ridge between two steep flanks.
    ...creaseCurve(
      'nose_root',
      'head',
      [
        [SK.nasion[0], 0, SK.nasion[2] + 0.008],
        [SK.nasion[0], 0, SK.nasion[2] - 0.006],
        [SK.nasion[0] + 0.004, 0, SK.nasion[2] - 0.02],
      ],
      0.012,
      'the narrow bridge of the nose at its root, under the brow',
    ),
    ...creaseCurve(
      'ear_blade',
      'head',
      graftLine(SK, GRAFT),
      0.024,
      'the ear’s leaf: its rolled helix, antihelix and concha',
      true,
    ),
    ...torsoCreases(L),
    ...longLocks(7, hair).flatMap(({ ctrl }, i) =>
      ['head', 'bust'].flatMap((part) =>
        creaseCurve(
          `lock${i}_${part}`,
          part,
          spline(ctrl, 16),
          0.02,
          'grooves beside a long lock',
          true,
        ),
      ),
    ),
    ...frontLocks(hair).flatMap(({ ctrl }, i) =>
      ['head', 'bust'].flatMap((part) =>
        creaseCurve(
          `ribbon${i}_${part}`,
          part,
          spline(ctrl, 14),
          0.02,
          'a flat front lock’s strand grooves and its lie on the cheek',
        ),
      ),
    ),
    ...edgeCreases(
      'hairline',
      'head',
      skin.field,
      (p) => Math.max(scalp(p) - 0.007, hairline(p)),
      [
        [L.back - 0.02, -0.12, L.mz],
        [L.gx + 0.04, 0.12, L.crown + 0.02],
      ],
      0.02,
      'edge of the hair mass',
    ),
  ];
}

// (Made on first read, by a compile: importing the recipe must stay cheap.)
export const ELF_CREASES: readonly IntendedCrease[] = lazyList(creases);
