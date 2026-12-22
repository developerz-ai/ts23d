// The walker as a machine: feet that stand still while planted, a centre of mass that is over the
// standing foot before the other one lifts, rams whose ends stay on their pins, and nothing passing
// through anything. All measured on the exported tracks, between the keys as well as on them.

import { describe, expect, it } from 'bun:test';
import {
  add,
  type CompiledAsset,
  compile,
  defineAsset,
  dmath,
  inspect,
  type Mesh,
  massProperties,
  merge,
  place,
  quatRotate,
  type Vec3,
} from '@developerz.ai/ts23d';
import { assertQaPass } from '@developerz.ai/ts23d/testing';
import { KNEEL, WALK } from './motion.ts';
import { HIP, LEG, RAMS, SIDES, type Side, tag } from './plan.ts';
import { corners, meshOf, moved, posed } from './posed.ts';
import { walker_mech } from './walker_mech.ts';

const near = compile(walker_mech, { lod: 1 });
const SPEED = WALK.stride / WALK.seconds;
/** Times that fall between the walk's 101 keys as often as on them. */
const TIMES = Array.from({ length: 80 }, (_, i) => (i / 80) * WALK.seconds + 0.013);

const phaseOf = (s: Side, time: number): number => {
  const u = time / WALK.seconds + (s > 0 ? 0 : 0.5);
  return u - Math.floor(u);
};
const planted = (s: Side, time: number): boolean => phaseOf(s, time) < WALK.stance;
const at = (
  w: ReturnType<typeof posed>,
  name: string,
): { at: Vec3; turn: Parameters<typeof quatRotate>[0] } => {
  const hit = w.get(name);
  if (!hit) throw new Error(`no node '${name}'`);
  return hit;
};

/** The posed machine as one static asset: named groups of parts, ready to measure. */
function still(asset: CompiledAsset, clip: string, time: number, groups: Record<string, RegExp>) {
  const w = posed(asset, clip, time);
  const all = (r: RegExp): Mesh =>
    merge(
      asset.parts.flatMap((p) => (p.mesh && r.test(p.name) ? [moved(p.mesh, at(w, p.name))] : [])),
    );
  return inspect(
    compile(
      defineAsset({
        name: 'still',
        kind: 'prop',
        budget: { triangles: [999999, 999999, 999999] },
        build(ctx) {
          for (const [name, r] of Object.entries(groups)) ctx.part(name, all(r));
        },
      }),
      { lod: 0 },
    ),
  );
}

describe('walker_mech', () => {
  it('passes QA at every LOD', () => {
    assertQaPass(walker_mech);
  }, 120_000);

  it('does not slide a planted foot: it moves back at the walking speed and stays flat', () => {
    for (const s of SIDES) {
      const ankle = `foot_${tag(s)}`;
      const start = at(posed(near, 'walk', s > 0 ? 0 : WALK.seconds / 2), ankle).at;
      for (const t of TIMES.filter((time) => planted(s, time))) {
        const foot = at(posed(near, 'walk', t), ankle);
        const since = phaseOf(s, t) * WALK.seconds;
        expect(Math.abs(foot.at[0] - (start[0] - SPEED * since))).toBeLessThan(0.002);
        expect(Math.abs(foot.at[1] - s * HIP.y)).toBeLessThan(1e-6);
        expect(Math.abs(foot.at[2] - LEG.ankle)).toBeLessThan(0.002);
        // Sole level: its toe is as high as its heel.
        const toe = quatRotate(foot.turn, [1, 0, 0]);
        expect(Math.abs(toe[2])).toBeLessThan(0.003);
      }
    }
  });

  it('lifts the other foot clear of the ground', () => {
    for (const s of SIDES) {
      const pads = `pads_${tag(s)}`;
      const sole = meshOf(near, pads);
      const heights = TIMES.filter((t) => !planted(s, t)).map((t) =>
        Math.min(...corners(moved(sole, at(posed(near, 'walk', t), pads))).map((p) => p[2])),
      );
      expect(Math.min(...heights)).toBeGreaterThan(-0.002);
      expect(Math.max(...heights)).toBeGreaterThan(0.2);
    }
  });

  it('stands on one foot only with its centre of mass over it, thanks to the battery', () => {
    const lod0 = compile(walker_mech, { lod: 0 });
    // Mass and middle of every part once, at rest; the poses only move them.
    const weights = lod0.parts.flatMap((p) => {
      if (!p.mesh) return [];
      const m = massProperties({ ...lod0, parts: [{ ...p, parent: null, at: [0, 0, 0] }] });
      return m.mass > 0 ? [{ name: p.name, kg: m.mass, middle: m.centerOfMass }] : [];
    });
    const total = weights.reduce((sum, w) => sum + w.kg, 0);
    /** Smallest distance from the centre of mass to the edge of what the standing foot touches the
     *  ground with: its cleats, not the toe and heel that turn up beyond them. */
    const margin = (batteryRolls: boolean): number => {
      let least = 9;
      for (const t of TIMES) {
        const standing = SIDES.filter((s) => planted(s, t));
        if (standing.length === 2) continue;
        const s = standing[0] ?? 1;
        const w = posed(lod0, 'walk', t);
        let [x, y] = [0, 0];
        for (const p of weights) {
          const node = at(w, p.name);
          const c = add(node.at, quatRotate(node.turn, p.middle));
          x += (c[0] * p.kg) / total;
          y += p.name === 'battery' && !batteryRolls ? 0 : (c[1] * p.kg) / total;
        }
        // The cleats are bars of one length straight across the foot: their hull is a rectangle.
        const pads = `pads_${tag(s)}`;
        const down = corners(moved(meshOf(lod0, pads), at(w, pads))).filter((p) => p[2] < 0.002);
        for (const [k, c] of [x, y].entries()) {
          const along = down.map((p) => p[k] ?? 0);
          least = Math.min(least, c - Math.min(...along), Math.max(...along) - c);
        }
      }
      return least;
    };
    expect(margin(true)).toBeGreaterThan(0.1);
    // Bolted down in the middle the battery would let it fall: that is what the rails are for.
    expect(margin(false)).toBeLessThan(0);
  }, 60_000);

  it('has a steel pin in the bone at both ends of every ram, where the motion thinks it is', () => {
    const rest = posed(near, 'stand', KNEEL.seconds);
    for (const r of RAMS)
      for (const s of SIDES)
        for (const [bone, [x, z]] of [
          [r.on, r.from],
          [r.pushes, r.to],
        ] as const) {
          const mesh = { hull: 'bridge', thigh: 'thigh_box', shin: 'shin_box', foot: 'ankle' }[
            bone
          ];
          const part = bone === 'hull' ? mesh : `${mesh}_${tag(s)}`;
          // Nothing but the pin itself comes this close to its middle line.
          const round = corners(moved(meshOf(near, part), at(rest, part))).filter(
            (p) => p[1] * s > 0 && dmath.hypot(p[0] - x, p[2] - z) < 0.04,
          );
          expect(round.length).toBeGreaterThan(8);
          for (const [k, c] of [[0, x] as const, [2, z] as const]) {
            const along = round.map((p) => p[k]);
            expect(Math.abs((Math.min(...along) + Math.max(...along)) / 2 - c)).toBeLessThan(0.001);
          }
        }
  });

  it('keeps every rod on its pin and inside its barrel, walking and kneeling', () => {
    const rides = { hull: 'hull', thigh: 'thigh', shin: 'shin', foot: 'foot' } as const;
    const rest = posed(near, 'stand', KNEEL.seconds);
    const poses = [
      ...TIMES.map((t) => posed(near, 'walk', t)),
      ...[0, 0.4, 0.97, 1.51, 2.2, 3].map((t) => posed(near, 'kneel', t)),
    ];
    for (const r of RAMS)
      for (const s of SIDES) {
        const n = tag(s);
        const bone = r.pushes === 'hull' ? 'hull' : `${rides[r.pushes]}_${n}`;
        const home = at(rest, bone);
        const pin: Vec3 = [r.to[0] - home.at[0], s * HIP.y - home.at[1], r.to[1] - home.at[2]];
        for (const w of poses) {
          const node = at(w, bone);
          const wanted = add(node.at, quatRotate(node.turn, pin));
          const eye = at(w, `${r.name.replace('ram', 'rod')}_${n}`).at;
          expect(
            dmath.hypot(eye[0] - wanted[0], eye[1] - wanted[1], eye[2] - wanted[2]),
          ).toBeLessThan(0.002);
          const barrel = at(w, `${r.name}_${n}`).at;
          const long = dmath.hypot(eye[0] - barrel[0], eye[2] - barrel[2]);
          // Closed: the rod's own eye stays outside. Open: a hand's width of rod is still inside.
          expect(long).toBeGreaterThan(r.barrel + 0.05);
          expect(long - r.barrel * 0.86).toBeLessThan(r.barrel - 0.06);
        }
      }
  });

  it('passes nothing through anything on the way', () => {
    const groups = {
      frame: /^(bridge|cab|power|door_leaf)$/,
      battery: /^battery$/,
      // The grapple hangs on the bridge by a pin; nothing else on the hull may come near the load.
      cab: /^(cab|door_leaf|power)$/,
      load: /^(load|grapple_iron)$/,
      thigh_l: /^thigh_box_l$/,
      shin_l: /^(shin_box|knee_rod)_l/,
      foot_l: /^(ankle|pads)_l$/,
      thigh_r: /^thigh_box_r$/,
      shin_r: /^(shin_box|knee_rod)_r/,
      foot_r: /^(ankle|pads)_r$/,
    };
    // Neighbours on a pin interlock on purpose; everything else must keep its distance.
    const apart: readonly (readonly [string, string])[] = [
      ...(['l', 'r'] as const).flatMap((n) => [
        ['frame', `shin_${n}`] as const,
        ['frame', `foot_${n}`] as const,
        ['load', `thigh_${n}`] as const,
        ['load', `shin_${n}`] as const,
        ['load', `foot_${n}`] as const,
        ['thigh_l', `foot_${n}`] as const,
        ['thigh_r', `foot_${n}`] as const,
        ['battery', `thigh_${n}`] as const,
      ]),
      ['cab', 'load'],
      ['foot_l', 'foot_r'],
      ['shin_l', 'shin_r'],
      ['shin_l', 'foot_r'],
      ['shin_r', 'foot_l'],
    ];
    const moments: readonly (readonly [string, number])[] = [
      ...Array.from({ length: 10 }, (_, i) => ['walk', i * 0.5 + 0.1] as const),
      ['kneel', KNEEL.seconds],
    ];
    for (const [clip, t] of moments) {
      const now = still(near, clip, t, groups);
      for (const [a, b] of apart) {
        const [p, q] = [now.bounds(a), now.bounds(b)];
        if (!p || !q) throw new Error(`nothing to measure in '${a}' or '${b}'`);
        // Boxes that far apart settle it; only the rest need the exact distance.
        const boxes = Math.max(
          ...[0, 1, 2].map((k) =>
            Math.max((q.min[k] ?? 0) - (p.max[k] ?? 0), (p.min[k] ?? 0) - (q.max[k] ?? 0)),
          ),
        );
        if (boxes <= 0.02) expect(now.distance(a, b)).toBeGreaterThan(0.02);
      }
    }
  }, 120_000);

  it('leaves the cab door free to swing: it turns on its own hinge pins and meets nothing', () => {
    const w = posed(near, 'stand', KNEEL.seconds);
    const names = ['cab', 'cab_glass', 'bridge', 'hip_ram_tube_l', 'thigh_box_l'];
    const round = merge(names.map((name) => moved(meshOf(near, name), at(w, name))));
    const whole = merge([meshOf(near, 'door_leaf'), meshOf(near, 'door_glass')]);
    const into = (deg: number): number => {
      const leaf = place(whole, {
        yaw: (deg * Math.PI) / 180,
        at: at(w, 'door').at,
      });
      const cab = defineAsset({
        name: 'cab',
        kind: 'prop',
        budget: { triangles: [99999, 99999, 99999] },
        build(ctx) {
          ctx.part('round', round);
          ctx.part('door', leaf);
        },
      });
      return inspect(compile(cab, { lod: 0 })).penetration('door', 'round').depth;
    };
    // Shut, its hinge plates lie 3.5 mm into the cab's side.
    for (const deg of [0, 10, 30, 60, 90, 110]) expect(into(deg)).toBeLessThan(0.005);
  });

  it('carries the grapple the maker sells and a load a man would call 0.7 t', () => {
    const { parts } = massProperties(compile(walker_mech, { lod: 0 }));
    const kg = (name: string): number => parts.find((p) => p.name === name)?.mass ?? 0;
    expect(kg('grapple_iron')).toBeWithin(205, 225);
    expect(kg('load')).toBeWithin(650, 750);
    expect(kg('battery')).toBeWithin(2900, 3100);
  }, 60_000);

  it('kneels until its first step is a stair and the logs are near the ground, clear of its feet', () => {
    const down = still(near, 'kneel', KNEEL.seconds, {
      load: /^(load|grapple_iron)$/,
      feet: /^pads_/,
      cab: /^cab$/,
    });
    // The ladder is the lowest thing on the cab.
    expect(down.bounds('cab')?.min[2] ?? 9).toBeLessThan(0.6);
    expect(down.bounds('load')?.min[2] ?? 9).toBeLessThan(0.35);
    expect(down.distance('load', 'feet')).toBeGreaterThan(0.05);
  });
});
