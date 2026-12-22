import { describe, expect, it } from 'bun:test';
import {
  boundsOf,
  compile,
  defineAsset,
  dmath,
  type Lod,
  type Mesh,
  Ts23dError,
  translate,
  triangleCount,
} from '../core/index.ts';
import { stripRect } from '../material/index.ts';
import { beam, box } from '../primitives/index.ts';
import { runQa } from '../qa/index.ts';
import { type RoofMeshOptions, roof, roofInfo, roofMesh } from './roof.ts';
import { type RoofType, ridgeHeight, roofShape } from './roof-shape.ts';

const RAD = Math.PI / 180;
const base: RoofMeshOptions = {
  type: 'gable',
  footprint: [9, 6.5],
  pitchDeg: 40,
  at: [0, 0, 5],
  color: [0.3, 0.32, 0.38],
};

const invalid = (f: () => unknown): Ts23dError => {
  try {
    f();
  } catch (e) {
    if (e instanceof Ts23dError) return e;
    throw e;
  }
  throw new Error('expected a Ts23dError');
};

/** Signed volume by the divergence theorem: origin-independent only for a closed surface. */
function volume(m: Mesh): number {
  let v = 0;
  const p = (i: number): [number, number, number] => [
    m.positions[i * 3] ?? 0,
    m.positions[i * 3 + 1] ?? 0,
    m.positions[i * 3 + 2] ?? 0,
  ];
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [p(m.indices[t] ?? 0), p(m.indices[t + 1] ?? 0), p(m.indices[t + 2] ?? 0)];
    v +=
      (a[0] * (b[1] * c[2] - b[2] * c[1]) -
        a[1] * (b[0] * c[2] - b[2] * c[0]) +
        a[2] * (b[0] * c[1] - b[1] * c[0])) /
      6;
  }
  return v;
}

describe('roof', () => {
  it('refuses a type, ridge or low side it does not know, naming the ones it does', () => {
    const typo = invalid(() => roofMesh({ ...base, type: 'gabled' as RoofType }));
    expect(typo.message).toContain("roof type 'gabled'");
    expect(typo.fix).toContain('gambrel');
    expect(invalid(() => roofMesh({ ...base, ridge: 'z' as 'x' })).message).toContain("ridge 'z'");
    const shed = invalid(() => roofMesh({ ...base, type: 'shed', low: 'north' as 'front' }));
    expect(shed.message).toContain("low 'north'");
  });

  it('names the rake when the rake is wrong, and refuses a chimney off the walls or below the slope', () => {
    for (const rake of [-1, Number.NaN, 5]) {
      const e = invalid(() => roofMesh({ ...base, rake }));
      expect(e.code).toBe('T3D_RECIPE_INVALID');
      expect(e.message).toContain('roof rake');
      expect(e.message).not.toContain('overhang is');
    }
    expect(invalid(() => roofMesh({ ...base, overhang: -1 })).message).toContain('roof overhang');
    const stack = { color: [0.6, 0.3, 0.2] as const };
    // 9 × 6.5 m footprint: x = 10 is past the gable wall, y = 3.1 straddles the eave wall.
    for (const at of [
      [10, 0.5],
      [0, 3.1],
      [-4.2, 0],
    ] as const) {
      const e = invalid(() => roofMesh({ ...base, chimneys: [{ ...stack, at }] }));
      expect(e.code).toBe('T3D_RECIPE_INVALID');
      expect(e.fix).toContain('inside the wall line');
    }
    for (const bad of [
      { height: -5 },
      { height: 0 },
      { height: Number.NaN },
      { size: [0, 0.5] },
    ] as const) {
      const e = invalid(() =>
        roofMesh({ ...base, chimneys: [{ ...stack, at: [1, 0.5], ...bad }] }),
      );
      expect(e.code).toBe('T3D_RECIPE_INVALID');
      expect(e.fix).toContain('0.3–10 m');
    }
  });

  it('gambrel: the knee is a share of the half-span across the ridge, whichever way it runs', () => {
    for (const ridge of ['x', 'y'] as const) {
      const o = {
        ...base,
        type: 'gambrel' as const,
        footprint: [8, 6] as const,
        pitchDeg: 65,
        knee: 0.45,
        ridge,
      };
      const s = roofShape(o);
      expect(s.D).toBe(ridge === 'x' ? 3 : 4);
      // Where lower and upper slope meet: the lower one has run knee × D in from the wall line.
      const [lower, , upper] = s.under;
      if (!lower || !upper) throw new Error('gambrel has four planes');
      const b = (upper.c - lower.c) / (upper.gb - lower.gb);
      expect(s.D - Math.abs(b)).toBeCloseTo(0.45 * s.D, 9);
    }
  });

  it('rejects impossible pitches, footprints and mansard slopes with a fix', () => {
    for (const pitchDeg of [0, 2, 89, Number.NaN]) {
      const e = invalid(() => roofMesh({ ...base, pitchDeg }));
      expect(e.code).toBe('T3D_RECIPE_INVALID');
      expect(e.fix).toContain('°');
    }
    expect(invalid(() => roofMesh({ ...base, footprint: [0, 4] })).code).toBe('T3D_RECIPE_INVALID');
    expect(invalid(() => roofMesh({ ...base, thickness: 0 })).code).toBe('T3D_RECIPE_INVALID');
    const m = invalid(() =>
      roofMesh({ ...base, type: 'mansard', pitchDeg: 30, upperPitchDeg: 40 }),
    );
    expect(m.fix).toContain('shallower');
  });

  it('puts the ridge exactly at half-span · tan(pitch) + slab, and LOD2 at the bare rafter line', () => {
    const t = 0.18;
    const under = 5 + 3.25 * dmath.tan(40 * RAD);
    expect(ridgeHeight(base)).toBeCloseTo(under + t / dmath.cos(40 * RAD), 9);
    const lod0 = boundsOf(roofMesh({ ...base, caps: false }, 0));
    expect(lod0.max[2]).toBeCloseTo(under + t / dmath.cos(40 * RAD), 4);
    expect(boundsOf(roofMesh(base, 2)).max[2]).toBeCloseTo(under, 4);
    // Ridge along the long side (X) by default: eaves overhang 0.35 on Y, rake 0.35 on X.
    expect(lod0.max[1]).toBeCloseTo(3.25 + 0.35, 4);
    expect(lod0.max[0]).toBeCloseTo(4.5 + 0.35, 4);
  });

  it('rests on the wall plate: the underside meets the wall line at plate height', () => {
    const info = roofInfo(base);
    // The top at the wall line sits one vertical slab thickness above the plate.
    expect(info.heightAt(0, 3.25)).toBeCloseTo(5 + 0.18 / dmath.cos(40 * RAD), 6);
    expect(info.eave).toBeCloseTo(5 - 0.35 * dmath.tan(40 * RAD), 6);
    const walls = boundsOf(roofMesh({ ...base, caps: false, overhang: 0, rake: 0 }, 2));
    expect(walls.min[2]).toBeCloseTo(5, 6);
  });

  it('turns the ridge with `ridge: y`', () => {
    const info = roofInfo({ ...base, ridge: 'y' });
    expect(info.heightAt(0, -3)).toBeCloseTo(info.heightAt(0, 3), 9);
    expect(info.heightAt(-3, 0)).toBeLessThan(info.heightAt(0, 0) - 1);
  });

  it('builds a closed slab: its volume is outline area × vertical thickness, from any origin', () => {
    const o: RoofMeshOptions = { ...base, type: 'hip', caps: false };
    const m = roofMesh(o, 0);
    const T = 0.18 / dmath.cos(40 * RAD);
    const area = (9 + 0.7) * (6.5 + 0.7);
    expect(volume(m)).toBeCloseTo(area * T, 3);
    expect(volume(translate(m, [13, -7, 4]))).toBeCloseTo(area * T, 3);
  });

  it('lays slates in true-scale bands (0.66 m) up the slope from the eave', () => {
    const m = roofMesh({ ...base, type: 'hip', caps: false }, 0);
    const r = stripRect('slate');
    let checked = 0;
    for (let i = 0; i < m.positions.length / 3; i++) {
      // Vertices of the +Y slope's top surface.
      if ((m.normals[i * 3 + 1] ?? 0) < 0.3 || (m.normals[i * 3 + 2] ?? 0) < 0.5) continue;
      const f = ((m.uvs[i * 2 + 1] ?? 0) - r.v0) / (r.v1 - r.v0);
      const slant = (3.25 + 0.35 - (m.positions[i * 3 + 1] ?? 0)) / dmath.cos(40 * RAD);
      const inBand = slant / 0.66 - Math.floor(slant / 0.66 + 1e-6);
      expect(f).toBeGreaterThanOrEqual(-1e-6);
      expect(f).toBeLessThanOrEqual(1 + 1e-6);
      expect(Math.min(Math.abs(f - inBand), Math.abs(f - 1 - inBand))).toBeLessThan(1e-3);
      checked++;
    }
    expect(checked).toBeGreaterThan(20);
  });

  it('drops detail per LOD and is deterministic', () => {
    const types: RoofType[] = ['gable', 'hip', 'pyramid', 'mansard', 'gambrel', 'shed'];
    for (const type of types) {
      const tris = ([0, 1, 2] as Lod[]).map((l) => triangleCount(roofMesh({ ...base, type }, l)));
      expect(tris[0]).toBeGreaterThan(tris[1] ?? 0);
      expect(tris[1]).toBeGreaterThan(tris[2] ?? 0);
      expect(tris[2]).toBeLessThanOrEqual(40);
    }
    const a = roofMesh({ ...base, chimneys: [{ at: [-2, 1], color: [0.6, 0.3, 0.2] }] });
    const b = roofMesh({ ...base, chimneys: [{ at: [-2, 1], color: [0.6, 0.3, 0.2] }] });
    expect(Buffer.from(a.positions.buffer).equals(Buffer.from(b.positions.buffer))).toBe(true);
  });

  it('draws every crease once, also one that ends on a centre line (-0 and 0 are one place)', () => {
    // Ridges, hips and knees of each shape.
    for (const [type, creases] of [
      ['gable', 1],
      ['hip', 5],
      ['gambrel', 3],
      ['mansard', 13],
    ] as const)
      for (const lod of [0, 1] as Lod[]) {
        const tris = (caps: boolean): number =>
          triangleCount(roofMesh({ ...base, type, caps }, lod));
        const segments = lod === 0 ? 8 : 5;
        const one = triangleCount(
          beam({ from: [0, 0, 0], to: [1, 0, 0], width: 0.1, segments, color: base.color }),
        );
        expect([type, lod, (tris(true) - tris(false)) / one]).toEqual([type, lod, creases]);
      }
  });

  it('passes QA on a house at every LOD (attached, chimney clears the slope)', () => {
    const house = defineAsset({
      name: 'house',
      kind: 'building',
      budget: { triangles: [20000, 6000, 800] },
      build(ctx) {
        ctx.part('walls', box({ size: [9, 6.5, 5], color: [0.6, 0.3, 0.2] }));
        const info = roof(ctx, {
          ...base,
          type: 'hip',
          chimneys: [{ at: [-2, 1], color: [0.6, 0.3, 0.2] }],
        });
        expect(info.ridge).toBeGreaterThan(5);
      },
    });
    for (const lod of [0, 1, 2] as Lod[]) expect(runQa(compile(house, { lod }))).toEqual([]);
    const top = boundsOf(
      roofMesh({ ...base, type: 'hip', chimneys: [{ at: [-2, 1], color: [1, 1, 1] }] }),
    );
    expect(top.max[2]).toBeGreaterThan(roofInfo({ ...base, type: 'hip' }).heightAt(-2, 1) + 0.9);
  });
});
