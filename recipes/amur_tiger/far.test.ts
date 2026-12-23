// The far tiger is striped as the near one is, on flank, legs and tail, and its legs have joints. (Its
// first far coat carried fat wedges on the flank and nothing below the elbow or behind the croup.)

import { describe, expect, it } from 'bun:test';
import { dmath, type Mesh, type Vec3 } from '@developerz.ai/ts23d';
import { legAxis, sections } from '../_lib/creature/coat-fixtures.ts';
import { lodDrift } from '../_lib/creature/lod-drift.ts';
import { amur_tiger } from './amur_tiger.ts';
import { bodyField } from './body.ts';
import { bodyPaint } from './coat.ts';
import { legsLowpoly } from './far-legs.ts';
import { DOWN } from './far-stripes.ts';
import { legBands } from './leg-stripes.ts';
import { SK } from './skeleton.ts';
import { farStripeLines, tailCoord } from './stripes.ts';
import { TAIL_PIVOT, tailMesh } from './tail.ts';

const SLOW = 120_000;

interface Face {
  readonly mid: Vec3;
  readonly lum: number;
}

const faces = (m: Mesh): Face[] =>
  Array.from({ length: m.indices.length / 3 }, (_, t) => {
    const ids = [0, 1, 2].map((k) => m.indices[t * 3 + k] ?? 0);
    const mean = (a: Float32Array, k: number): number =>
      ids.reduce((s, i) => s + (a[i * 3 + k] ?? 0), 0) / 3;
    return {
      mid: [mean(m.positions, 0), mean(m.positions, 1), mean(m.positions, 2)],
      lum: 0.2126 * mean(m.colors, 0) + 0.7152 * mean(m.colors, 1) + 0.0722 * mean(m.colors, 2),
    };
  });

/** Dark against the orange or the white of the coat round it. */
const DARK = 0.04;

describe('the far tiger’s stripes', () => {
  it('are on every leg: three bands and more behind, one and more before, on the outer side', () => {
    const legs = faces(legsLowpoly(bodyPaint(2), bodyField(2))).filter(
      (f) => f.lum < DARK && f.mid[2] > 0.13,
    );
    for (const side of [0, 1] as const) {
      const mine = legs.filter((f) => (side === 0 ? f.mid[1] > 0 : f.mid[1] < 0));
      // Four triangles a band.
      const count = (hind: boolean): number => mine.filter((f) => f.mid[0] < 0 === hind).length / 4;
      expect(count(true)).toBeGreaterThanOrEqual(3);
      expect(count(false)).toBeGreaterThanOrEqual(1);
      expect(count(true)).toBeLessThanOrEqual(legBands('hind', side).length);
      for (const f of mine)
        expect(Math.abs(f.mid[1])).toBeGreaterThan(f.mid[0] < 0 ? SK.hind.hock[1] - 0.02 : 0.1);
    }
  });

  it('ring the tail, dark and pale in turn, to a black end', () => {
    const along = faces(tailMesh(2))
      .map((f) => ({
        ...f,
        t: tailCoord([f.mid[0] + TAIL_PIVOT[0], f.mid[1] + TAIL_PIVOT[1], f.mid[2] + TAIL_PIVOT[2]])
          .t,
      }))
      .sort((a, b) => a.t - b.t);
    const bands: boolean[] = [];
    for (let t = 0.02; t < 1; t += 0.01) {
      const here = along.filter((f) => Math.abs(f.t - t) < 0.012);
      if (here.length === 0) continue;
      const dark = here.filter((f) => f.lum < DARK).length / here.length > 0.5;
      if (dark !== bands[bands.length - 1]) bands.push(dark);
    }
    expect(bands.filter(Boolean).length).toBeGreaterThanOrEqual(5);
    expect(bands[bands.length - 1]).toBe(true);
  });

  it('are narrow on the flank: as the near ones are, none over 5.5 cm (9 cm before)', () => {
    const lines = farStripeLines(DOWN);
    const widths = lines.map((l) => 2 * Math.max(...l.points.map((p) => p.w)));
    expect(Math.max(...widths)).toBeLessThan(0.055);
    // A third of a wedge's width in the middle of the pack, and most of the near coat's lines.
    expect(widths.sort((a, b) => a - b)[Math.floor(widths.length / 2)]).toBeLessThan(0.04);
    expect(lines.length).toBeGreaterThan(28);
    // From the back to the white edge, not chips.
    for (const { points } of lines) {
      const [top, tip] = [points[0], points[points.length - 1]];
      expect((top?.z ?? 0) - (tip?.z ?? 0)).toBeGreaterThan(0.12);
      expect(dmath.hypot(tip?.w ?? 1, 0)).toBe(0);
    }
  });
});

describe('the far tiger beside the near one', () => {
  it(
    'keeps its colours at LOD1 and LOD2',
    () => {
      const far = lodDrift(amur_tiger, 2);
      expect(far.squares).toBeGreaterThan(100);
      expect(far.mean).toBeLessThan(4.4);
      expect(lodDrift(amur_tiger, 1).mean).toBeLessThan(1.6);
    },
    SLOW,
  );

  it('stands on the near one’s legs: no thinner at any height (a fifth thinner before, a tube a joint)', () => {
    const { fore, hind } = SK;
    for (const joints of [
      [fore.shoulder, fore.elbow, fore.wrist, fore.paw],
      [hind.hip, hind.knee, hind.hock, hind.paw],
    ]) {
      const [near, far] = ([0, 2] as const).map((lod) =>
        sections(amur_tiger, legAxis(joints), [0.15, 0.36], 8, lod),
      );
      near?.forEach((s, i) => {
        const depth = (far?.[i]?.depth ?? 0) / s.depth;
        expect(depth).toBeGreaterThan(0.92);
        expect(depth).toBeLessThan(1.2);
      });
    }
  });
});
