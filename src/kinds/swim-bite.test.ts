// The bite against the filmed white shark sequence [TM84] and the shark jaw phases [W01, M97],
// measured on the baked keys of a fixture fish with both jaws.

import { describe, expect, it } from 'bun:test';
import { type Clip, dmath, type Quat, quatRotate, type Vec3 } from '../core/index.ts';
import { clipPose, jointWorlds } from '../qa/clip-pose.ts';
import { fishPlan } from './chain-fixtures.ts';
import { PROTRUSION, PROTRUSION_SHARE, SNOUT_LIFT } from './swim-bite.ts';
import { swimClips } from './swim-clips.ts';

const plan = fishPlan({ length: 2, fins: true });
const clips = swimClips(plan, {
  chain: 'spine',
  preset: 'shark',
  caudal: ['caudal_u', 'caudal_l'],
  pectoral: ['pec_l', 'pec_r'],
  jaw: { lower: 'jaw_low', upper: 'jaw_up' },
});
const clipNamed = (name: string): Clip => {
  const c = clips.find((x) => x.name === name);
  if (!c) throw new Error(`no clip ${name}`);
  return c;
};
const angle = (q: Quat): number => 2 * dmath.atan2(dmath.hypot(q[0], q[1], q[2]), Math.abs(q[3]));

describe('biteClip', () => {
  it('is left out without jaw chains', () => {
    const none = swimClips(plan, { chain: 'spine', preset: 'shark' });
    expect(none.map((c) => c.name)).not.toContain('bite');
  });

  it('bites in the filmed order: snout up, jaw down, upper jaw out to meet it, back [TM84, W01]', () => {
    const bite = clipNamed('bite');
    expect(bite.loop).toBe(false);
    const sk = { bones: plan.bones };
    const links = plan.chains[0]?.links ?? [];
    const [head, trunk] = [links[0]?.bone, links[3]?.bone];
    const jawBone = plan.bones.find((b) => b.name === 'jaw_low_0');
    if (!head || !trunk || !jawBone) throw new Error('no spine or jaw');
    const jawLength = dmath.norm([
      jawBone.tail[0] - jawBone.head[0],
      jawBone.tail[1] - jawBone.head[1],
      jawBone.tail[2] - jawBone.head[2],
    ]);
    const dir = (b: typeof head, q: Quat): Vec3 =>
      quatRotate(q, [b.tail[0] - b.head[0], b.tail[1] - b.head[1], b.tail[2] - b.head[2]]);
    const pitch = (v: Vec3): number => dmath.atan2(v[2], -v[0]);
    const T = bite.seconds;
    const N = 400;
    const ts = Array.from({ length: N + 1 }, (_, i) => (i / N) * T);
    const poses = ts.map((t) => clipPose(bite, t));
    const worlds = poses.map((p) => jointWorlds(sk, p));
    const snout = worlds.map((w) => {
      const [h, k] = [w.get(head.name), w.get(trunk.name)];
      if (!h || !k) throw new Error('missing joints');
      return ((pitch(dir(trunk, k.rot)) - pitch(dir(head, h.rot))) * 180) / Math.PI;
    });
    const gape = poses.map((p) => angle(p.rotation.get('jaw_low_0') ?? [0, 0, 0, 1]));
    const up = poses.map((p) => p.translation.get('jaw_up_0') ?? ([0, 0, 0] as Vec3));
    const out = up.map((v) => dmath.norm(v));
    const drift = worlds.map((w) => {
      const p = w.get(trunk.name)?.head ?? trunk.head;
      return dmath.hypot(p[0] - trunk.head[0], p[1] - trunk.head[1], p[2] - trunk.head[2]);
    });
    const peak = (v: number[]): number => Math.max(...v);
    const first = (v: number[], f: (x: number) => boolean, from = 0): number =>
      v.findIndex((x, i) => i >= from && f(x));
    const iGape = gape.indexOf(peak(gape));
    const iOut = out.indexOf(peak(out));
    // 1 snout lift, 2 jaw down, 3 protrusion, 4 jaw up, 5 snout drop [TM84].
    expect(peak(snout)).toBeGreaterThan((SNOUT_LIFT * 180) / Math.PI - 0.5);
    expect(first(snout, (a) => a > 0.1 * peak(snout))).toBeLessThan(
      first(gape, (g) => g > 0.1 * peak(gape)),
    );
    const outStarts = first(out, (o) => o > 0.1 * peak(out));
    expect(outStarts).toBeGreaterThan(iGape);
    expect(outStarts).toBeLessThan(first(gape, (g) => g < 0.9 * peak(gape), iGape));
    // The jaws meet as they sit at rest: one rigid motion carries both, the lower jaw risen to the
    // angle the upper came down, which is its share of the gape.
    const [lo, hi] = [worlds[iOut]?.get('jaw_low_0'), worlds[iOut]?.get('jaw_up_0')];
    const upBone = plan.bones.find((b) => b.name === 'jaw_up_0');
    if (!lo || !hi || !upBone) throw new Error('missing jaw joints');
    const rel = quatRotate(lo.rot, [
      upBone.head[0] - jawBone.head[0],
      upBone.head[1] - jawBone.head[1],
      upBone.head[2] - jawBone.head[2],
    ]);
    const want: Vec3 = [lo.head[0] + rel[0], lo.head[1] + rel[1], lo.head[2] + rel[2]];
    expect(
      dmath.norm([hi.head[0] - want[0], hi.head[1] - want[1], hi.head[2] - want[2]]),
    ).toBeLessThan(1e-3 * jawLength);
    const [a, b] = [quatRotate(lo.rot, [1, 0, 0]), quatRotate(hi.rot, [1, 0, 0])];
    expect(dmath.norm([a[0] - b[0], a[1] - b[1], a[2] - b[2]])).toBeLessThan(1e-3);
    expect(dmath.sin(gape[iOut] ?? 0) / dmath.sin(peak(gape))).toBeCloseTo(PROTRUSION_SHARE, 2);
    expect(snout[iOut] ?? 0).toBeGreaterThan(0.9 * peak(snout));
    // Recovery: the upper jaw retracts as the mouth shuts, then the snout comes down.
    const shut = first(gape, (g) => g < 0.05 * peak(gape), iOut);
    expect(shut).toBeGreaterThan(first(out, (o) => o < 0.5 * peak(out), iOut));
    expect(first(snout, (a) => a < 0.5 * peak(snout), iOut)).toBeGreaterThan(
      first(out, (o) => o < 0.5 * peak(out), iOut),
    );
    expect([snout.at(-1), out.at(-1), gape.at(-1)].map((v) => Math.abs(v ?? 1))).toEqual([0, 0, 0]);
    expect(peak(out)).toBeLessThanOrEqual(PROTRUSION * 0.2 * plan.length + 1e-6);
    expect(peak(drift)).toBeLessThan(0.005);
  });

  it('lifts the snout on a two-link spine with one hinge, the trunk link held still', () => {
    const short = fishPlan({ length: 2, links: 2, fins: true });
    const bite = swimClips(short, {
      chain: 'spine',
      preset: 'shark',
      jaw: { lower: 'jaw_low', upper: 'jaw_up' },
    }).find((c) => c.name === 'bite');
    if (!bite) throw new Error('no bite on a two-link spine');
    const [head, trunk] = (short.chains[0]?.links ?? []).map((l) => l.bone);
    if (!head || !trunk) throw new Error('no spine');
    const sk = { bones: short.bones };
    const up = (b: typeof head, q: Quat): number => {
      const v = quatRotate(q, [
        b.tail[0] - b.head[0],
        b.tail[1] - b.head[1],
        b.tail[2] - b.head[2],
      ]);
      return dmath.atan2(v[2], -v[0]);
    };
    let lift = 0;
    let drift = 0;
    let turn = 0;
    for (let i = 0; i <= 200; i++) {
      const w = jointWorlds(sk, clipPose(bite, (i / 200) * bite.seconds));
      const [h, k] = [w.get(head.name), w.get(trunk.name)];
      if (!h || !k) throw new Error('missing joints');
      lift = Math.max(lift, up(trunk, k.rot) - up(head, h.rot));
      turn = Math.max(turn, angle(k.rot));
      drift = Math.max(
        drift,
        dmath.norm([
          k.head[0] - trunk.head[0],
          k.head[1] - trunk.head[1],
          k.head[2] - trunk.head[2],
        ]),
      );
    }
    expect(lift).toBeGreaterThan(SNOUT_LIFT - 0.01);
    expect(turn).toBeLessThan(1e-3);
    expect(drift).toBeLessThan(0.005);
  });
});
