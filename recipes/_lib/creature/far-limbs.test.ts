// far-limbs.ts: a far leg shows its joints in the outline, for the triangles it had. The kind's own far
// legs are the failing case: a pipe on the wolf, and on the bear five rings inside the foot, one of them
// under the ground.

import { describe, expect, it } from 'bun:test';
import {
  type Bones,
  type CreatureSpec,
  creaturePlan,
  defineCreature,
  type Mesh,
  place,
  type Vec3,
} from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { type FarLimbs, farLimbs, sleevesOf } from './far-limbs.ts';
import { limbMarks } from './limb-marks.ts';
import { WOLF } from './wolf-spec.ts';

// Its heel well behind the hip: the shank runs down flat, and a ring square to it dips into the sole.
const BEAR: CreatureSpec = {
  ...WOLF,
  family: 'ursid',
  stance: 'plantigrade',
  build: { heel: 0.2 },
};

/** The kind's far body, unpainted, and the skeleton under it. */
function far(spec: CreatureSpec): { body: Mesh; bones: Bones } {
  const asset = defineCreature({
    name: 'far_legs',
    description: 'a far body, for its legs',
    tags: ['creature'],
    license: 'CC0-1.0',
    spec: { ...spec, cards: false },
    options: { paint: false },
  });
  const body = compiled(asset, 2).parts.find((p) => p.name === 'body')?.mesh;
  if (!body) throw new Error('the far animal has no body');
  return { body, bones: creaturePlan(spec).bones };
}

const at = (m: Mesh, i: number): Vec3 => [
  m.positions[i * 3] ?? 0,
  m.positions[i * 3 + 1] ?? 0,
  m.positions[i * 3 + 2] ?? 0,
];

/** Each ring of each leg: its middle's height, its depth (x) and width (y). */
function rings(m: Mesh): { z: number; depth: number; width: number }[][] {
  return sleevesOf(m).map(({ first, rings: n }) =>
    Array.from({ length: n }, (_, r) => {
      const ps = Array.from({ length: 8 }, (_, j) => at(m, first + r * 8 + j));
      const span = (k: 0 | 1): number =>
        Math.max(...ps.map((p) => p[k])) - Math.min(...ps.map((p) => p[k]));
      return { z: ps.reduce((s, p) => s + p[2], 0) / 8, depth: span(0), width: span(1) };
    }),
  );
}

/** Lowest point of the legs' sleeves. */
const lowest = (m: Mesh): number =>
  Math.min(
    ...sleevesOf(m).flatMap(({ first, rings: n }) =>
      Array.from({ length: n * 8 }, (_, i) => at(m, first + i)[2]),
    ),
  );

/** The joint's width ÷ the thinnest place of the shaft over it; 1 is a pipe. */
const knuckle = (leg: { z: number; width: number }[], joint: number, top: number): number => {
  const shaft = leg.filter((r) => r.z > joint * 1.2 && r.z < top * 0.95);
  const knob = leg.filter((r) => Math.abs(r.z - joint) < joint * 0.25);
  return Math.max(0, ...knob.map((r) => r.width)) / Math.min(...shaft.map((r) => r.width));
};

/** Every ring lies under the one before it: a sleeve folded back on itself is seen from both sides. */
function inOrder(m: Mesh): void {
  for (const leg of rings(m))
    leg.forEach((r, i) => {
      if (i > 0) expect(r.z).toBeLessThan((leg[i - 1]?.z ?? 0) - 0.002);
    });
}

const LEAN: FarLimbs = { marks: limbMarks({ bone: 1.4, waist: 1.3 }), hair: [0.012, 0.005] };

describe('the far legs of a digitigrade animal', () => {
  const { body, bones } = far(WOLF);
  const laid = farLimbs(body, bones, LEAN);
  const joint = (name: 'fore' | 'hind'): [number, number] => {
    const l = bones.legs.find((q) => q.name === name);
    return [l?.joints[2]?.[2] ?? 0, l?.joints[1]?.[2] ?? 0];
  };

  it('stand out at wrist and hock (more than the kind’s own, whose shaft is not drawn in)', () => {
    const [old, now] = [rings(body), rings(laid)];
    expect(now).toHaveLength(4);
    now.forEach((leg, i) => {
      const [low, top] = joint(i % 2 === 0 ? 'fore' : 'hind');
      const was = knuckle(old[i] ?? [], low, top);
      expect(knuckle(leg, low, top)).toBeGreaterThan(Math.max(1.25, was + 0.05));
    });
  });

  it('run down from the ring the kind buried under the trunk, below the elbow as it may lie', () => {
    inOrder(laid);
  });

  it('cost not a triangle, and leave the trunk where it was', () => {
    expect(laid.indices).toEqual(body.indices);
    const trunk = (sleevesOf(body)[0]?.first ?? 0) * 3;
    expect(trunk).toBeGreaterThan(300);
    expect(laid.positions.slice(0, trunk)).toEqual(body.positions.slice(0, trunk));
  });

  it('mirror: the right pair is the left one', () => {
    const [left, , right] = sleevesOf(laid);
    for (let i = 0; i < 64; i++) {
      const [p, q] = [at(laid, (left?.first ?? 0) + i), at(laid, (right?.first ?? 0) + i)];
      expect(Math.abs(p[0] - q[0]) + Math.abs(p[1] + q[1]) + Math.abs(p[2] - q[2])).toBeLessThan(
        1e-5,
      );
    }
  });

  it('refuse a body whose legs it does not find: the kind meshes them another way now', () => {
    const trunk = { ...body, indices: body.indices.slice(0, 300) };
    expect(() => farLimbs(trunk, bones, LEAN)).toThrow('far legs: 0 found for 4');
  });

  it('narrow the sole under the toes, about the middle of the foot', () => {
    const wide = (m: Mesh): number => {
      let y = 0;
      for (let i = sleevesOf(m)[0]?.first ?? 0; i < m.positions.length / 3; i++) {
        const p = at(m, i);
        if (p[2] < 1e-4) y = Math.max(y, Math.abs(p[1]));
      }
      return y;
    };
    const slim = farLimbs(body, bones, { ...LEAN, sole: 0.8 });
    expect(wide(laid)).toBeCloseTo(wide(body), 6);
    expect(wide(slim)).toBeLessThan(wide(laid) - 0.005);
  });
});

describe('the far legs of a sole walker', () => {
  const { body, bones } = far(BEAR);
  const laid = farLimbs(body, bones, { marks: limbMarks({ waist: 1 }), hair: [0.02, 0] });

  it('stay over the ground, and their rings in order down the leg', () => {
    expect(lowest(body)).toBeLessThan(0);
    // The last ring lies inside the foot, and no corner of the others goes deeper.
    expect(lowest(laid)).toBeCloseTo(Math.min(...rings(laid).map((leg) => leg[7]?.z ?? 0)), 5);
    expect(lowest(laid)).toBeGreaterThan(0);
    inOrder(laid);
  });
});

describe('sleevesOf', () => {
  it('takes no other tube for a leg', () => {
    const { body } = far(WOLF);
    const legs = sleevesOf(body);
    expect(legs.map((s) => s.rings)).toEqual([8, 8, 8, 8]);
    expect(sleevesOf(place(body, { scale: [1, -1, 1] })).map((s) => s.first)).toEqual(
      legs.map((s) => s.first),
    );
  });
});
