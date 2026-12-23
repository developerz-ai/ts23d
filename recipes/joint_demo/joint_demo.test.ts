import { describe, expect, it } from 'bun:test';
import {
  box,
  compile,
  cross,
  dmath,
  dot,
  jointFit,
  type Mesh,
  sub,
  type Vec3,
  worldMeshes,
} from '@developerz.ai/ts23d';
import { ALL_LODS, assertQaPass, compiled } from '@developerz.ai/ts23d/testing';
import { boardsAt, texelAcross } from '../_lib/wood/grain.ts';
import { joint_demo, jointDemo } from './joint_demo.ts';
import { X } from './links.ts';
import { CAN, oilRing, SPAN } from './oak.ts';
import { CUT_FROM, JOINTS, PLATES, WINDOW, X0, X1 } from './stand.ts';

const issues = (asset: ReturnType<typeof jointDemo>) => {
  const c = compile(asset);
  return (c.joints ?? []).flatMap((j) => jointFit(c, j).findings);
};

/** The base without its name plates: what is brown (their orange bar has far less green). */
function woodOf(m: Mesh): Mesh {
  const brown = (v: number): boolean => {
    const [r = 0, g = 0, b = 0] = m.colors.slice(v * 3, v * 3 + 3);
    return r > 1.5 * b && g > 0.4 * r;
  };
  const kept: number[] = [];
  for (let t = 0; t < m.indices.length; t += 3) {
    const tri = [...m.indices.slice(t, t + 3)];
    if (tri.every(brown)) kept.push(...tri);
  }
  return { ...m, indices: Uint32Array.from(kept) };
}

/** Which of the sheet's 64 rows the picked triangles read. */
function rowsOf(m: Mesh, where: (n: readonly number[]) => boolean): Set<number> {
  const rows = new Set<number>();
  for (let t = 0; t < m.indices.length; t += 3) {
    const ids = [...m.indices.slice(t, t + 3)];
    if (!where([0, 1, 2].map((k) => m.normals[(ids[0] ?? 0) * 3 + k] ?? 0))) continue;
    rows.add(Math.floor((64 * ids.reduce((s, v) => s + (m.uvs[v * 2 + 1] ?? 0), 0)) / 3));
  }
  return rows;
}

describe('joint_demo', () => {
  it('stands on three boards, not on a slab with a floor printed on it', () => {
    const slab = box({ size: [0.84, 0.27, 0.06], color: [1, 1, 1] });
    expect(boardsAt(slab, 0.06)).toHaveLength(1);
    const base = compiled(joint_demo, 0).parts.find((p) => p.name === 'stand_base')?.mesh;
    expect(base && boardsAt(base, 0.06)).toHaveLength(3);
  });

  it('has the ring of an oil can on the middle board, whole, and on no other', () => {
    // Failure first: dirt in the board joints, and a bench nobody had stood anything on.
    expect(oilRing(CAN.x + CAN.r - 0.001, CAN.y)).toBeGreaterThan(0.3);
    expect(oilRing(CAN.x, CAN.y)).toBeLessThan(0.15);
    expect(oilRing(CAN.x + 0.03, CAN.y)).toBe(0);
    const shows = CUT_FROM.map(([along, across], i) => {
      const wide = (JOINTS[i + 1] ?? 0) - (JOINTS[i] ?? 0);
      let seen = 0;
      let all = 0;
      for (let a = 0; a < 360; a += 5) {
        const t = (a * Math.PI) / 180;
        const [x, y] = [CAN.x + CAN.r * dmath.cos(t), CAN.y + CAN.r * dmath.sin(t)];
        all++;
        // The plank repeats: a board that runs past its end goes on at its start.
        const on = (((x - along) % SPAN) + SPAN) % SPAN;
        if (on < X1 - X0 && y > across && y < across + wide) seen++;
      }
      return seen / all;
    });
    expect(shows).toEqual([0, 1, 0]);
  });

  it('shows the grain of its boards at arm’s length: 2.5 mm a texel at most, and end grain on the ends', () => {
    const c = compiled(joint_demo, 0);
    const base = c.parts.find((p) => p.name === 'stand_base')?.mesh;
    if (!base) throw new Error('no base');
    // The boards alone: the plates on the slope are plain paper.
    const wood = woodOf(base);
    const [long, ends] = [
      (n: readonly number[]) => Math.abs(n[0] ?? 0) < 0.5 && (n[2] ?? 0) > 0.3,
      (n: readonly number[]) => Math.abs(n[0] ?? 0) > 0.9,
    ];
    expect(texelAcross(wood, 2048, long)).toBeLessThan(0.0025);
    expect(texelAcross(wood, 2048, ends)).toBeLessThan(0.0025);
    const rows = (where: (n: readonly number[]) => boolean): Set<number> => rowsOf(wood, where);
    for (const r of rows(ends)) expect(rows(long).has(r)).toBe(false);
  });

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

  it('letters every plate, proud of the paper', () => {
    const m = compiled(joint_demo, 0).parts.find((p) => p.name === 'stand_base')?.mesh;
    if (!m) throw new Error('no base');
    // Distance off the slope: from its foot, square to it.
    const long = Math.sqrt(0.047 * 0.047 + 0.054 * 0.054);
    const off = (v: number): number =>
      (0.047 * ((m.positions[v * 3 + 2] ?? 0) - 0.006) -
        0.054 * ((m.positions[v * 3 + 1] ?? 0) + 0.147)) /
      long;
    const tones = { ink: 0.05, paper: 0.7 } as const;
    for (const { x, name } of PLATES) {
      const on = Array.from({ length: m.positions.length / 3 }, (_, v) => v).filter(
        (v) => Math.abs((m.positions[v * 3] ?? 9) - x) < 0.0641 && off(v) > 0.001,
      );
      const ink = on.filter((v) => (m.colors[v * 3 + 1] ?? 1) < tones.ink);
      const paper = on.filter((v) => (m.colors[v * 3 + 1] ?? 0) > tones.paper);
      expect(ink.length, name).toBeGreaterThan(8 * name.length);
      expect(paper.length, name).toBeGreaterThan(3);
      // Millimetres, or the two flicker through each other.
      expect(Math.min(...ink.map(off)) - Math.max(...paper.map(off)), name).toBeGreaterThan(0.001);
    }
  });

  it('shows no way into the arm at the far wrist, however the hand rolls', () => {
    // Failure first: two open six-sided rims, 14 degrees apart, met only at a few points.
    const c = compiled(joint_demo, 2);
    const meshOf = (name: string): Mesh => {
      const m = c.parts.find((p) => p.name === name)?.mesh;
      if (!m) throw new Error(`no ${name}`);
      return m;
    };
    const point = (m: Mesh, i: number): Vec3 => {
      const v = (m.indices[i] ?? 0) * 3;
      return [m.positions[v] ?? 0, m.positions[v + 1] ?? 0, m.positions[v + 2] ?? 0];
    };
    const [arm, hand] = [meshOf('forearm'), meshOf('hand_clamp')];
    const axis = c.parts.find((p) => p.name === 'hand')?.at[2] ?? 0;
    for (const roll of [-14, 0, 9, 14]) {
      const [cos, sin] = [dmath.cos((roll * Math.PI) / 180), dmath.sin((roll * Math.PI) / 180)];
      const still = Array.from(arm.indices, (_, i): Vec3 => {
        const [x, y, z] = point(arm, i);
        return [x - X.wrist, y, z - axis];
      });
      const rolled = Array.from(hand.indices, (_, i): Vec3 => {
        const [x, y, z] = point(hand, i);
        return [x, y * cos - z * sin, y * sin + z * cos];
      });
      const all = [...still, ...rolled];
      for (let k = 0; k < 36; k++)
        for (const lean of [-60, -30, 0, 30, 60])
          for (const r of [0.034, 0.037]) {
            const [a, s] = [(k * Math.PI) / 18, (lean * Math.PI) / 180];
            const out: Vec3 = [0, dmath.cos(a), dmath.sin(a)];
            const dir: Vec3 = [dmath.sin(s), -out[1] * dmath.cos(s), -out[2] * dmath.cos(s)];
            const eye: Vec3 = [-dir[0], out[1] * r - dir[1], out[2] * r - dir[2]];
            // The first face on the line of sight must look at the eye: a back is the inside of the arm.
            let [near, facing] = [Infinity, 1];
            for (let t = 0; t < all.length; t += 3) {
              const [p, q, w] = [0, 1, 2].map((j) => sub(all[t + j] ?? eye, eye)) as [
                Vec3,
                Vec3,
                Vec3,
              ];
              const [u, v, o] = [
                dot(dir, cross(q, w)),
                dot(dir, cross(w, p)),
                dot(dir, cross(p, q)),
              ];
              if (!((u > 0 && v > 0 && o > 0) || (u < 0 && v < 0 && o < 0))) continue;
              const d = dot(p, cross(q, w)) / (u + v + o);
              if (d > 0 && d < near) [near, facing] = [d, dot(cross(sub(q, p), sub(w, p)), dir)];
            }
            // Every line of sight here runs into the wrist: one that meets nothing goes through a hole too.
            if (near === Infinity || facing > 0)
              throw new Error(`roll ${roll}: a hole at ${k * 10} degrees, leaning ${lean}`);
          }
    }
  });

  it('leaves the socket open in front of the peg, near and at LOD1', () => {
    for (const lod of [0, 1] as const) {
      const parts = new Map(worldMeshes(compiled(joint_demo, lod).parts));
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
