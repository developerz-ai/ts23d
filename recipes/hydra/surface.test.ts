// The hydra's skin and mass as a viewer meets them: strips, the barrel of the trunk, the chest under the
// necks, keratin ramps, mud, and where the triangles go.

import { describe, expect, it } from 'bun:test';
import {
  type CompiledAsset,
  DEFAULT_SHEET,
  dmath,
  type StripId,
  sheetFor,
  stripRect,
} from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { HYDRA_PLAN, hydra } from './hydra.ts';
import { KERATIN, SCALES } from './material.ts';
import { NECK_IDS, neckRoot } from './necks.ts';
import { chestAngle, mudAt } from './skin.ts';

const lod0: CompiledAsset = compiled(hydra, 0);
const chain = (id: string) => {
  const c = HYDRA_PLAN.chains.find((x) => x.id === id);
  if (!c) throw new Error(`no chain ${id}`);
  return c;
};

describe('the chest’s pale skin', () => {
  it('runs over the inner legs without a seam where their angle starts over', () => {
    const p = [0.95, 0.24, 0.6] as const;
    // The legs' colour is turned 0.7 round them: just under a full turn meets just over none.
    const low = (angle: number): number => dmath.cos(chestAngle(p, angle + 0.7));
    expect(low(Math.PI * 2 - 1e-6)).toBeCloseTo(low(1e-6), 4);
    // The trunk's own angles are inside one turn, and stay as they were.
    for (const angle of [0, 1, 3, 6.28]) {
      const front = chestAngle([2, 0, 0], angle);
      expect(front).toBeCloseTo(Math.PI, 9);
      expect(chestAngle([0, 0, 0], angle)).toBe(angle);
    }
  });
});

describe('surface and wear', () => {
  const part = (name: string) => {
    const m = lod0.parts.find((p) => p.name === name)?.mesh;
    if (!m) throw new Error(`no part ${name}`);
    return m;
  };
  const rowOf = (strip: StripId): [number, number] => {
    const r = stripRect(strip);
    return [r.v0, r.v1];
  };
  const onStrip = (name: string, strip: StripId): number => {
    const m = part(name);
    const [v0, v1] = rowOf(strip);
    let n = 0;
    for (let i = 1; i < m.uvs.length; i += 2)
      if ((m.uvs[i] ?? 0) >= v0 && (m.uvs[i] ?? 0) <= v1) n++;
    return n / (m.uvs.length / 2);
  };
  it('puts the skin on the scale strip and horns, claws, teeth on keratin', () => {
    expect(onStrip('body', SCALES)).toBeGreaterThan(0.95);
    for (const name of ['horns', 'claws', 'teeth', 'spines'])
      expect(onStrip(name, KERATIN)).toBeGreaterThan(0.95);
  });
  it('rounds the trunk into a barrel: widest mid-trunk, not a box between the legs', () => {
    // Half-width of the compiled skin at u along the trunk, in a band 0.15–0.25 m above its axis
    // (above the leg roots, so a limb is not measured as trunk).
    const trunk = chain('body');
    const body = part('body');
    const halfWidth = (u: number): number => {
      const link = trunk.links.findLast((l) => l.s <= u) ?? trunk.links[0];
      if (!link) throw new Error('no trunk links');
      const k = ((u - link.s) * trunk.length) / link.length;
      const [h, t] = [link.bone.head, link.bone.tail];
      const [x, z] = [h[0] + (t[0] - h[0]) * k, h[2] + (t[2] - h[2]) * k];
      let w = 0;
      const P = body.positions;
      for (let i = 0; i < P.length; i += 3) {
        const dz = (P[i + 2] ?? 0) - z;
        if (Math.abs((P[i] ?? 0) - x) < 0.04 && dz > 0.15 && dz < 0.25)
          w = Math.max(w, Math.abs(P[i + 1] ?? 0));
      }
      return w;
    };
    // About 0.2 m wider across mid-trunk than behind the shoulders and in front of the hips.
    expect(halfWidth(0.5) - halfWidth(0.3)).toBeGreaterThan(0.1);
    expect(halfWidth(0.5) - halfWidth(0.7)).toBeGreaterThan(0.1);
  });
  it('has a chest under the necks: no ball ahead of them, throat-pale where it faces forward', () => {
    const { positions: P, normals: N, colors: C } = part('body');
    const roots = Math.max(...NECK_IDS.map((_, k) => neckRoot(k)[0]));
    let [front, red, green, n] = [0, 0, 0, 0];
    for (let i = 0; i < P.length; i += 3) {
      const [x = 0, y = 0, z = 0] = [P[i], P[i + 1], P[i + 2]];
      if (Math.abs(y) > 0.25 || z < 0.5 || z > 1.15) continue;
      front = Math.max(front, x);
      if (x < 0.95 || (N[i] ?? 0) < 0.6) continue;
      red += C[i] ?? 0;
      green += C[i + 1] ?? 0;
      n++;
    }
    // The trunk's end stood 0.6 m ahead of the roots, a green ball (green over red 1.2).
    expect(front - roots).toBeLessThan(0.45);
    expect(n).toBeGreaterThan(20);
    expect(green / red).toBeLessThan(0.95);
  });
  it('runs the pale chest out over the shoulders, so the trunk ends in no disc between them', () => {
    const { positions: P, normals: N, colors: C } = part('body');
    const greens: number[] = [];
    for (let i = 0; i < P.length; i += 3) {
      const [x = 0, y = 0, z = 0] = [P[i], P[i + 1], P[i + 2]];
      if (Math.abs(y) < 0.22 || Math.abs(y) > 0.36 || z < 0.6 || z > 1.05) continue;
      if (x > 0.9 && (N[i] ?? 0) > 0.5) greens.push((C[i + 1] ?? 0) / Math.max(1e-3, C[i] ?? 0));
    }
    greens.sort((a, b) => a - b);
    expect(greens.length).toBeGreaterThan(20);
    // Olive hide is as green as red; the belly's horn colour is not. Nine in ten are belly.
    expect(greens[Math.floor(0.9 * greens.length)] ?? 9).toBeLessThan(0.93);
  });

  it('runs one root-to-tip keratin ramp over a piece, not one per 0.3 m tile', () => {
    // pinKeratin spreads a piece over 0.9 of the row; the graph's tile is the strip's whole span.
    const sheet = sheetFor([lod0], { ...DEFAULT_SHEET, size: 512 });
    const r = stripRect(KERATIN);
    const y = Math.floor(((r.v0 + r.v1) / 2) * sheet.size);
    const rough = Array.from({ length: 46 }, (_, i) => {
      const u = r.u0 + 0.9 * (i / 45);
      const x = Math.min(sheet.size - 1, Math.floor((((u % 1) + 1) % 1) * sheet.size));
      return sheet.orm[(y * sheet.size + x) * 4 + 1] ?? 0;
    });
    // Rough at the root, polished at the tip, never rough again on the way.
    expect(rough[0] ?? 0).toBeGreaterThan((rough[45] ?? 0) + 60);
    for (let i = 1; i < rough.length; i++)
      expect(rough[i] ?? 0).toBeLessThanOrEqual((rough[i - 1] ?? 0) + 6);
  });
  it('cakes mud on the feet and up the shins, broad enough to read from the hero camera', () => {
    expect(mudAt([1.2, 0.9, 0.05])).toBeGreaterThan(0.6);
    expect(mudAt([1.0, 0.9, 0.35])).toBeGreaterThan(0.5);
    expect(mudAt([0, 0, 1.6], 0)).toBe(0);
  });
  it('spends LOD0 on heads, not on rings: the body is under a third of the triangles', () => {
    const tris = (name: string): number => part(name).indices.length / 3;
    const all = lod0.parts.reduce((t, p) => t + (p.mesh?.indices.length ?? 0) / 3, 0);
    expect(tris('body') / all).toBeLessThan(1 / 3);
    expect(all).toBeLessThan(165_000);
  });
});
