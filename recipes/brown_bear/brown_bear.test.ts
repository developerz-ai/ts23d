// The brown bear's own tests: sourced numbers on the skeleton familyMember built from the wolf,
// the ursid swap (plantigrade, five toes on every foot), Wikidata's mass recorded as a cross-check,
// and the plantigrade gait: before gait-swing knew a sole from a paw, the fore sole sank 17 cm.

import { describe, expect, it } from 'bun:test';
import { creaturePlan, dmath, gaitFindings, type Vec3 } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { clawRoots } from '../_lib/creature/claw-fixtures.ts';
import { cover, farLocks, onLeg, standing, waistOf } from '../_lib/creature/coat-fixtures.ts';
import { BEAR, brown_bear, MASS_CONFLICTS, REAL, WIKIDATA_MASS } from './brown_bear.ts';

const SLOW = 120_000;
const dist = (a: Vec3, b: Vec3): number => dmath.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

describe('Eurasian brown bear from the wolf family (Wikipedia: Brown bear; Wikidata Q36341)', () => {
  const { bones } = creaturePlan(BEAR);

  it('head + body 2.05 m (±2 %), plantigrade, five toes on every foot', () => {
    expect(Math.abs(dist(bones.nose, bones.tailRoot) - REAL.headBody) / REAL.headBody).toBeLessThan(
      0.02,
    );
    expect(bones.stance).toBe('plantigrade');
    for (const l of bones.legs) expect([l.toes, l.dewclaws]).toEqual([5, 0]);
  });

  it('Wikidata mass (500 kg, no qualifier) agrees with the declared 400 kg within 25 %', () => {
    expect(WIKIDATA_MASS).toBe(500);
    expect(MASS_CONFLICTS).toEqual([]);
  });

  it(
    'walks, trots and gallops without the sole sinking or sliding (plantigrade swing)',
    () => {
      const c = compiled(brown_bear, 2);
      expect(c.clips?.map((k) => k.name)).toContain('walk');
      expect(gaitFindings(c)).toEqual([]);
    },
    SLOW,
  );
});

describe('the bear’s ears', () => {
  const { bones } = creaturePlan(BEAR);
  it(
    'stand off the skull’s upper corners as round shells, wider apart than the crown between them',
    () => {
      const head = compiled(brown_bear, 1).parts.find((p) => p.name === 'head')?.mesh;
      const h = bones.head;
      const P = head?.positions ?? new Float32Array();
      // Head part frame: pitched about the atlas; back to head-local heights.
      const [c, s] = [dmath.cos(h.pitch), dmath.sin(h.pitch)];
      let top = 0;
      let crown = 0;
      let reach = 0;
      for (let i = 0; i < P.length; i += 3) {
        const z = s * (P[i] ?? 0) + c * (P[i + 2] ?? 0);
        const y = Math.abs(P[i + 1] ?? 0);
        top = Math.max(top, z);
        if (y < 0.1 * h.width) crown = Math.max(crown, z);
      }
      for (let i = 0; i < P.length; i += 3)
        if (s * (P[i] ?? 0) + c * (P[i + 2] ?? 0) > crown)
          reach = Math.max(reach, Math.abs(P[i + 1] ?? 0));
      // 13.5 cm of ear, its root in the skull: most of it clears the crown.
      expect(top - crown).toBeGreaterThan(0.45 * REAL.ear);
      expect(reach).toBeGreaterThan(h.width * 0.35);
    },
    SLOW,
  );
});

describe('the coat covers the hide (LOD0)', () => {
  it(
    'half as much again on flank and shoulder (once before, with skin between the cards)',
    () => {
      const flank = (p: Vec3): boolean =>
        p[0] > -0.6 && p[0] < 0.7 && p[2] > 0.66 && p[2] < 0.99 && Math.abs(p[1]) > 0.02;
      expect(cover(brown_bear, flank)).toBeGreaterThan(1.4);
    },
    SLOW,
  );
});

describe('the lower legs', () => {
  const { bones } = creaturePlan(BEAR);
  const H = bones.height;

  it(
    'wear hair that stands on the hide down to the wrist and heel (0.58 and 0.53 before)',
    () => {
      for (const { joints } of bones.legs)
        expect(standing(brown_bear, onLeg(joints, [0.15 * H, 0.26 * H], 0.14 * H))).toBeGreaterThan(
          0.8,
        );
    },
    SLOW,
  );

  it(
    'narrow above the wrist and the heel (0.94 on the foreleg before: a pillar)',
    () => {
      for (const { joints } of bones.legs) expect(waistOf(brown_bear, joints)).toBeLessThan(0.9);
    },
    SLOW,
  );

  it('break the far outline with locks on chest and belly, not the back alone', () => {
    expect(farLocks(brown_bear, (p) => p[0] > 0.65 && p[2] < 0.8 * H)).toBeGreaterThan(20);
    expect(farLocks(brown_bear, (p) => Math.abs(p[0]) < 0.35 && p[2] < 0.6 * H)).toBeGreaterThan(
      20,
    );
  });
});

describe('the claws at LOD1', () => {
  it('are rooted in the toes, the outer ones too (they hung 24 mm clear of the paw)', () => {
    const roots = clawRoots(brown_bear, 1);
    expect(roots.length).toBeGreaterThanOrEqual(20);
    expect(Math.max(...roots)).toBeLessThan(0);
  });
});
