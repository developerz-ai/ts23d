// The human bust's intended creases, from the geometry that sculpts them (../_lib/bust/creases.ts):
// lids, nose wings, lip line, nasolabial folds, ears; each swept hair lock and beard lock and the
// moustache; the hairline and beard edge; the collar roll; the tunic folds; the mantle's edge;
// the brooch. Every region ≤ 3 cm. Anything else QA `connections` finds is a seam to blend.

import { type IntendedCrease, lazyList, sculptField } from '@developerz.ai/ts23d';
import { cutCreases, torsoCreases } from '../_lib/bust/anatomy-creases.ts';
import { bustEdits, bustScalp } from '../_lib/bust/bust.ts';
import { creaseAt, creaseCurve, edgeCreases, ringCreases } from '../_lib/bust/creases.ts';
import { collarRing } from '../_lib/bust/human/clothes.ts';
import { H, L, SK, SPEC } from '../_lib/bust/human/spec.ts';
import { surface, type V } from '../_lib/bust/kit.ts';
import { skullCreases } from '../_lib/face/skull-creases.ts';
import { HUMAN_BUST, scarLine } from './build.ts';
import { BROOCH, mantleRegion, outfitCreases, PARTS } from './clothes.ts';
import { beardLines, beardline, hairLines, hairline, moustache } from './hair.ts';
import { bodyEdits, TORSO } from './torso.ts';

function creases(): IntendedCrease[] {
  const { skin } = bustEdits(HUMAN_BUST, 2, 0);
  const scalp = bustScalp(HUMAN_BUST, 0);
  const body = sculptField(bodyEdits(), {
    color: SPEC.skin,
    mirror: 'y',
  }).field;
  const headBox: [[number, number, number], [number, number, number]] = [
    [L.back - 0.02, -0.12, L.mz - 0.06 * H],
    [L.gx + 0.04, 0.12, L.crown + 0.02],
  ];
  const ring = collarRing(skin.field);
  // Lock lines lie on the hair: project them onto the scalp pushed out by the mass's thickness.
  const onHair = (line: V[], t: number): V[] => line.map((p) => sc.off(p, t));
  const sc = surface(scalp);
  return [
    // Every garment edge the cloth tailoring (clothes.ts) stands off the layer beneath.
    ...outfitCreases(skin),
    ...skullCreases(SK, H),
    ...torsoCreases(L, TORSO),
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
    ...PARTS.flatMap((part) =>
      ringCreases(`collar_${part}`, part, ring, 0.025, 'the shirt collar’s roll on the neck seam'),
    ),
    ...creaseCurve('scar', 'head', scarLine(), 0.012, 'the old scar through the brow’s tail'),
    ...edgeCreases(
      'mantle_edge',
      'mantle',
      body,
      mantleRegion,
      [
        [-0.3, -0.35, 0.08],
        [0.3, 0.35, L.mz],
      ],
      0.025,
      'the mantle’s edge standing 16 mm off the tunic',
    ),
    // Where the mantle's back panel, hanging clear of the body, turns the corner of the arm's cut.
    ...creaseCurve(
      'mantle_back',
      'mantle',
      [
        [-0.06, TORSO.shoulders + 0.008, 0.28],
        [-0.06, TORSO.shoulders + 0.008, 0.18],
      ],
      0.028,
      'the hanging back panel turning onto the arm’s cut',
      true,
    ),
    ...cutCreases(body, TORSO.cutZ),
    ...creaseAt('brooch', 'brooch', BROOCH, 0.02, 'ring and boss of the brooch', true),
  ];
}

// (Made on first read, by a compile: importing the recipe must stay cheap.)
export const HUMAN_CREASES: readonly IntendedCrease[] = lazyList(creases);
