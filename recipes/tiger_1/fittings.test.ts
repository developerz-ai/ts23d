// The fittings lie on what carries them. Failure first: laid straight from the head of the bin's back to
// its foot, the ribs and hasps ran through the bulge between and only their ends showed.
import { describe, expect, test } from 'bun:test';
import type { Mesh, Vec2 } from '@developerz.ai/ts23d';
import { frontGuard, GUARD } from './corners.ts';
import {
  type Bin,
  binFittings,
  guardFittings,
  type Look,
  loaderHatch,
  loaderLid,
  loaderPeriscope,
} from './fittings.ts';

const LOOK: Look = { paint: [1, 0, 0], groove: [0, 1, 0], steel: [0, 0, 1] };
const BIN: Bin = {
  lid: [
    [-1.5, 0.62],
    [-1.95, 0.6],
  ],
  back: [
    [-1.95, 0.6],
    [-2.02, 0.4],
    [-1.95, 0.17],
  ],
  half: 0.775,
};

/** How far a point (x, z) stands off a run of faces, outward, at its height or its length. */
function proud([x, z]: Vec2, run: readonly Vec2[], by: 'x' | 'z'): number {
  for (let i = 0; i + 1 < run.length; i++) {
    const [[ax, az], [bx, bz]] = [run[i] ?? [0, 0], run[i + 1] ?? [0, 0]];
    const [p, a, b] = by === 'x' ? [z, az, bz] : [x, ax, bx];
    if ((p - a) * (p - b) > 0 || a === b) continue;
    const t = (p - a) / (b - a);
    return by === 'x' ? ax + (bx - ax) * t - x : z - (az + (bz - az) * t);
  }
  return Number.NaN;
}

/** Greatest stand-off of each colour's triangles along the run, by station; clear of the run's ends. */
function standOff(m: Mesh, channel: number, run: readonly Vec2[], by: 'x' | 'z'): number[] {
  const at = new Map<number, number>();
  for (let t = 0; t < m.indices.length; t += 3)
    for (const e of [0, 1, 2]) {
      const [a = 0, b = 0] = [m.indices[t + e], m.indices[t + ((e + 1) % 3)]];
      if ((m.colors[a * 3 + channel] ?? 0) < 0.5) continue;
      for (let k = 0; k <= 40; k++) {
        const [x = 0, z = 0] = [0, 2].map((c) => {
          const [p = 0, q = 0] = [m.positions[a * 3 + c], m.positions[b * 3 + c]];
          return p + ((q - p) * k) / 40;
        });
        const off = proud([x, z], run, by);
        const key = Math.round((by === 'x' ? z : x) * 50);
        const inner = by === 'z' || (x < -1.93 && z > 0.21 && z < 0.59);
        if (inner && Number.isFinite(off)) at.set(key, Math.max(at.get(key) ?? -1, off));
      }
    }
  // The end stations hold a beam's end face alone, inner edge and all.
  return [...at]
    .sort((a, b) => a[0] - b[0])
    .slice(1, -1)
    .map(([, off]) => off);
}

describe('tiger_1 fittings', () => {
  test('ribs and hasps stand proud of the bin all the way down its back', () => {
    const m = binFittings(BIN, LOOK);
    for (const channel of [0, 2]) {
      const off = standOff(m, channel, BIN.back, 'x');
      expect(off.length).toBeGreaterThan(0);
      expect(Math.min(...off)).toBeGreaterThan(0.003);
      expect(Math.max(...off)).toBeLessThan(0.03);
    }
  });

  test('the flap joint and the ribs lie on the mudguard, over its brow and down its lip', () => {
    const top = frontGuard(1.16);
    const off = standOff(guardFittings(top, 1, GUARD, LOOK), 0, top.slice(0, 3), 'z');
    expect(Math.min(...off)).toBeGreaterThan(0.002);
    expect(Math.max(...off)).toBeLessThan(0.025);
  });
});

describe("D1318: the loader's hatch", () => {
  const spanOf = (m: Mesh, k: 0 | 1 | 2): [number, number] => {
    const v = Array.from(m.positions).filter((_, i) => i % 3 === k);
    return [Math.min(...v), Math.max(...v)];
  };

  test('is a rounded rectangle, 400 × 550 mm, right of and behind the ring centre', () => {
    for (const chords of [1, 5]) {
      const lid = loaderLid(0.85, chords, [1, 1, 1]);
      const [x, y] = [spanOf(lid, 0), spanOf(lid, 1)];
      expect(x[1] - x[0]).toBeCloseTo(0.4, 3);
      expect(y[1] - y[0]).toBeCloseTo(0.55, 3);
      expect((x[0] + x[1]) / 2).toBeCloseTo(-0.1, 3);
      expect((y[0] + y[1]) / 2).toBeCloseTo(-0.65, 3);
    }
  });

  test('its frame lies on the roof, and the periscope stands clear ahead of it', () => {
    const hatch = loaderHatch(0.85, LOOK);
    expect(spanOf(hatch, 2)[0]).toBeLessThan(0.85);
    expect(spanOf(loaderPeriscope(0.85, LOOK, [0, 0, 0]), 0)[0]).toBeGreaterThan(
      spanOf(hatch, 0)[1] + 0.1,
    );
  });
});
