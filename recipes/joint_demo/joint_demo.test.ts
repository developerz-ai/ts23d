import { describe, expect, it } from 'bun:test';
import { compile, jointFit, worldMeshes } from '@developerz.ai/ts23d';
import { ALL_LODS, assertQaPass } from '@developerz.ai/ts23d/testing';
import { joint_demo, jointDemo } from './joint_demo.ts';
import { X } from './links.ts';
import { PLATES, WINDOW } from './stand.ts';

const issues = (asset: ReturnType<typeof jointDemo>) => {
  const c = compile(asset);
  return (c.joints ?? []).flatMap((j) => jointFit(c, j).findings);
};

describe('joint_demo', () => {
  it('fails a hand twice the wrist with T3D_JOINT_MISMATCH and the scale fix', () => {
    const [f, ...rest] = issues(jointDemo(2, 'joint_demo_big_hand'));
    expect(rest).toEqual([]);
    expect(f?.message).toMatch(/^T3D_JOINT_MISMATCH joint 'wrist'.*larger/);
    expect(f?.fix).toContain('scale hand ×0.5');
  });

  it('fits at every joint and passes QA at every LOD', () => {
    expect(issues(joint_demo)).toEqual([]);
    expect(() => assertQaPass(joint_demo, { lods: ALL_LODS })).not.toThrow();
  });

  it('shows every kind of joint there is, each over a plate with its name', () => {
    const joints = compile(joint_demo).joints ?? [];
    const kinds = joints.map((j) => j.kind ?? 'flush');
    expect([...new Set(kinds)].sort()).toEqual(['flush', 'grip', 'socket']);
    expect(PLATES.map((p) => p.name.toLowerCase().slice(2))).toEqual(kinds);
    // The arm it replaced named nothing: a viewer saw a severed limb, not three joints.
    for (const [i, j] of joints.entries())
      expect(Math.abs((PLATES[i]?.x ?? 9) - j.at[0])).toBeLessThan(0.06);
  });

  it('leaves the socket open in front of the peg, near and at LOD1', () => {
    for (const lod of [0, 1] as const) {
      const parts = new Map(worldMeshes(compile(joint_demo, { lod }).parts));
      const inWindow = (name: string): number => {
        const m = parts.get(name);
        if (!m) throw new Error(`no part ${name}`);
        const p = m.positions;
        let n = 0;
        for (let t = 0; t < m.indices.length; t += 3) {
          const c = [0, 1, 2].map(
            (k) => [0, 1, 2].reduce((s, v) => s + (p[(m.indices[t + v] ?? 0) * 3 + k] ?? 0), 0) / 3,
          );
          // Straight at the viewer, clear of the cut faces at the window's two ends.
          const [x = 0, y = 0, z = 0] = c;
          const inside = x > WINDOW.x0 + 0.002 && x < WINDOW.x1 - 0.002;
          if (inside && y < -0.02 && Math.abs(z - 0.31) < 0.015) n++;
        }
        return n;
      };
      expect(inWindow('stand_socket')).toBe(0);
      expect(inWindow('upper_arm')).toBeGreaterThan(0);
    }
    expect(WINDOW.x1).toBeLessThan(X.mouth);
  });
});
