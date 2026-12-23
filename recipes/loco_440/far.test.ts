// Jupiter from far away, and her tyres up close. Failure first: at LOD2 the domes were pointed crystals,
// the jacket was brown from the gold stirred into it, and the engine had no rods; near by, the tyres' cast
// grain, bent round the ring, was bark.

import { describe, expect, it } from 'bun:test';
import { dmath, type Mesh, stripRect } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { loco_440 } from './loco_440.ts';

const lods = ([0, 1, 2] as const).map((l) => compiled(loco_440, l));
const [near, , far] = lods;
const part = (c: (typeof lods)[number] | undefined, name: string) => {
  const p = c?.parts.find((q) => q.name === name);
  if (!p) throw new Error(`no ${name}`);
  return p;
};
const mesh = (c: (typeof lods)[number] | undefined, name: string): Mesh => {
  const m = part(c, name).mesh;
  if (!m) throw new Error(`no mesh in ${name}`);
  return m;
};

describe('loco_440 from far away', () => {
  it('has round domes: broad still in their upper quarter', () => {
    const { positions: P } = mesh(far, 'boiler_domes');
    const all = Array.from({ length: P.length / 3 }, (_, v) =>
      [0, 1, 2].map((k) => P[v * 3 + k] ?? 0),
    );
    const xs = all.map((p) => p[0] ?? 0);
    const middle = (Math.min(...xs) + Math.max(...xs)) / 2;
    for (const back of [true, false]) {
      const dome = all.filter((p) => (p[0] ?? 0) < middle === back);
      const [x, z] = [0, 2].map((k) => dome.map((p) => p[k] ?? 0)) as [number[], number[]];
      const axis = (Math.min(...x) + Math.max(...x)) / 2;
      const [low, top] = [Math.min(...z), Math.max(...z)];
      const wide = (from: number): number =>
        Math.max(
          ...dome
            .filter((p) => (p[2] ?? 0) >= low + from * (top - low))
            .map((p) => dmath.hypot((p[0] ?? 0) - axis, p[1] ?? 0)),
        );
      expect(wide(0.75)).toBeGreaterThan(0.6 * wide(0));
    }
  });

  it('has a blue-black jacket, as near by', () => {
    const { colors } = mesh(far, 'boiler_barrel');
    const sum = [0, 1, 2].map((k) => colors.reduce((s, c, i) => (i % 3 === k ? s + c : s), 0));
    expect(sum[2] ?? 0).toBeGreaterThan(sum[0] ?? 0);
  });

  it('keeps its gold bands: brass right round the boiler, over the jacket', () => {
    const brass = stripRect('brass');
    const { positions: P, uvs } = mesh(far, 'boiler_front');
    const at = new Set<string>();
    for (let v = 0; v < P.length / 3; v++) {
      const t = uvs[v * 2 + 1] ?? 0;
      if (t >= brass.v0 && t <= brass.v1) at.add((P[v * 3] ?? 0).toFixed(1));
    }
    expect(at.size).toBeGreaterThanOrEqual(3);
  });

  for (const name of ['rod_side', 'rod_main', 'crosshead'])
    for (const side of ['l', 'r'])
      it(`runs its ${name}_${side} as near by`, () => {
        const [a, b] = [part(near, `${name}_${side}`), part(far, `${name}_${side}`)];
        expect(b.mesh).toBeDefined();
        expect(b.motion).toEqual(a.motion);
      });
});

describe('loco_440 tyres', () => {
  it('are smooth rolled steel, not the cast strip', () => {
    const cast = stripRect('iron_cast');
    for (const c of lods)
      for (const p of c.parts) {
        if (!/_(wheel|flange)_[lr]$/.test(p.name) || !p.mesh) continue;
        const rough = p.mesh.uvs.filter((t, i) => i % 2 === 1 && t >= cast.v0 && t <= cast.v1);
        expect({ part: p.name, rough: rough.length }).toEqual({ part: p.name, rough: 0 });
      }
  });
});
