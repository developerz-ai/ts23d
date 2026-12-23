// The soot blankets fade out into the paint: their edge carries the paint's own tone, so the ragged
// boundary is a fade, not a drawn dark contour.
import { describe, expect, test } from 'bun:test';
import { compiled } from '@developerz.ai/ts23d/testing';
import { loco_440 } from './loco_440.ts';
import { sootTone } from './soot.ts';

const paint: [number, number, number] = [0.42, 0.08, 0.06];

describe('loco_440 soot blanket tone', () => {
  test('the edge is the paint', () => {
    const c = sootTone(paint, 0);
    for (let k = 0; k < 3; k++) expect(c[k]).toBeCloseTo(paint[k] ?? 0, 9);
  });

  test('darkens monotonically to full soot in the middle', () => {
    let last = Number.POSITIVE_INFINITY;
    for (let d = 0; d <= 1.0001; d += 0.05) {
      const v = sootTone(paint, d)[0];
      expect(v).toBeLessThanOrEqual(last);
      last = v;
    }
    expect(sootTone(paint, 1)[0]).toBeLessThan(0.03);
  });
});

test('the trail on the cab roof thins out behind the stack, and never hides the red', () => {
  const soot = compiled(loco_440, 0).parts.find((p) => p.name === 'cab_soot')?.mesh;
  if (!soot) throw new Error('no cab_soot');
  const xs = Array.from(
    { length: soot.positions.length / 3 },
    (_, i) => soot.positions[i * 3] ?? 0,
  );
  const [rear, front] = [Math.min(...xs), Math.max(...xs)];
  const third = (from: number): number => {
    const red = xs.flatMap((x, i) => {
      const at = (x - rear) / (front - rear);
      return at >= from && at <= from + 1 / 3 ? [soot.colors[i * 3] ?? 0] : [];
    });
    return red.reduce((a, b) => a + b, 0) / red.length;
  };
  expect(third(0)).toBeGreaterThan(third(0.6) * 1.1);
  for (let i = 0; i < soot.colors.length; i += 3)
    expect(soot.colors[i] ?? 0).toBeGreaterThan(2 * (soot.colors[i + 2] ?? 1));
});
