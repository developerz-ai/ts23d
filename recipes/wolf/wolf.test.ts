// The wolf's own tests: the sourced numbers (README table) held against the skeleton the kind
// built and the compiled mesh (head-body, tail, withers, mass), standing and balance, LOD2 keeping
// the outline. Heavy-ish (LOD1 compiles): `bun test recipes/wolf`.

import { describe, expect, it } from 'bun:test';
import {
  compile,
  creaturePlan,
  dmath,
  massProperties,
  type Vec3,
  worldMeshes,
} from '@developerz.ai/ts23d';
import {
  assertCentreOfMassInside,
  assertLodSilhouette,
  assertUprightOnGround,
} from '@developerz.ai/ts23d/testing';
import { clawRoots } from '../_lib/creature/claw-fixtures.ts';
import { REAL, WOLF, wolf } from './wolf.ts';

const SLOW = 120_000;
const dist = (a: Vec3, b: Vec3): number => dmath.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const within = (v: number, real: number, tol: number): void => {
  expect(v).toBeGreaterThan(real * (1 - tol));
  expect(v).toBeLessThan(real * (1 + tol));
};

describe('real numbers (Wikipedia: Wolf)', () => {
  const { bones, biology } = creaturePlan(WOLF);

  it('refuses a 40 kg wolf on twig legs before sculpting anything', () => {
    expect(() => creaturePlan({ ...WOLF, build: { ...WOLF.build, limbs: 0.3 } })).toThrow(
      'allometry',
    );
  });

  it('head + body 1.15 m nose → tail root (±2%), tail 0.42 m along its curve (±5%)', () => {
    within(dist(bones.nose, bones.tailRoot), REAL.headBody, 0.02);
    let tail = 0;
    for (let i = 1; i < bones.tail.length; i++)
      tail += dist(bones.tail[i]?.at ?? [0, 0, 0], bones.tail[i - 1]?.at ?? [0, 0, 0]);
    within(tail, REAL.tail, 0.05);
  });

  it('limbs carry the declared 40 kg (Campione & Evans band ×0.5–×2.5)', () => {
    within(biology.limbMass ?? 0, REAL.mass, 0.5);
  });

  it(
    'withers in the sourced 0.80–0.85 m (+1 cm mane): the top of the body over the fore paws',
    () => {
      const c = compile(wolf, { lod: 1 });
      const body = worldMeshes(c.parts).get('body');
      const fore = bones.legs.find((l) => l.name === 'fore')?.foot[0] ?? 0;
      let top = 0;
      const P = body?.positions ?? new Float32Array();
      for (let i = 0; i < P.length; i += 3)
        if (Math.abs((P[i] ?? 0) - (fore - 0.08)) < 0.03 && Math.abs(P[i + 1] ?? 1) < 0.03)
          top = Math.max(top, P[i + 2] ?? 0);
      expect(top).toBeGreaterThan(0.8);
      expect(top).toBeLessThan(0.86);
    },
    SLOW,
  );

  it(
    'volume × furred density weighs 30–60 kg (the sourced adult range)',
    () => {
      const m = massProperties(compile(wolf, { lod: 1 })).mass;
      expect(m).toBeGreaterThan(30);
      expect(m).toBeLessThan(60);
    },
    SLOW,
  );
});

describe('canid biology (docs/research/animal-anatomy.md)', () => {
  const { bones } = creaturePlan(WOLF);
  const fore = bones.legs.find((l) => l.name === 'fore');
  const hind = bones.legs.find((l) => l.name === 'hind');

  it('5 digits on the fore paw (4 toes + the dewclaw), 4 on the hind', () => {
    expect([fore?.toes, fore?.dewclaws]).toEqual([4, 1]);
    expect([hind?.toes, hind?.dewclaws]).toEqual([4, 0]);
  });

  it(
    'the forelegs carry 55–66 % of the standing weight (dogs 60.4 %, PubMed 32363786)',
    () => {
      const com = massProperties(compile(wolf, { lod: 2 })).centerOfMass;
      const xf = fore?.foot[0] ?? 0;
      const xh = hind?.foot[0] ?? 0;
      const share = (com[0] - xh) / (xf - xh);
      expect(share).toBeGreaterThan(0.55);
      expect(share).toBeLessThan(0.66);
    },
    SLOW,
  );
});

describe('coat (WOLF_WILD)', () => {
  /** Widest |y| of a part's world mesh, metres, and its triangle count. */
  const fur = (lod: 0 | 1 | 2): { y: number; tris: number } => {
    const m = worldMeshes(compile(wolf, { lod }).parts).get('fur');
    let y = 0;
    for (let i = 1; i < (m?.positions.length ?? 0); i += 3)
      y = Math.max(y, Math.abs(m?.positions[i] ?? 0));
    return { y, tris: (m?.indices.length ?? 0) / 3 };
  };

  it(
    'the far mesh keeps a fringe of locks, and no card at any LOD leaves the 0.29 m coated width',
    () => {
      const far = fur(2);
      expect(far.tris).toBeGreaterThan(60);
      expect(far.tris).toBeLessThan(400);
      for (const lod of [0, 1, 2] as const) expect(fur(lod).y).toBeLessThanOrEqual(0.148);
    },
    SLOW,
  );
});

describe('stance and outline', () => {
  it('stands on the ground at every LOD', () => void assertUprightOnGround(wolf), SLOW);
  it(
    'centre of mass over the four paws',
    () => void assertCentreOfMassInside(wolf, { lods: [1] }),
    SLOW,
  );
  it('LOD2 keeps the LOD0 outline', () => void assertLodSilhouette(wolf, 0.85), SLOW);
});

describe('the claws at LOD1', () => {
  it('are rooted in the toes, the outer ones too (they hung 3.9 mm clear of the paw)', () => {
    const roots = clawRoots(wolf, 1);
    expect(roots.length).toBeGreaterThanOrEqual(18);
    expect(Math.max(...roots)).toBeLessThan(0);
  });
});
