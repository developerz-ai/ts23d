// The basket's straps carry its band. Failure first: they passed 4 to 5 mm outside it, so the whole rim
// stood on nothing but the perforated sheet.

import { describe, expect, it } from 'bun:test';
import { createRng, dmath, type Mesh } from '@developerz.ai/ts23d';
import { connectionsFar } from '@developerz.ai/ts23d/qa';
import { compiled } from '@developerz.ai/ts23d/testing';
import { BAND_R, BAND_Z, BIN, STRAP_T, skinR, strap } from './bin-parts.ts';
import { GREEN } from './materials.ts';
import * as street from './street_furniture.ts';
import { stretches } from './wear.ts';

describe('litter bin band', () => {
  it('is borne by the back of every strap where the strap passes its lower edge', () => {
    for (const [lod, sides] of [
      [0, 36],
      [1, 18],
    ] as const) {
      // Every strap meets the band's polygon as the first does, at 15°.
      const half = Math.PI / sides;
      const off = ((Math.PI / 12) % (2 * half)) - half;
      const band = (BAND_R * dmath.cos(half)) / dmath.cos(off);
      const { positions: p } = strap(lod);
      const back: number[] = [];
      for (let i = 0; i < p.length; i += 3)
        if (Math.abs((p[i + 2] ?? 0) - BAND_Z) < 0.012) back.push(p[i] ?? 0);
      expect(Math.min(...back) - band).toBeWithin(-0.0025, 0.0001);
    }
  });
});

describe('the set far off', () => {
  it('holds every piece it keeps', () => {
    for (const a of Object.values(street)) {
      const [near, ...far] = ([0, 1, 2] as const).map((lod) => compiled(a, lod));
      if (!near) throw new Error('no LOD0');
      for (const c of far) expect(connectionsFar([near, c]).map((f) => f.message)).toEqual([]);
    }
  });
});

// The paint was off all round the rim and the hoop alike, one even ring each, and the rust on the floor lay
// in slices of a pie, because the floor was a fan.
describe('litter bin wear', () => {
  const frame = (): Mesh => {
    const m = compiled(street.litter_bin, 0).parts.find((p) => p.name === 'frame')?.mesh;
    if (!m) throw new Error('no frame');
    return m;
  };
  /** Bare share of a ring: vertices far redder than the paint, by bearing, among those `here` picks. */
  const bare = (m: Mesh, here: (r: number, z: number, up: number) => boolean): boolean[] => {
    const by = new Map<number, number>();
    for (let v = 0; v < m.positions.length / 3; v++) {
      const [x = 0, y = 0, z = 0] = [0, 1, 2].map((k) => m.positions[v * 3 + k] ?? 0);
      if (!here(dmath.hypot(x, y), z, m.normals[v * 3 + 2] ?? 0)) continue;
      const b = Math.round(((dmath.atan2(y, x) * 180) / Math.PI + 360) / 10) % 36;
      by.set(b, Math.max(by.get(b) ?? 0, m.colors[v * 3] ?? 0));
    }
    expect(by.size).toBe(36);
    return [...by].sort((a, b) => a[0] - b[0]).map(([, red]) => red > GREEN[0] * 9);
  };
  const runs = (ring: readonly boolean[]): number =>
    ring.filter((on, i) => on && !ring[(i + 35) % 36]).length;

  it('leaves paint between the worn stretches of rim and hoop', () => {
    const m = frame();
    for (const [what, here] of [
      ['rim', (r: number, z: number) => z > BIN.height - 0.001 && r > BAND_R + 0.002],
      [
        'hoop',
        (r: number, z: number) =>
          Math.abs(z - BIN.hoop) < 0.006 && r > skinR(BIN.hoop) + STRAP_T + 0.004,
      ],
    ] as const) {
      const ring = bare(m, here);
      const share = ring.filter(Boolean).length / 36;
      expect([what, share > 0.1, share < 0.75, runs(ring) >= 2]).toEqual([what, true, true, true]);
    }
  });

  it('has a floor whose corners join a handful of faces, not a fan', () => {
    const m = frame();
    const uses = new Map<string, number>();
    for (const v of m.indices) {
      const [x = 0, y = 0, z = 0] = [0, 1, 2].map((k) => m.positions[v * 3 + k] ?? 0);
      if (Math.abs(z - 0.02) > 1e-5 || dmath.hypot(x, y) > BIN.bottom - 0.03) continue;
      const at = `${x.toFixed(4)} ${y.toFixed(4)}`;
      uses.set(at, (uses.get(at) ?? 0) + 1);
    }
    expect(uses.size).toBeGreaterThan(60);
    expect(Math.max(...uses.values())).toBeLessThanOrEqual(8);
  });

  it('wears stretches of different length and depth', () => {
    const at = stretches(createRng(7).fork('ring'), 5, 0.5);
    const ring = Array.from({ length: 720 }, (_, i) => at((i / 720) * Math.PI * 2));
    expect(ring.filter((v) => v > 0).length / 720).toBeWithin(0.3, 0.7);
    const deep: number[] = [];
    ring.forEach((v, i) => {
      const [a, b] = [ring[(i + 719) % 720] ?? 0, ring[(i + 1) % 720] ?? 0];
      if (v > 0.3 && v > a && v >= b) deep.push(v);
    });
    expect(new Set(deep.map((v) => v.toFixed(2))).size).toBeGreaterThan(2);
    // It closes: no step where the bearing starts again.
    expect(Math.abs(at(-1e-6) - at(Math.PI * 2 - 1e-6))).toBeLessThan(1e-3);
  });
});
