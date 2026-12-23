// The far head comes off the same sections as the near one, so what names the animal survives the
// switch: the muzzle's length and depth, dark eyes and nose, and a nape that ends inside the neck.
// Failure first: the far sculpt has two cells across a wolf's muzzle.

import { describe, expect, it } from 'bun:test';
import { compile, type Mesh, type Vec3 } from '../core/index.ts';
import type { Field } from '../primitives/index.ts';
import { type CreatureOptions, defineCreature } from './creature.ts';
import { headToWorld } from './creature-bones.ts';
import { v3 } from './creature-curve.ts';
import { farHead } from './creature-far-head.ts';
import { headEdits, headLayout } from './creature-head.ts';
import { headStations } from './creature-head-block.ts';
import { sectionAt } from './creature-head-loft.ts';
import { creatureCells } from './creature-lod.ts';
import { sculptPiece } from './creature-mesh.ts';
import { bonesOf } from './creature-skeleton.ts';
import type { CreatureSpec } from './creature-spec.ts';

const base: CreatureSpec = {
  skeleton: 'quadruped',
  mass: 40,
  length: 1.15,
  height: 0.8,
  coat: 0.03,
  colours: {
    coat: [0.4, 0.35, 0.3],
    nose: [0.02, 0.02, 0.02],
    iris: [0.6, 0.4, 0.1],
    keratin: [0.1, 0.09, 0.08],
  },
};
const COAT: Vec3 = [0.4, 0.35, 0.3];

const points = (m: Mesh): Vec3[] =>
  Array.from({ length: m.positions.length / 3 }, (_, i) => [
    m.positions[i * 3] ?? 0,
    m.positions[i * 3 + 1] ?? 0,
    m.positions[i * 3 + 2] ?? 0,
  ]);

/** Half-width of a head mesh where a plane at x cuts it. */
function halfAt(m: Mesh, x: number): number {
  const p = points(m);
  let half = 0;
  for (let t = 0; t < m.indices.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = p[m.indices[t + k] ?? 0] ?? [0, 0, 0];
      const b = p[m.indices[t + ((k + 1) % 3)] ?? 0] ?? [0, 0, 0];
      if ((a[0] - x) * (b[0] - x) >= 0) continue;
      half = Math.max(half, Math.abs(a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0])));
    }
  return half;
}

describe.each(['canid', 'ursid', 'felid'] as const)('the far head: %s', (family) => {
  const spec: CreatureSpec = { ...base, family, face: { preset: family } };
  const b = bonesOf(spec);
  const l = headLayout(b, spec);
  // A neck as the body's coated one: a tube round its bones.
  const nodes = b.neck;
  const neck: Field = (p) =>
    Math.min(
      ...nodes.slice(1).map((n, i) => {
        const a = nodes[i] ?? n;
        const d = v3.sub(n.at, a.at);
        const t = Math.max(0, Math.min(1, v3.dot(v3.sub(p, a.at), d) / (v3.dot(d, d) || 1)));
        return v3.len(v3.sub(p, v3.lerp(a.at, n.at, t))) - (a.r + (n.r - a.r) * t) - 0.03;
      }),
    );
  const m = farHead(b, spec, l, neck, () => COAT, spec.colours.nose);
  const { profile } = l;
  if (!m || !profile) throw new Error('a measured head has a far head');

  it('keeps the end of the muzzle, which the far cells wore down to a point', () => {
    const x = l.L - l.rt;
    const wide = sectionAt(headStations(l, profile))(x)[2];
    expect(Math.abs(halfAt(m, x) / wide - 1)).toBeLessThan(0.1);
    expect(m.indices.length / 3).toBeLessThan(700);
    // The sculpt it replaced, a tip radius behind the nose (a cat's broad muzzle came through better).
    if (family === 'felid') return;
    const res = creatureCells(b, 2, false).hres;
    const he = headEdits(b, spec, 2, res);
    const old = sculptPiece({ edits: [...he.edits, ...he.jaw], res, color: COAT, mirror: true });
    expect(halfAt(old.mesh, x) / wide).toBeLessThan(0.8);
  });

  it('runs into the neck and ends under its skin: a skull closed off behind stood on it as a ball', () => {
    const rear = points(m).filter((p) => p[0] < -0.02 * l.L);
    expect(rear.length).toBeGreaterThan(8);
    for (const p of rear) expect(neck(headToWorld(b.head, p))).toBeLessThan(0);
    const atlasR = nodes[nodes.length - 1]?.r ?? 0;
    expect(Math.max(...rear.map((p) => v3.len(p)))).toBeGreaterThan(atlasR);
  });

  it('looks: dark eyes in the orbits and dark leather at the end', () => {
    const dark = points(m).filter((_, i) => (m.colors[i * 3] ?? 1) < 0.05);
    const near = (at: Vec3, r: number): boolean => dark.some((p) => v3.len(v3.sub(p, at)) < r);
    // (Each side on its own: folded onto one, a single eye passed for both.)
    const [x, y, z] = l.eye.centre;
    expect(y).toBeGreaterThan(l.eye.r);
    for (const side of [1, -1]) expect(near([x, side * y, z], l.eye.r * 1.6)).toBe(true);
    expect(near(l.nose, l.rt)).toBe(true);
    expect(Math.max(...dark.map((p) => p[0]))).toBeGreaterThan(0.97 * l.L);
  });
});

describe('a head without a measured profile', () => {
  it('has no sections to loft: the far sculpt stays', () => {
    const spec: CreatureSpec = { ...base };
    const b = bonesOf(spec);
    expect(
      farHead(
        b,
        spec,
        headLayout(b, spec),
        () => 1,
        () => COAT,
        COAT,
      ),
    ).toBeNull();
  });
});

describe('a head built for its shape only (`paint: false`)', () => {
  const PATTERNED: CreatureSpec = { ...base, pattern: { kind: 'stripes', scale: 0.08 } };
  const measured: CreatureSpec = { ...PATTERNED, family: 'canid', face: { preset: 'canid' } };
  /** The colours on the far head part, its ears' too. */
  const shades = (spec: CreatureSpec, paint: boolean): Vec3[] => {
    const { parts } = compile(defineCreature({ name: 'flat', spec, options: { paint } }), {
      lod: 2,
    });
    const c = parts.find((p) => p.name === 'head')?.mesh?.colors ?? new Float32Array();
    const rgb = Array.from({ length: c.length / 3 }, (_, i) => c.slice(i * 3, i * 3 + 3).join());
    return [...new Set(rgb)].map((t) => t.split(',').map(Number) as [number, number, number]);
  };
  const NOSE = base.colours.nose;
  const EYE: Vec3 = [0.03, 0.025, 0.02];
  const has = (all: readonly Vec3[], c: Vec3): boolean =>
    all.some((q) => v3.len(v3.sub(q, c)) < 1e-6);

  it('wears the flat coat, its nose and its two eyes, and no paint', () => {
    expect(shades(measured, true).length).toBeGreaterThan(20);
    const bare = shades(measured, false);
    for (const c of [COAT, NOSE, EYE]) expect(has(bare, c)).toBe(true);
    expect(bare.length).toBe(3);
  }, 120_000);

  it('sculpted, it has no eye spot: only the nose, running out into the coat', () => {
    expect(has(shades(PATTERNED, true), COAT)).toBe(false);
    const bare = shades(PATTERNED, false);
    expect(has(bare, COAT)).toBe(true);
    for (const c of bare) {
      const t = (c[0] - NOSE[0]) / (COAT[0] - NOSE[0]);
      expect(v3.len(v3.sub(c, v3.lerp(NOSE, COAT, t)))).toBeLessThan(1e-6);
    }
  }, 120_000);
});

describe('a head a recipe sculpts on', () => {
  it('keeps its own forms at the far LOD: the sections know nothing of them', () => {
    const spec: CreatureSpec = { ...base, family: 'canid', face: { preset: 'canid' } };
    /** Highest point of the far head, with or without a knob on its crown. */
    const top = (options: CreatureOptions): number => {
      const parts = compile(defineCreature({ name: 'knob', spec, options }), { lod: 2 }).parts;
      const m = parts.find((p) => p.name === 'head')?.mesh;
      return m ? Math.max(...points(m).map((p) => p[2])) : 0;
    };
    const knob: CreatureOptions = {
      head: (l) => [{ shape: 'sphere', at: [0.4 * l.lc, 0, l.zm + 0.9 * l.L], size: 0.3 * l.L }],
    };
    expect(top(knob)).toBeGreaterThan(top({}) + 0.03);
  });
});
