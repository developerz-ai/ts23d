// The head up close. Failure first: the mouth was a smudge on a mesh too coarse for it, which faded out
// before it came to the snout, and the eye was a black ball.

import { describe, expect, it } from 'bun:test';
import { dmath } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { bluefin_tuna } from './bluefin_tuna.ts';
import { columnAt, eyeCentre, marks, mouthAngle, plainPoint, tOf, Z0 } from './shape.ts';

const body = compiled(bluefin_tuna, 0).parts.find((p) => p.name === 'body')?.mesh;
if (!body) throw new Error('no body');
const count = body.positions.length / 3;
const at = (a: Float32Array, v: number): [number, number, number] => [
  a[v * 3] ?? 0,
  a[v * 3 + 1] ?? 0,
  a[v * 3 + 2] ?? 0,
];
const light = (v: number): number => at(body.colors, v).reduce((s, c) => s + c, 0) / 3;

/** The section's angle at which the plain trunk lies in the direction of `p` from its axis. */
function columnNear(t: number, p: readonly [number, number, number]): number {
  const want = dmath.atan2(p[1], p[2] - Z0);
  let [lo, hi] = [0, Math.PI];
  for (let k = 0; k < 40; k++) {
    const mid = (lo + hi) / 2;
    const q = plainPoint(t, mid);
    if (dmath.atan2(q[1], q[2] - Z0) < want) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** The skin round the mouth at `t`, +Y side. `off`: how far down the plain section from its line each vertex
 * is; `out`: how far it stands out from that section, m. */
const section = (t: number): { off: number; out: number; v: number }[] => {
  const found: { off: number; out: number; v: number }[] = [];
  for (let v = 0; v < count; v++) {
    const p = at(body.positions, v);
    const here = tOf(p[0]);
    if (p[1] < 0.002 || Math.abs(here - t) > 0.0019) continue;
    const [m, q] = [plainPoint(here, mouthAngle(here)), plainPoint(here, columnNear(here, p))];
    const off = dmath.hypot(q[1] - m[1], q[2] - m[2]) * Math.sign(m[2] - q[2]);
    found.push({ off, out: dmath.hypot(p[1], p[2] - Z0) - dmath.hypot(q[1], q[2] - Z0), v });
  }
  return found;
};

describe('the mouth', () => {
  const stations = Array.from({ length: 9 }, (_, i) => 0.02 + 0.01 * i);

  it('is a dark gape from the snout to its corner, between light lips', () => {
    for (const t of stations) {
      const skin = section(t);
      const gape = Math.min(...skin.filter((s) => Math.abs(s.off) < 0.006).map((s) => light(s.v)));
      const lips = skin.filter((s) => Math.abs(s.off) > 0.009 && Math.abs(s.off) < 0.02);
      expect(lips.length).toBeGreaterThan(1);
      expect(gape).toBeLessThan(0.45 * Math.max(...lips.map((s) => light(s.v))));
    }
  });

  it('is cut in: its floor lies under the lips above and below it', () => {
    for (const t of stations.slice(3)) {
      const out = section(t);
      const floor = Math.min(...out.filter((s) => Math.abs(s.off) < 0.006).map((s) => s.out));
      const upper = Math.max(
        ...out.filter((s) => s.off < -0.006 && s.off > -0.02).map((s) => s.out),
      );
      const lower = Math.max(...out.filter((s) => s.off > 0.006 && s.off < 0.02).map((s) => s.out));
      expect(Math.min(upper, lower) - floor).toBeGreaterThan(0.007);
    }
  });
});

describe('the gill cover', () => {
  // Failure first: a groove ran round the body, the skin as high behind it as before: a ring, and no plate.
  /** Along the flank at one height of the section, +Y side: place (share of the length) and how far the skin
   * stands out from the plain trunk there, m, nose to tail. */
  const flank = (turned: number): { t: number; out: number }[] => {
    const found: { t: number; out: number }[] = [];
    for (let v = 0; v < count; v++) {
      const p = at(body.positions, v);
      const t = tOf(p[0]);
      if (p[1] < 0.02 || t < 0.13 || t > 0.29) continue;
      const a = columnNear(t, p);
      if (Math.abs(a - turned) > 0.05) continue;
      const q = plainPoint(t, a);
      found.push({ t, out: dmath.hypot(p[1], p[2] - Z0) - dmath.hypot(q[1], q[2] - Z0) });
    }
    return found.sort((a, b) => a.t - b.t);
  };
  /** Where the skin falls most within a centimetre and a half, and by how much. */
  const edge = (turned: number): { t: number; fall: number } => {
    const skin = flank(turned);
    let best = { t: 0, fall: 0 };
    for (const p of skin)
      for (const q of skin) {
        if (q.t <= p.t || (q.t - p.t) * 2 > 0.016) continue;
        if (p.out - q.out > best.fall) best = { t: p.t, fall: p.out - q.out };
      }
    return best;
  };

  it('is a plate that stands over the body behind it, and stays up from its edge forward', () => {
    for (const a of [1.2, 1.55, 1.9]) {
      const { t, fall } = edge(a);
      expect(fall).toBeGreaterThan(0.01);
      const skin = flank(a);
      const mean = (lo: number, hi: number): number => {
        const part = skin.filter((p) => p.t > lo && p.t < hi);
        return part.reduce((s, p) => s + p.out, 0) / part.length;
      };
      expect(mean(t - 0.012, t) - mean(t + 0.012, t + 0.03)).toBeGreaterThan(0.004);
    }
  });

  it('ends in a round edge, farthest back at the middle of the flank', () => {
    const middle = edge(1.55).t;
    for (const a of [0.95, 2.15]) expect(middle - edge(a).t).toBeGreaterThan(0.012);
  });
});

describe('the ends of the gill plates', () => {
  it('have run out before the nape and the throat (puckers above, notches in the line of the throat)', () => {
    for (const a of [0.45, 0.58, 2.52, 2.7])
      for (let t = 0.13; t < 0.3; t += 0.001) {
        const m = marks(t, a, 0);
        expect(Math.max(m.plate, m.cover)).toBeLessThan(0.02);
      }
  });
});

describe('columnAt', () => {
  it('keeps the columns in order, both sides alike, and leaves the trunk alone', () => {
    for (const t of [0.004, 0.03, 0.08, 0.12, 0.17]) {
      let last = -1;
      for (let k = 0; k <= 72; k++) {
        const a = columnAt(t, (k / 72) * 2 * Math.PI);
        expect(a).toBeGreaterThan(last);
        expect(a + columnAt(t, ((72 - k) / 72) * 2 * Math.PI)).toBeCloseTo(2 * Math.PI, 9);
        last = a;
      }
    }
    expect(columnAt(0.3, 1.9)).toBe(1.9);
  });
});

describe('the eye', () => {
  it('shows a pupil in a lighter iris', () => {
    const c = eyeCentre(1);
    const seen: number[] = [];
    for (let v = 0; v < count; v++) {
      const p = at(body.positions, v);
      const far = dmath.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]);
      // What of the ball stands out of its socket: beyond the skin's own point there.
      if (far < 0.02 && dmath.hypot(p[1], p[2] - Z0) > dmath.hypot(c[1], c[2] - Z0) - 0.007)
        seen.push(light(v));
    }
    expect(Math.min(...seen)).toBeLessThan(0.01);
    expect(seen.filter((l) => l > 0.2 && l < 0.45).length).toBeGreaterThan(20);
  });
});
