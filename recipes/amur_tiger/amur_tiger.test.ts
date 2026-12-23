// The tiger's own tests: the real numbers README.md argues from (lengths, mass, limb allometry),
// stance, appendages that grow out of the body (ears, tail, claws, teeth, jaw), the eye-socket
// rules, LOD2 keeping LOD0's outline, and left/right symmetry of the form with asymmetric stripes.
// Heavy (LOD0 compiles): `bun test recipes/amur_tiger`.

import { describe, expect, it } from 'bun:test';
import {
  compile,
  dmath,
  massProperties,
  triBvh,
  type Vec3,
  worldMeshes,
} from '@developerz.ai/ts23d';
import {
  assertCentreOfMassInside,
  assertLodSilhouette,
  assertSymmetric,
  assertTouches,
  assertUprightOnGround,
} from '@developerz.ai/ts23d/testing';
import { cover, farLocks, onLeg, standing } from '../_lib/creature/coat-fixtures.ts';
import { v3 } from '../_lib/creature/curve.ts';
import { hit } from '../_lib/creature/probe.ts';
import { amur_tiger } from './amur_tiger.ts';
import {
  AREA_PER_VOLUME,
  allometry,
  EFFECTIVE_DENSITY,
  fieldVolume,
  headBodyLength,
  massFromLimbs,
  tailLength,
} from './biology.ts';
import { bodyField, hideMesh } from './body.ts';
import { gazeYaw } from './eyes.ts';
import { EYE } from './face.ts';
import { farStripes } from './far-stripes.ts';
import { headMeshes } from './head.ts';
import { legsLowpoly } from './legs.ts';
import { foreToes, hindToes } from './paws.ts';
import { HEAD, REAL } from './skeleton.ts';
import { farStripeLines } from './stripes.ts';
import { UPPER_CANINE } from './teeth.ts';
import { FORE_CHAIN, HIND_CHAIN } from './zones.ts';

const SLOW = 240_000;
const within = (v: number, real: number, tol: number): void => {
  expect(v).toBeGreaterThan(real * (1 - tol));
  expect(v).toBeLessThan(real * (1 + tol));
};

describe('the trunk from above', () => {
  it('the waist is at least four fifths of the ribs (it was an hourglass at 0.7)', () => {
    const f = bodyField(1);
    /** Widest half-width of the trunk, above the legs, over a stretch of the back. */
    const wide = (x: number): number => {
      let y = 0.4;
      const solid = (at: number): boolean => {
        for (let z = 0.6; z < 0.95; z += 0.01) if (f([x, at, z]) < 0) return true;
        return false;
      };
      while (y > 0 && !solid(y)) y -= 0.002;
      return y;
    };
    const span = (a: number, b: number): number[] =>
      Array.from({ length: 9 }, (_, i) => wide(a + ((b - a) * i) / 8));
    const waist = Math.min(...span(-0.45, 0.05));
    const ribs = Math.max(...span(0, 0.25));
    expect(waist / ribs).toBeGreaterThan(0.8);
  });
});

describe('the far coat', () => {
  const hide = hideMesh(2);

  it('carries narrow stripes on both sides: over ten a side, none wider than 9 cm', () => {
    const lines = farStripeLines(5);
    for (const side of [1, -1]) {
      const mine = lines.filter((l) => l.side === side);
      expect(mine.length).toBeGreaterThan(10);
      for (const l of mine) expect(2 * Math.max(...l.points.map((q) => q.w))).toBeLessThan(0.09);
    }
    // Laid outside the coat, facing out.
    const m = farStripes(bodyField(2), hide);
    for (let i = 0; i < m.positions.length; i += 3)
      expect((m.positions[i + 1] ?? 0) * (m.normals[i + 1] ?? 0)).toBeGreaterThan(-1e-3);
  });

  it('roots every stripe in the hide as it is meshed (13 hung up to 17 mm off it), its middle clear', () => {
    const skin = triBvh(hide);
    const m = farStripes(bodyField(2), hide);
    const pieces = new Map<number, number[]>();
    let first = 0;
    for (let t = 0; t < m.indices.length; t += 3) {
      const ids = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
      // A stripe's triangles share vertices; the next one starts above all of its own.
      if (Math.min(...ids) > Math.max(-1, ...(pieces.get(first) ?? []))) first = Math.min(...ids);
      pieces.set(first, [...(pieces.get(first) ?? []), ...ids]);
    }
    expect(pieces.size).toBeGreaterThan(20);
    for (const side of [1, -1]) {
      const mine = [...pieces.values()].filter((ids) =>
        ids.every((i) => (m.positions[i * 3 + 1] ?? 0) * side > 0),
      );
      expect(mine.length).toBeGreaterThan(10);
    }
    for (const ids of pieces.values()) {
      const off = ids.map((i) => {
        const p: Vec3 = [
          m.positions[i * 3] ?? 0,
          m.positions[i * 3 + 1] ?? 0,
          m.positions[i * 3 + 2] ?? 0,
        ];
        return skin.distance(p) * (skin.winding(p) > 0.5 ? -1 : 1);
      });
      // A corner of its top end, and its tip.
      expect(off[ids.indexOf(Math.min(...ids))]).toBeLessThan(0);
      expect(off[ids.indexOf(Math.max(...ids))]).toBeLessThan(0);
      expect(Math.max(...off)).toBeGreaterThan(0.005);
      expect(Math.max(...off)).toBeLessThan(0.015);
    }
  });
});

describe('the far legs', () => {
  it('shade as they lie where they are drawn in under the trunk (they kept a round tube’s normals)', () => {
    const legs = legsLowpoly((_, c) => c, bodyField(2));
    const at = (a: Float32Array, i: number): Vec3 => [
      a[i * 3] ?? 0,
      a[i * 3 + 1] ?? 0,
      a[i * 3 + 2] ?? 0,
    ];
    const place = (i: number): string =>
      at(legs.positions, i)
        .map((c) => Math.round(c * 1e5))
        .join();
    const round = new Map<string, Vec3>();
    for (let t = 0; t < legs.indices.length; t += 3) {
      const ids = [0, 1, 2].map((k) => legs.indices[t + k] ?? 0);
      const [a, b, c] = ids.map((i) => at(legs.positions, i)) as [Vec3, Vec3, Vec3];
      const face = v3.cross(v3.sub(b, a), v3.sub(c, a));
      for (const i of ids) round.set(place(i), v3.add(round.get(place(i)) ?? [0, 0, 0], face));
    }
    // Between the elbow and the tubes' flat ends inside the trunk; up to 21° off as they were.
    let seen = 0;
    for (let i = 0; i < legs.positions.length / 3; i++) {
      const z = legs.positions[i * 3 + 2] ?? 0;
      if (z < 0.46 || z > 0.6) continue;
      seen++;
      const mean = v3.norm(round.get(place(i)) ?? [0, 0, 1]);
      expect(v3.dot(mean, at(legs.normals, i))).toBeGreaterThan(0.996);
    }
    expect(seen).toBeGreaterThan(10);
  });
});

describe('real numbers', () => {
  it('fails on an impossible limb: a 1 cm bone circumference carries grams, not a tiger', () => {
    expect(massFromLimbs(10)).toBeLessThan(1);
  });

  it('head + body 1.95 m (±2%) and tail 0.99 m (±3%), Kerley et al. 2005', () => {
    within(headBodyLength(), REAL.headBody, 0.02);
    within(tailLength(), REAL.tail, 0.03);
  });

  it('union volume of the body sculpt (no double counting) × the furred density is in the sourced range', () => {
    const v = fieldVolume(bodyField(1), [-1, -0.32, 0], [1, 0.32, 1.05], 0.012);
    // Mazák 1981: wild males 180–306 kg.
    expect(v * EFFECTIVE_DENSITY).toBeGreaterThan(180);
    expect(v * EFFECTIVE_DENSITY).toBeLessThan(306);
  });

  it('the coat shell assumption holds: measured surface ÷ volume within 10% of AREA_PER_VOLUME', () => {
    const a = compile(amur_tiger, { lod: 1 });
    let area = 0;
    // The skin: strand cards and whiskers are hair on it, not coat surface.
    const hair = new Set(['fur', 'head_fur', 'whiskers']);
    for (const [name, m] of worldMeshes(a.parts)) {
      if (hair.has(name)) continue;
      const P = m.positions;
      const I = m.indices;
      for (let t = 0; t < I.length; t += 3) {
        const [i, j, k] = [(I[t] ?? 0) * 3, (I[t + 1] ?? 0) * 3, (I[t + 2] ?? 0) * 3];
        const u: Vec3 = [
          (P[j] ?? 0) - (P[i] ?? 0),
          (P[j + 1] ?? 0) - (P[i + 1] ?? 0),
          (P[j + 2] ?? 0) - (P[i + 2] ?? 0),
        ];
        const w: Vec3 = [
          (P[k] ?? 0) - (P[i] ?? 0),
          (P[k + 1] ?? 0) - (P[i + 1] ?? 0),
          (P[k + 2] ?? 0) - (P[i + 2] ?? 0),
        ];
        area += v3.len(v3.cross(u, w)) / 2;
      }
    }
    const volume = massProperties(a).computedMass / EFFECTIVE_DENSITY;
    within(area / volume, AREA_PER_VOLUME, 0.1);
  });

  it('the compiled mass (QA mass gate inputs) is within the declared ±25% of 243 kg', () => {
    const m = massProperties(compile(amur_tiger, { lod: 1 })).computedMass;
    within(m, REAL.mass, 0.25);
  });

  it('leg allometry: humerus + femur carry a tiger (Campione & Evans 2012), not a cat or a horse', () => {
    const a = allometry(bodyField(1));
    // A tiger's limbs predict ~150–350 kg; deer legs would predict tens of kg.
    expect(a.mass).toBeGreaterThan(REAL.mass * 0.6);
    expect(a.mass).toBeLessThan(REAL.mass * 1.6);
  });
});

describe('stance', () => {
  it(
    'stands on its four paws',
    () => {
      assertUprightOnGround(amur_tiger, { lods: [1] });
    },
    SLOW,
  );
  it(
    'centre of mass over the feet',
    () => {
      assertCentreOfMassInside(amur_tiger, { lods: [1] });
    },
    SLOW,
  );
});

describe('appendages grow out of the body', () => {
  it(
    'ears touch the head, the tail its stump, claws the toes, the jaw the head, at LOD0–1',
    () => {
      for (const s of ['l', 'r']) assertTouches(amur_tiger, `ear_${s}`, 'head', { lods: [0, 1] });
      assertTouches(amur_tiger, 'tail', 'body', { lods: [0, 1, 2] });
      assertTouches(amur_tiger, 'claws', 'body', { lods: [0, 1] });
      assertTouches(amur_tiger, 'jaw', 'head', { lods: [0, 1] });
    },
    SLOW,
  );

  it('upper canines are rooted in the gum (root inside the head sculpt)', () => {
    const f = headMeshes(1).field;
    expect(f(UPPER_CANINE.root)).toBeLessThan(-0.002);
    expect(f([UPPER_CANINE.root[0], -UPPER_CANINE.root[1], UPPER_CANINE.root[2]])).toBeLessThan(
      -0.002,
    );
  });

  it('every claw starts inside its toe', () => {
    const f = bodyField(0);
    for (const t of [...foreToes(), ...hindToes()]) {
      const base = v3.add(t.at, [t.dir[0] * t.r * 0.55, t.dir[1] * t.r * 0.55, -t.r * 0.05]);
      expect(f(base)).toBeLessThan(0);
    }
  });
});

describe('eyes sit in sockets', () => {
  const f = headMeshes(0).field;
  const c = EYE.centre;
  const r = EYE.r;
  const blocked = (dir: Vec3, reach: number): boolean => hit(f, c, dir, reach, 0.001) !== null;

  it('the orbit encloses the back of the ball (≥ 90% of rearward rays meet bone within 1.8 r)', () => {
    let n = 0;
    let k = 0;
    for (let a = 0; a < 12; a++)
      for (let b = 1; b < 6; b++) {
        const th = (b / 6) * Math.PI;
        const ph = (a / 12) * Math.PI * 2;
        const d: Vec3 = [
          -Math.abs(dmath.cos(th)) - 0.2,
          dmath.sin(th) * dmath.cos(ph),
          dmath.sin(th) * dmath.sin(ph),
        ];
        n++;
        if (blocked(v3.norm(d), r * 1.8)) k++;
      }
    expect(k / n).toBeGreaterThanOrEqual(0.9);
  });

  it('the pupil looks out unobstructed, and the upper lid covers the top of the ball', () => {
    expect(blocked([1, 0, 0], r * 2.5)).toBe(false);
    expect(blocked(v3.norm([0.35, 0, 1]), r * 1.6)).toBe(true);
  });

  it('gaze converges (never wall-eyed): left yaws inward, right mirrors it', () => {
    expect(gazeYaw(1)).toBeLessThanOrEqual(0);
    expect(gazeYaw(-1)).toBeCloseTo(-gazeYaw(1), 9);
  });

  it('eyes sit at half the head height under the brow (head-local z between muzzle and crown)', () => {
    expect(c[2]).toBeGreaterThan(HEAD.mouthZ);
    expect(c[2]).toBeLessThan(HEAD.cranium[2] + 0.05);
  });
});

describe('LOD and symmetry', () => {
  it(
    'LOD2 keeps ≥ 90% of the LOD0 outline from the front and the side',
    () => {
      assertLodSilhouette(amur_tiger, 0.9, { views: ['+X', '-Y'] });
    },
    SLOW,
  );

  it(
    'the form mirrors left/right within 5 mm, but the stripes do not',
    () => {
      const a = compile(amur_tiger, { lod: 1 });
      assertSymmetric(a, 'y', 0.005, { parts: ['body', 'head', 'jaw'] });
      // Colour: compare each body vertex with its mirror twin (the sculpt grid is snapped
      // symmetric, so twins exist); real tigers' flanks differ, so many must differ.
      const m = worldMeshes(a.parts).get('body');
      expect(m).toBeDefined();
      if (!m) return;
      const key = (x: number, y: number, z: number): string =>
        `${Math.round(x * 2000)},${Math.round(y * 2000)},${Math.round(z * 2000)}`;
      const at = new Map<string, number>();
      const P = m.positions;
      for (let i = 0; i < P.length / 3; i++)
        at.set(key(P[i * 3] ?? 0, P[i * 3 + 1] ?? 0, P[i * 3 + 2] ?? 0), i);
      let pairs = 0;
      let differ = 0;
      const C = m.colors;
      for (let i = 0; i < P.length / 3; i++) {
        if ((P[i * 3 + 1] ?? 0) <= 0.01) continue;
        const j = at.get(key(P[i * 3] ?? 0, -(P[i * 3 + 1] ?? 0), P[i * 3 + 2] ?? 0));
        if (j === undefined) continue;
        pairs++;
        const d =
          Math.abs((C[i * 3] ?? 0) - (C[j * 3] ?? 0)) +
          Math.abs((C[i * 3 + 1] ?? 0) - (C[j * 3 + 1] ?? 0));
        if (d > 0.1) differ++;
      }
      expect(pairs).toBeGreaterThan(1000);
      expect(differ / pairs).toBeGreaterThan(0.05);
    },
    SLOW,
  );
});

describe('the coat covers the hide (LOD0)', () => {
  it(
    'on the point of the shoulder too, where the width box threw the cards away (0.09 before)',
    () => {
      const near =
        (x: number, z: number, r: number) =>
        (p: Vec3): boolean =>
          dmath.hypot(p[0] - x, p[2] - z) < r && Math.abs(p[1]) > 0.02;
      expect(cover(amur_tiger, near(0.45, 0.6, 0.06))).toBeGreaterThan(1);
      expect(cover(amur_tiger, near(0, 0.72, 0.15))).toBeGreaterThan(1);
    },
    SLOW,
  );
});

describe('the lower legs and the far coat', () => {
  it(
    'wear hair that stands on the hide from the elbow and hock to the pastern (0.37 and 0.54 before)',
    () => {
      for (const chain of [FORE_CHAIN, HIND_CHAIN])
        expect(standing(amur_tiger, onLeg(chain, [0.14, 0.25], 0.11))).toBeGreaterThan(0.7);
    },
    SLOW,
  );

  it('break the far outline with locks on chest and belly (a bare shell before)', () => {
    expect(farLocks(amur_tiger, (p) => p[0] > 0.4 && p[2] < 0.75)).toBeGreaterThan(8);
    expect(farLocks(amur_tiger, (p) => Math.abs(p[0]) < 0.4 && p[2] < 0.62)).toBeGreaterThan(15);
  });
});
