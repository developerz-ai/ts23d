// The default plan, pinned bone by bone. The model-tier hybrids (recipes/wolf_hybrid, bear_hybrid)
// fit a generated mesh to this skeleton and to the trunk masses' places, lengths and heights
// (`planCapsules`), and their Blender steps are cached under a hash of that fit. Their raw source
// meshes are not in the repository, so a bone moved by a millimetre leaves both unbuildable
// (T3D_NEURAL_MISSING), with nothing in this folder failing. A better shape goes into the flesh:
// mass widths, muscles, the head's own forms. A better skeleton comes as an option of the spec whose
// default is these numbers.

import { describe, expect, it } from 'bun:test';
import type { Vec3 } from '../core/index.ts';
import type { Bones } from './creature-bones.ts';
import { creatureArmature } from './creature-clips.ts';
import { FAMILY_PRESETS } from './creature-families.ts';
import { creaturePlan } from './creature-plan.ts';
import type { CreatureSpec } from './creature-spec.ts';
import { planCapsules } from './model-flesh.ts';

const colours: CreatureSpec['colours'] = {
  coat: [0.5, 0.45, 0.4],
  nose: [0.02, 0.02, 0.02],
  iris: [0.6, 0.4, 0.1],
  keratin: [0.1, 0.09, 0.08],
};
/** What places a bone in the hybrid wolf's spec (recipes never import each other, nor we them). */
const WOLF: CreatureSpec = {
  skeleton: 'quadruped',
  family: 'canid',
  stance: 'digitigrade',
  mass: 40,
  length: 1.15,
  height: 0.8,
  head: 0.265,
  neck: 0.28,
  tail: 0.42,
  build: { depth: 0.5, width: 0.55, limbs: 1, tailGirth: 3.2, ruff: 0.04, tuck: 0.66 },
  face: { preset: 'canid', muzzle: 0.48, width: 0.55, ears: 'erect', earLength: 0.1 / 0.265 },
  coat: 0.03,
  colours,
  pose: { head: 12, neck: 40, tail: 'hang' },
};
/** …and the hybrid bear's: the ursid preset at its numbers. */
const BEAR: CreatureSpec = {
  skeleton: 'quadruped',
  family: 'ursid',
  stance: FAMILY_PRESETS.ursid.stance,
  mass: 250,
  length: 1.7,
  height: 1,
  head: 0.4,
  neck: 0.204,
  tail: 0.1,
  build: { ...FAMILY_PRESETS.ursid.build, ruff: 0.045 },
  face: { ...FAMILY_PRESETS.ursid.face, width: 0.62, muzzle: 0.38 },
  coat: 0.045,
  colours,
  pose: FAMILY_PRESETS.ursid.pose,
};

/** Left and midline bones, head then tail; then the trunk masses the mesh is registered onto, both
 *  ends and the radius. Metres. */
const WOLF_PLAN = `
  spine_0 -0.324730 0.000000 0.736000 -0.262282 0.000000 0.766400
  spine_1 -0.262282 0.000000 0.766400 -0.012490 0.000000 0.760000
  spine_2 -0.012490 0.000000 0.760000 0.299751 0.000000 0.800000
  scapula_l 0.297793 0.074800 0.704000 0.380933 0.074800 0.560000
  neck_0 0.363751 0.000000 0.632000 0.492446 0.000000 0.739988
  neck_1 0.492446 0.000000 0.739988 0.578243 0.000000 0.811981
  head 0.578243 0.000000 0.811981 0.806022 0.000000 0.736473
  jaw 0.615589 0.000000 0.788844 0.766997 0.000000 0.733863
  tail_0 -0.324730 0.000000 0.736000 -0.361064 0.000000 0.637513
  tail_1 -0.361064 0.000000 0.637513 -0.375975 0.000000 0.587175
  tail_2 -0.375975 0.000000 0.587175 -0.399142 0.000000 0.484789
  tail_3 -0.399142 0.000000 0.484789 -0.407355 0.000000 0.432935
  tail_4 -0.407355 0.000000 0.432935 -0.416960 0.000000 0.328400
  fore_l_0 0.380933 0.074800 0.560000 0.281016 0.080784 0.424000
  fore_l_1 0.281016 0.080784 0.424000 0.305996 0.072556 0.104000
  fore_l_2 0.305996 0.072556 0.104000 0.313643 0.072556 0.044000
  fore_l_3 0.313643 0.072556 0.044000 0.375216 0.072556 0.022000
  hind_l_0 -0.243548 0.074800 0.648000 -0.156120 0.083776 0.400000
  hind_l_1 -0.156120 0.083776 0.400000 -0.324730 0.074800 0.224000
  hind_l_2 -0.324730 0.074800 0.224000 -0.317082 0.072556 0.044000
  hind_l_3 -0.317082 0.072556 0.044000 -0.255510 0.072556 0.022000
  ear_l 0.630133 0.043725 0.844014 0.626821 0.079902 0.937182
  fore_l_0_mid 0.380933 0.074800 0.560000 0.355954 0.076296 0.526000
  fore_l_1_mid 0.281016 0.080784 0.424000 0.287261 0.078727 0.344000
  fore_l_2_mid 0.305996 0.072556 0.104000 0.307908 0.072556 0.089000
  hind_l_0_mid -0.243548 0.074800 0.648000 -0.221691 0.077044 0.586000
  hind_l_1_mid -0.156120 0.083776 0.400000 -0.198273 0.081532 0.356000
  hind_l_2_mid -0.324730 0.074800 0.224000 -0.322818 0.074239 0.179000
  cap 0.224813 0.000000 0.572000 0.224813 0.000000 0.572000 0.200000
  cap -0.105303 0.000000 0.628000 0.055344 0.000000 0.628000 0.132000
  cap -0.243548 0.000000 0.622400 -0.243548 0.000000 0.622400 0.144000
`;
const BEAR_PLAN = `
  spine_0 -0.545669 0.000000 0.904000 -0.440733 0.000000 0.958000
  spine_1 -0.440733 0.000000 0.958000 -0.020987 0.000000 0.950000
  spine_2 -0.020987 0.000000 0.950000 0.503695 0.000000 1.000000
  scapula_l 0.515401 0.173400 0.856000 0.640112 0.173400 0.640000
  neck_0 0.583695 0.000000 0.748000 0.700104 0.000000 0.785824
  neck_1 0.700104 0.000000 0.785824 0.777710 0.000000 0.811039
  head 0.777710 0.000000 0.811039 1.107730 0.000000 0.661751
  jaw 0.840652 0.000000 0.763991 1.047999 0.000000 0.661728
  tail_0 -0.545669 0.000000 0.904000 -0.557926 0.000000 0.882226
  tail_1 -0.557926 0.000000 0.882226 -0.562960 0.000000 0.870785
  tail_2 -0.562960 0.000000 0.870785 -0.570733 0.000000 0.847038
  tail_3 -0.570733 0.000000 0.847038 -0.573439 0.000000 0.834834
  tail_4 -0.573439 0.000000 0.834834 -0.576430 0.000000 0.810027
  fore_l_0 0.640112 0.173400 0.640000 0.472214 0.187272 0.430000
  fore_l_1 0.472214 0.187272 0.430000 0.514188 0.168198 0.070000
  fore_l_2 0.514188 0.168198 0.070000 0.544494 0.168198 0.055000
  fore_l_3 0.544494 0.168198 0.055000 0.686004 0.168198 0.027500
  hind_l_0 -0.409252 0.173400 0.772000 -0.262341 0.194208 0.500000
  hind_l_1 -0.262341 0.194208 0.500000 -0.545669 0.173400 0.060000
  hind_l_2 -0.545669 0.173400 0.060000 -0.515364 0.168198 0.055000
  hind_l_3 -0.515364 0.168198 0.055000 -0.373853 0.168198 0.027500
  ear_l 0.875334 0.074400 0.854680 0.880489 0.103342 0.929083
  fore_l_0_mid 0.640112 0.173400 0.640000 0.598137 0.176868 0.587500
  fore_l_1_mid 0.472214 0.187272 0.430000 0.482707 0.182504 0.340000
  fore_l_2_mid 0.514188 0.168198 0.070000 0.521765 0.168198 0.066250
  hind_l_0_mid -0.409252 0.173400 0.772000 -0.372524 0.178602 0.704000
  hind_l_1_mid -0.262341 0.194208 0.500000 -0.333173 0.189006 0.390000
  hind_l_2_mid -0.545669 0.173400 0.060000 -0.538093 0.172100 0.058750
  cap 0.341975 0.000000 0.665000 0.413567 0.000000 0.665000 0.300000
  cap -0.122758 0.000000 0.674000 0.038809 0.000000 0.674000 0.276000
  cap -0.409252 0.000000 0.742000 -0.409252 0.000000 0.742000 0.216000
`;

const round = (v: number): string => (Math.abs(v) < 5e-7 ? 0 : v).toFixed(6);
const line = (name: string, ...ends: readonly (Vec3 | number)[]): string =>
  [name, ...ends.flat().map(round)].join(' ');

function plan(s: CreatureSpec, bones: Bones = creaturePlan(s).bones): string[] {
  return [
    ...creatureArmature(bones, s)
      .bones.filter((b) => !/_r(_|$)/.test(b.name))
      .map((b) => line(b.name, b.head, b.tail)),
    ...planCapsules(bones)
      .slice(0, bones.trunk.length)
      .map((c) => line('cap', c.a, c.b, c.r1 ?? 0)),
  ];
}
const pinned = (text: string): string[] =>
  text
    .trim()
    .split('\n')
    .map((l) => l.trim());

describe('the default plan, which the hybrids are fitted to and cached under', () => {
  it('sees a croup raised by 1.2 % of the shoulder height, the edit that broke both hybrids', () => {
    const { bones } = creaturePlan(WOLF);
    const spine = bones.spine.map((p, i): Vec3 => (i === 1 ? [p[0], p[1], p[2] + 0.0096] : p));
    const off = plan(WOLF, { ...bones, spine }).filter((l) => !pinned(WOLF_PLAN).includes(l));
    expect(off.map((l) => l.split(' ')[0])).toEqual(['spine_0', 'spine_1']);
  });
  it('the canid: every bone and trunk mass where wolf_hybrid was fitted', () => {
    expect(plan(WOLF)).toEqual(pinned(WOLF_PLAN));
  });
  it('the ursid: every bone and trunk mass where bear_hybrid was fitted', () => {
    expect(plan(BEAR)).toEqual(pinned(BEAR_PLAN));
  });
});
