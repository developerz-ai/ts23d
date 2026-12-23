// The fox's own tests: the sourced numbers held against the skeleton familyMember built from the
// wolf, the canid biology it keeps, and the fox's own marks (white brush tip, black ear backs).

import { describe, expect, it } from 'bun:test';
import {
  type Asset,
  type CreatureInfo,
  creaturePlan,
  dmath,
  gaitFindings,
  massProperties,
  type Vec3,
  worldMeshes,
} from '@developerz.ai/ts23d';
import { assertUprightOnGround, compiled } from '@developerz.ai/ts23d/testing';
import { clawRoots } from '../_lib/creature/claw-fixtures.ts';
import { cover, farLocks, onLeg, standing, waistOf } from '../_lib/creature/coat-fixtures.ts';
import { defineWildCreature } from '../_lib/creature/wild.ts';
import { WOLF } from '../_lib/creature/wolf-spec.ts';
import { FOX, FOX_DATA, FOX_WILD, fox, REAL } from './fox.ts';

const SLOW = 120_000;
const dist = (a: Vec3, b: Vec3): number => dmath.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

describe('red fox from the wolf family (Wikipedia: Red fox; Wikidata Q8332)', () => {
  const { bones } = creaturePlan(FOX);

  it('refuses a fox in grams before sculpting anything', () => {
    expect(() => creaturePlan({ ...FOX, mass: 6000 })).toThrow();
  });

  it('shoulder is the pinned Wikidata height; head + body 0.72 m (±2 %)', () => {
    expect(REAL.shoulder).toBe(0.425);
    expect(FOX_DATA.qid).toBe('Q8332');
    const hb = dist(bones.nose, bones.tailRoot);
    expect(Math.abs(hb - REAL.headBody) / REAL.headBody).toBeLessThan(0.02);
  });

  it('carries the sourced 11 cm ear (the face override used to drop it to the kind’s 6 cm)', () => {
    // Measured on the built rig (ear bone: base → tip), not read back from the spec's ratio.
    const ears = (compiled(fox, 2).skeleton?.bones ?? []).filter((b) => /^ear_[lr]$/.test(b.name));
    expect(ears.length).toBe(2);
    for (const e of ears)
      expect(Math.abs(dist(e.head, e.tail) - REAL.ear) / REAL.ear).toBeLessThan(0.02);
    expect(REAL.ear).toBeGreaterThanOrEqual(0.077);
    expect(REAL.ear).toBeLessThanOrEqual(0.125);
  });

  it('is the wolf skeleton: same bones and legs, canid digits 5 fore / 4 hind', () => {
    const w = creaturePlan(WOLF).bones;
    expect(bones.legs.map((l) => l.name)).toEqual(w.legs.map((l) => l.name));
    const fore = bones.legs.find((l) => l.name === 'fore');
    expect([fore?.toes, fore?.dewclaws]).toEqual([4, 1]);
  });

  it(
    'weighs within ±30 % of 7.5 kg (volume × furred density), stands, and its gaits do not slide',
    () => {
      const c = compiled(fox, 2);
      const m = massProperties(compiled(fox, 1)).mass;
      expect(m).toBeGreaterThan(REAL.mass * 0.7);
      expect(m).toBeLessThan(REAL.mass * 1.3);
      expect(gaitFindings(c)).toEqual([]);
      assertUprightOnGround(fox);
    },
    SLOW,
  );

  it(
    'paints the white brush tip on the far body (the LOD2 colour blocks once overwrote it)',
    () => {
      const seen: CreatureInfo[] = [];
      const spy = defineWildCreature(
        { name: 'fox_tip', spec: FOX },
        {
          ...FOX_WILD,
          base: (i) => {
            seen.push(i);
            const own = FOX_WILD.base?.(i);
            if (!own) throw new Error('FOX_WILD has no base paint');
            return own;
          },
        },
      );
      compiled(spy, 2);
      const got = seen[0];
      if (!got) throw new Error('base paint never built');
      const paint = FOX_WILD.base?.(got);
      if (!paint) throw new Error('FOX_WILD has no base paint');
      const end = got.bones.tail[got.bones.tail.length - 1]?.at;
      if (!end) throw new Error('no tail');
      const coat = FOX.colours.coat;
      const tip = FOX.colours.tailTip ?? coat;
      const off = (c: Vec3): number => dmath.hypot(c[0] - tip[0], c[1] - tip[1], c[2] - tip[2]);
      for (const n of [
        [0, 0, 1],
        [0, 1, 0],
        [0, 0, -1],
      ] as Vec3[]) {
        const c = paint({ p: end, n, c: coat, lod: 2, part: 'body' });
        expect(off(c)).toBeLessThan(0.05);
      }
    },
    SLOW,
  );
});

/** The way the left ear's cup opens, as the kind built it. */
let cup: Vec3 | undefined;
const probe = defineWildCreature(
  { name: 'fox_probe', spec: FOX },
  {
    ...FOX_WILD,
    base: (info) => {
      cup = info.bare.ear?.face;
      return FOX_WILD.base?.(info) ?? ((q) => q.c);
    },
  },
);

/** Blue-white vertices, as snow was painted, and all of them: on the topline, on the ears' black backs
 *  (skin and hair; the cup in front holds pale hair, wild-ears.test.ts) and on the brush short of its own white tip. Red fur has at most half as much blue as red. */
function flecks(
  asset: Asset,
): Record<'topline' | 'ears' | 'brush', { white: number; seen: number }> {
  const { bones } = creaturePlan(FOX);
  compiled(probe, 1);
  const f = cup;
  if (!f) throw new Error('the fox has no ears');
  const a = compiled(asset, 1);
  const ears = (a.skeleton?.bones ?? []).filter((b) => /^ear_[lr]$/.test(b.name));
  const root = bones.tailRoot[0];
  const end = bones.tail.at(-1)?.at[0] ?? root;
  const zones = {
    topline: ([x, , z]: Vec3, part: string): boolean =>
      part === 'fur' && x >= root && x <= bones.head.atlas[0] && z >= bones.height * 0.84,
    ears: (p: Vec3, part: string): boolean =>
      part.startsWith('head') && ears.some((b) => dist(p, b.tail) < 0.9 * dist(b.head, b.tail)),
    brush: ([x, , z]: Vec3, part: string): boolean =>
      (part === 'fur' || part === 'body') && x < root && x > root + (end - root) * 0.7 && z > 0.2,
  };
  const out = {
    topline: { white: 0, seen: 0 },
    ears: { white: 0, seen: 0 },
    brush: { white: 0, seen: 0 },
  };
  for (const [part, m] of worldMeshes(a.parts))
    for (let i = 0; i < m.positions.length; i += 3) {
      const p: Vec3 = [m.positions[i] ?? 0, m.positions[i + 1] ?? 0, m.positions[i + 2] ?? 0];
      const white = (m.colors[i + 2] ?? 0) > 0.6 * (m.colors[i] ?? 0);
      const [nx, ny, nz] = [m.normals[i] ?? 0, m.normals[i + 1] ?? 0, m.normals[i + 2] ?? 0];
      const inside = nx * f[0] + ny * Math.sign(p[1]) * f[1] + nz * f[2] > 0;
      for (const k of ['topline', 'ears', 'brush'] as const)
        if (zones[k](p, part) && !(k === 'ears' && inside)) {
          out[k].seen++;
          if (white) out[k].white++;
        }
    }
  return out;
}

describe('the coat is fur, not paint', () => {
  /** The fox with snow back on it where `on` says. */
  const snowed = (name: string, on: (p: Vec3) => boolean): Asset =>
    defineWildCreature(
      { name, spec: FOX },
      {
        ...FOX_WILD,
        base: (info) => {
          const own = FOX_WILD.base?.(info);
          return (q) => (on(q.p) ? [0.8, 0.86, 0.95] : (own?.(q) ?? q.c));
        },
      },
    );

  it(
    'sees snow on the ear tips alone, and on the brush alone',
    () => {
      const { bones } = creaturePlan(FOX);
      const ears = flecks(
        snowed('fox_ears', (p) => p[0] > bones.head.atlas[0] + 0.02 && p[2] > bones.height * 1.2),
      );
      expect(ears.ears.white).toBeGreaterThan(20);
      expect(ears.topline.white + ears.brush.white).toBe(0);
      const x = bones.tailRoot[0];
      const brush = flecks(snowed('fox_brush', (p) => p[0] < x - 0.1 && p[0] > x - 0.15));
      expect(brush.brush.white).toBeGreaterThan(20);
      expect(brush.topline.white + brush.ears.white).toBe(0);
    },
    SLOW,
  );

  it(
    'no white fleck on the back, the ears or the brush: every hair there is still russet or black',
    () => {
      const { topline, ears, brush } = flecks(fox);
      expect(topline.seen).toBeGreaterThan(500);
      expect(topline.white / topline.seen).toBeLessThan(0.02);
      expect(ears.seen).toBeGreaterThan(300);
      expect(ears.white).toBe(0);
      expect(brush.seen).toBeGreaterThan(500);
      expect(brush.white).toBe(0);
    },
    SLOW,
  );
});

describe('the coat covers the hide (LOD0)', () => {
  it(
    'twice over on the shoulder, the widest part of it (1.2 before)',
    () => {
      const near = (p: Vec3): boolean =>
        dmath.hypot(p[0] - 0.2, p[2] - 0.27) < 0.04 && Math.abs(p[1]) > 0.02;
      expect(cover(fox, near)).toBeGreaterThan(2);
    },
    SLOW,
  );
});

describe('the lower legs', () => {
  const { bones } = creaturePlan(FOX);
  const H = bones.height;

  it(
    'wear hair that stands on the hide, elbow and hock to the pastern (0.03 and 0.07 before)',
    () => {
      for (const { joints } of bones.legs) {
        expect(standing(fox, onLeg(joints, [0.17 * H, 0.29 * H], 0.12 * H))).toBeGreaterThan(0.5);
        expect(standing(fox, onLeg(joints, [0.29 * H, 0.4 * H], 0.12 * H))).toBeGreaterThan(0.8);
      }
    },
    SLOW,
  );

  it(
    'are bones with joints at their ends, not tubes (0.89 on the foreleg before)',
    () => {
      for (const { joints } of bones.legs) expect(waistOf(fox, joints)).toBeLessThan(0.85);
    },
    SLOW,
  );

  it('break the far outline with locks on chest and belly, not the back alone', () => {
    expect(farLocks(fox, (p) => p[0] > 0.2 && p[2] < 0.75 * H)).toBeGreaterThan(20);
    expect(farLocks(fox, (p) => Math.abs(p[0]) < 0.12 && p[2] < 0.65 * H)).toBeGreaterThan(8);
  });
});

describe('the claws at LOD1', () => {
  it('are rooted in the toes, the outer ones too (they hung 2.7 mm clear of the paw)', () => {
    const roots = clawRoots(fox, 1);
    expect(roots.length).toBeGreaterThanOrEqual(18);
    expect(Math.max(...roots)).toBeLessThan(0);
  });
});
