import { expect, test } from 'bun:test';
import { dmath } from '@developerz.ai/ts23d';
import { add, mul, type V } from '../kit.ts';
import { drapeForm, type FormSpec } from './form.ts';

/** A barrel of a chest that stands past the carver's cut at its middle and inside it lower down:
 *  the profile passes from one surface to the other across the breast. */
const spec: FormSpec = {
  body: (p) => dmath.hypot(p[0] / 0.1, p[1] / 0.17, (p[2] - 0.2) / 0.11) * 0.1 - 0.1,
  centre: [0, 0, 0.18],
  neck: (p) => p[2] - 0.29 + 0.05 * dmath.hypot(p[0], p[1]),
  halfWidth: 0.16,
  shoulderZ: 0.25,
  front: 0.098,
  back: 0.1,
  base: { z: 0.1, r: 0.07 },
};
const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

test('the form has no crease where the body passes the cut: cloth on it lies smooth', () => {
  const form = drapeForm(spec);
  let least = 1;
  for (let d = -180; d < 180; d += 5)
    for (let t = 0.1; t < 0.94; t += 0.0125) {
      const a = (d * Math.PI) / 180;
      least = Math.min(least, dot(form.normal(a, t), form.normal(a, t + 0.0125)));
    }
  // (17° in 3 mm: the step this guards against turned 90°.)
  expect(least).toBeGreaterThan(0.955);
});

test('a place on the form is found again from its point, and lies on its surface', () => {
  const form = drapeForm(spec);
  for (const [a, t] of [
    [0.3, 0.4],
    [-1.9, 0.7],
    [2.8, 0.15],
  ] as const) {
    const at = form.locate(form.at(a, t));
    expect(at.t).toBeCloseTo(t, 1);
    expect(Math.abs(form.field(form.at(a, t)))).toBeLessThan(0.002);
    expect(form.field(add(form.at(a, t), mul(form.normal(a, t), 0.01)))).toBeGreaterThan(0.005);
  }
});
