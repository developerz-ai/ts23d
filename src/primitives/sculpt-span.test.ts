import { describe, expect, it } from 'bun:test';
import { createRng, type Rng, type Vec3 } from '../core/index.ts';
import type { SculptEdit, SculptShapeEdit } from './sculpt-edit.ts';
import { lipschitzSpan, newSpan, type SpanOf } from './sculpt-span.ts';
import { compile, type Node, valueAt } from './sculpt-tree.ts';
import type { Field } from './sdf-ops.ts';

const SKIN: Vec3 = [0.4, 0.6, 0.3];
const SHAPES = [
  'sphere',
  'ellipsoid',
  'capsule',
  'roundCone',
  'roundBox',
  'superellipsoid',
  'cone',
  'torus',
] as const;

const fieldOf =
  (n: Node | undefined): Field =>
  (p) =>
    n ? valueAt(n, p) : 0;

const near = (rng: Rng, r: number): Vec3 => [rng.range(-r, r), rng.range(-r, r), rng.range(-r, r)];

function randomShape(rng: Rng, shape: (typeof SHAPES)[number]): SculptShapeEdit {
  const s = (): number => rng.range(0.004, 0.12);
  return {
    shape,
    at: near(rng, 0.1),
    to: near(rng, 0.1),
    size: [s(), s(), s()],
    round: rng.range(0, 0.02),
    power: rng.range(2, 7),
    rotate: near(rng, 180),
  };
}

/** The largest amount, metres, by which the field leaves the bounds `span` gives for a cube. */
function worstEscape(rng: Rng, f: Field, span: SpanOf, cubes: number): number {
  const s = newSpan();
  let worst = 0;
  for (let i = 0; i < cubes; i++) {
    const c = near(rng, 0.25);
    const a = rng.pick([0.001, 0.01, 0.05, 0.15]);
    span(c, a, s);
    for (let j = 0; j < 40; j++) {
      // Half the points on the corners, where a bound that is too tight breaks first.
      const u: Vec3 =
        j % 2 === 0 ? near(rng, a) : [rng.pick([a, -a]), rng.pick([a, -a]), rng.pick([a, -a])];
      const v = f([c[0] + u[0], c[1] + u[1], c[2] + u[2]]);
      const drift = s.slope * Math.sqrt(u[0] * u[0] + u[1] * u[1] + u[2] * u[2]);
      worst = Math.max(worst, s.lo - v, v - s.hi, s.near - drift - v, v - s.far - drift);
    }
  }
  return worst;
}

describe('bounds over a cube', () => {
  it('the check catches a bound that is too tight: an ellipsoid is not 1-Lipschitz', () => {
    const rng = createRng(3);
    const flat: SculptEdit = { shape: 'ellipsoid', at: [0, 0, 0], size: [0.12, 0.1, 0.01] };
    const f = fieldOf(compile([flat], SKIN, false)[0]);
    expect(worstEscape(rng, f, lipschitzSpan(f, 1, 1), 400)).toBeGreaterThan(0.001);
  });

  it('hold for every shape, turned, mirrored or not', () => {
    const rng = createRng(11);
    for (const shape of SHAPES)
      for (let i = 0; i < 60; i++) {
        const node = compile([randomShape(rng, shape)], SKIN, i % 2 === 1)[0];
        if (!node) throw new Error('no node');
        expect([shape, worstEscape(rng, fieldOf(node), node.span, 12)]).toEqual([shape, 0]);
      }
  });

  it('hold for a ready-made field of any steepness, and use a declared slope', () => {
    const rng = createRng(5);
    const steep: Field = (p) => 40 * (p[0] * p[1] - 0.001) + (p[2] > 0 ? 0.3 : -0.3);
    const bounds: [Vec3, Vec3] = [
      [-0.05, 0.02, -0.04],
      [0.08, 0.09, 0.03],
    ];
    const plane: Field = (p) => 0.6 * p[0] + 0.8 * p[2];
    for (const mirror of [false, true]) {
      const [free, tied] = compile(
        [
          { field: steep, bounds },
          { field: plane, bounds, lipschitz: 1 },
        ],
        SKIN,
        mirror,
      );
      if (!free || !tied) throw new Error('no nodes');
      expect(worstEscape(rng, fieldOf(free), free.span, 600)).toBe(0);
      expect(worstEscape(rng, fieldOf(tied), tied.span, 600)).toBe(0);
      const s = newSpan();
      free.span([0, 0.05, 0], 0.01, s);
      expect(s.hi).toBe(Number.POSITIVE_INFINITY);
      tied.span([0, 0.05, 0], 0.01, s);
      expect(s.hi - s.lo).toBeLessThan(0.04);
    }
  });
});
