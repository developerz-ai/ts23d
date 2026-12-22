// Cloth and a face, not pipes and a blank. Failure first: the sleeve as it was (folds of a few
// millimetres on a smooth taper) is a pipe to the eye.

import { describe, expect, it } from 'bun:test';
import { dmath, type Lod, type Mesh, type Vec3 } from '@developerz.ai/ts23d';
import { sleeve, trouserLeg } from './body.ts';
import { HEAD, head } from './head.ts';
import { creased, limb, type Station, st } from './limb.ts';
import { armOf, DEFAULT_POSE, legOf } from './skeleton.ts';
import { CLOTH } from './style.ts';

const at = (m: Mesh, i: number, from: ArrayLike<number> = m.positions): Vec3 => [
  from[i * 3] ?? 0,
  from[i * 3 + 1] ?? 0,
  from[i * 3 + 2] ?? 0,
];

/** Mean radius of a limb's skin round the line a → b, in 1 cm steps along it. */
function girths(m: Mesh, a: Vec3, b: Vec3): number[] {
  const d: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const l = dmath.hypot(...d);
  const bins = new Map<number, number[]>();
  for (let i = 0; i < m.positions.length / 3; i++) {
    const p = at(m, i);
    const r: Vec3 = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
    const s = (r[0] * d[0] + r[1] * d[1] + r[2] * d[2]) / l;
    if (s < 0 || s > l) continue;
    const off = dmath.hypot(r[0] - (d[0] * s) / l, r[1] - (d[1] * s) / l, r[2] - (d[2] * s) / l);
    const k = Math.round(s * 100);
    bins.set(k, [...(bins.get(k) ?? []), off]);
  }
  return [...bins.entries()]
    .sort((x, y) => x[0] - y[0])
    .map(([, v]) => v.reduce((x, y) => x + y, 0) / v.length);
}

/** Valleys along a limb: places its skin dips `deep` metres under both neighbours' crests. */
function valleys(g: readonly number[], deep: number): number {
  let [n, crest, low] = [0, 0, Number.POSITIVE_INFINITY];
  for (const r of g) {
    if (crest - low > deep && r - low > deep) {
      n++;
      crest = r;
      low = r;
    }
    if (r > crest) [crest, low] = [r, r];
    low = Math.min(low, r);
  }
  return n;
}

const arm = armOf(1, undefined);
const leg = legOf(1, DEFAULT_POSE);

describe('cloth', () => {
  it('sees the old sleeve: a smooth taper', () => {
    const line = (t: number): Vec3 => [0, 0, 0.5 * t];
    const old: Station[] = [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) =>
      st(line(t), 0.06 - 0.02 * t, 0.06 - 0.02 * t, 0.06 - 0.02 * t, { lod: 0, fold: 0.05 }),
    );
    const m = limb({ lod: 0, stations: old, segments: 12, color: CLOTH });
    expect(valleys(girths(m, line(0), line(1)), 0.004)).toBe(0);
  });

  it('gathers in creases at the elbow and knee, and the sleeve ends in a cuff', () => {
    const s = sleeve(0, arm, 1, CLOTH, 1);
    expect(valleys(girths(s.upper, arm.shoulder, arm.elbow), 0.004)).toBeGreaterThanOrEqual(1);
    const fore = girths(s.fore, arm.elbow, arm.wrist);
    expect(valleys(fore, 0.004)).toBeGreaterThanOrEqual(2);
    const t = trouserLeg(0, leg, 1, CLOTH);
    expect(valleys(girths(t.thigh, leg.hip, leg.knee), 0.004)).toBeGreaterThanOrEqual(1);
    expect(valleys(girths(t.shin, leg.knee, leg.ankle), 0.004)).toBeGreaterThanOrEqual(1);
  });

  it('lies dark in its valleys, and gear lies on the body under the creases', () => {
    const s = sleeve(0, arm, 1, CLOTH, 1);
    const m = creased(s.fore, s.valleys);
    const tone = Array.from({ length: m.colors.length / 3 }, (_, i) => at(m, i, m.colors)[1]);
    expect(Math.min(...tone)).toBeLessThan(0.7 * CLOTH[1]);
    expect(Math.max(...tone)).toBeCloseTo(CLOTH[1], 2);
    expect(s.on.stations.every((q) => q.valley === undefined)).toBe(true);
  });
});

/** How far a face profile stands at height `z` over the eyes, on the midline (m). */
function profile(m: Mesh, z: number): { x: number; tone: number } {
  let best = { d: 1, x: 0, tone: 0 };
  for (let i = 0; i < m.positions.length / 3; i++) {
    const p = at(m, i);
    const d = Math.abs(p[2] - HEAD[2] - z);
    if (Math.abs(p[1]) < 2e-3 && p[0] > HEAD[0] + 0.05 && d < best.d)
      best = { d, x: p[0], tone: at(m, i, m.colors)[0] };
  }
  return best;
}

describe('the face', () => {
  for (const lod of [0] as Lod[])
    it('has a mouth line between two lips, a chin and a nose that stands out', () => {
      const m = head(lod);
      const [chin, lower, mouth, upper, nose] = [-0.1, -0.072, -0.065, -0.058, -0.037].map((z) =>
        profile(m, z),
      ) as [Spot, Spot, Spot, Spot, Spot];
      type Spot = ReturnType<typeof profile>;
      expect(lower.x - mouth.x).toBeGreaterThan(0.003);
      expect(upper.x - mouth.x).toBeGreaterThan(0.003);
      expect(mouth.tone).toBeLessThan(0.5 * lower.tone);
      expect(nose.x - upper.x).toBeGreaterThan(0.012);
      expect(chin.x).toBeGreaterThan(mouth.x - 0.002);
    });
});
