// Clashes at any size: a tall mast, a wide wall and a long arm are asked about as closely as a
// small cart. What is long gets more points and more poses, not wider gaps.

import { describe, expect, it } from 'bun:test';
import {
  type BakedMotion,
  compile,
  defineAsset,
  dmath,
  type Mesh,
  merge,
  type Vec3,
} from '../core/index.ts';
import { box } from '../primitives/index.ts';
import { clashes } from './clash.ts';

const color: Vec3 = [0.5, 0.5, 0.5];
const block = (size: Vec3, at: Vec3): Mesh => box({ size, at, color });
/** What of `still` a body at `at` hits on its way. */
const hit = (body: Mesh, at: Vec3, motion: BakedMotion, still: Record<string, Mesh>): string[] =>
  clashes(
    compile(
      defineAsset({
        name: 'yard',
        kind: 'prop',
        budget: { triangles: [999, 999, 999] },
        build: (ctx) => {
          ctx.part('mover', body, { at, motion });
          for (const [name, mesh] of Object.entries(still)) ctx.part(name, mesh);
        },
      }),
    ),
  ).map((f) => f.part ?? '');
const slide = (offset: Vec3): BakedMotion => ({ kind: 'slide', offset, hz: 0.1, oneWay: true });

describe('clashes with something long', () => {
  const load = block([0.3, 0.3, 0.3], [0, 0, 0]);

  it('finds the mast a trolley runs through, however tall the mast and long the run', () => {
    for (const run of [2, 20, 60])
      for (const tall of [3, 80, 300]) {
        const mast = block([0.2, 0.2, tall], [run * 0.6, 0, 0]);
        const beside = block([0.2, 0.2, tall], [run * 0.6, 0.26, 0]);
        const found = hit(load, [0, 0, tall / 2], slide([run, 0, 0]), { mast, beside });
        expect([run, tall, ...found]).toEqual([run, tall, 'mast']);
      }
  });

  it('finds the floor a lift runs through, and the wall across a track, at any width', () => {
    for (const wide of [4, 100, 400]) {
      const floor = block([wide, wide, 0.05], [wide * 0.13, wide * 0.21, 30]);
      expect(hit(load, [0, 0, 1], slide([0, 0, 60]), { floor })).toEqual(['floor']);
      expect(hit(load, [0, 0, 1], slide([0, 0, 28]), { floor })).toEqual([]);
    }
  });

  it('finds a mast in the disc of a rotor 60 m across whose blades are half a metre deep', () => {
    const blades = block([60, 0.5, 0.4], [0, 0, -0.2]);
    const spin: BakedMotion = { kind: 'spin', axis: [0, 1, 0], rps: 0.2 };
    const mast = block([0.2, 0.2, 90], [22, 0, 0]);
    const behind = block([0.2, 0.2, 90], [22, 0.5, 0]);
    expect(hit(blades, [0, 0, 45], spin, { mast, behind })).toEqual(['mast']);
  });
});

describe('clashes with a wide leaf', () => {
  const swing: BakedMotion = { kind: 'sway', axis: [0, 0, 1], degrees: 80, hz: 1, oneWay: true };
  const leaf = (wide: number, low = 0, high = 2): Mesh =>
    block([wide, 0.05, high - low], [wide / 2, 0, low]);

  it('says nothing of a post 2 mm behind it, and finds one 5 cm in its way, at any width', () => {
    for (const wide of [2, 14, 30, 60, 200]) {
      // The leaf stands at y −0.025 to 0.025 and swings to +y.
      const behind = block([0.2, 0.2, 1.5], [wide * 0.95, -0.127, 0]);
      const before = block([0.2, 0.2, 1.5], [wide * 0.95, 0.175, 0]);
      const last = 80 * (Math.PI / 180);
      const r = wide * 0.6;
      const open = block(
        [0.1, 0.1, 1.5],
        [
          r * dmath.cos(last) - 0.4 * dmath.sin(last),
          r * dmath.sin(last) + 0.4 * dmath.cos(last),
          0,
        ],
      );
      const found = hit(leaf(wide), [0, 0, 0], swing, { behind, before, open });
      expect([wide, ...found]).toEqual([wide, 'before']);
    }
  });

  it('knows a slot in a tall leaf: a bar passes through it, and hits the leaf beside it', () => {
    const slotted = merge([leaf(8, 0, 20), leaf(8, 20.4, 60)]);
    const bar = (z: number): Mesh => block([0.1, 3, 0.1], [4, 2, z]);
    expect(hit(slotted, [0, 0, 0], swing, { bar: bar(20.15) })).toEqual([]);
    expect(hit(slotted, [0, 0, 0], swing, { bar: bar(20.45) })).toEqual(['bar']);
  });

  it('counts to a hundred and no further', () => {
    const wall = block([2, 2, 2], [1.4, 1.4, 0]);
    const yard = defineAsset({
      name: 'yard',
      kind: 'prop',
      budget: { triangles: [999, 999, 999] },
      build: (ctx) => {
        ctx.part('leaf', leaf(3), { motion: swing });
        ctx.part('wall', wall);
      },
    });
    expect(clashes(compile(yard))[0]?.message).toContain('(100 or more samples deeper');
  });
});

describe('clashes with a broken vertex', () => {
  it('ends, and leaves the finding to non-finite, whichever corner is lost', () => {
    const swing: BakedMotion = { kind: 'sway', axis: [0, 0, 1], degrees: 80, hz: 1, oneWay: true };
    for (const bad of [Number.NaN, Infinity, -Infinity])
      for (let corner = 0; corner < 24; corner += 5) {
        const broken = (m: Mesh): Mesh => ({
          ...m,
          positions: m.positions.map((v, i) => (i === corner * 3 + (corner % 3) ? bad : v)),
        });
        const yard = compile(
          defineAsset({
            name: 'yard',
            kind: 'prop',
            budget: { triangles: [999, 999, 999] },
            build: (ctx) => {
              ctx.part('leaf', block([8, 0.05, 2], [4, 0, 0]), { motion: swing });
              ctx.part('wall', block([9, 9, 1], [0, 0, 0]));
            },
          }),
        );
        for (const name of ['leaf', 'wall']) {
          const parts = yard.parts.map((p) =>
            p.name === name && p.mesh ? { ...p, mesh: broken(p.mesh) } : p,
          );
          expect(() => clashes({ ...yard, parts })).not.toThrow();
        }
      }
  });
});

describe('clashes with something on a long arm', () => {
  it('finds a bar beside the far end of a connecting rod, which swings while its pin slides', () => {
    // Small end at the origin, 6 m of rod, a crank of 1.5 m: the big end goes round, 8 cm thick.
    const rod = block([6, 0.08, 0.08], [3, 0, 10 - 0.04]);
    const crank: BakedMotion = {
      kind: 'crank',
      axis: [0, 1, 0],
      centre: [4.5, 0, 0],
      pin: [6, 0, 0],
      line: [1, 0, 0],
      hz: 0.5,
    };
    const local = { ...rod, positions: rod.positions.map((v, i) => (i % 3 === 2 ? v - 10 : v)) };
    // Finely round the dead centre too, where the pin stands and only the far end moves.
    const steps = [...Array.from({ length: 10 }, (_, i) => 0.5 + 5 * i)];
    for (let s = -1; s <= 1; s += 0.1) steps.push(s);
    for (const step of steps) {
      const turn = (step / 48) * 2 * Math.PI;
      const pin = [4.5 + 1.45 * dmath.cos(turn), 10 - 1.45 * dmath.sin(turn)] as const;
      const bar = block([0.02, 1, 0.02], [pin[0], 0, pin[1] - 0.01]);
      expect([step, ...hit(local, [0, 0, 10], crank, { bar })]).toEqual([step, 'bar']);
    }
  });

  it('finds a bar anywhere on the circle, whatever its radius, and none beside it', () => {
    for (const r of [0.3, 3, 10, 30, 200])
      for (const step of [0.5, 11.5, 30.3]) {
        const turn = (step / 48) * 2 * Math.PI;
        // The body's middle passes [r cos, 0, −r sin] about the axle, a quarter of a step off a pose.
        const on = (k: number): Mesh =>
          block(
            [0.05, 2, 0.05],
            [k * r * dmath.cos(turn), 0, 50 - k * r * dmath.sin(turn) - 0.025],
          );
        const found = hit(
          block([0.2, 0.2, 0.2], [0, 0, -0.1]),
          [r, 0, 50],
          { kind: 'orbit', axis: [0, 1, 0], arm: [r, 0, 0], hz: 0.2 },
          { on: on(1), outside: on(1 + 0.2 / r) },
        );
        expect([r, step, ...found]).toEqual([r, step, 'on']);
      }
  });
});
