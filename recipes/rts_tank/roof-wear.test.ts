// The turret roof seen from the strategy camera. Failure first: a tenth of it was dust in flat patches with
// cut edges, in the middle where nobody treads, as large as the hatch.
import { describe, expect, it } from 'bun:test';
import { dmath } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { rts_tank } from './rts_tank.ts';

/** Area of the roof's top, m²: worn or whole, near its edge or in the middle. */
function roof(): { rim: number; middle: number; whole: number } {
  const m = compiled(rts_tank, 0).parts.find((p) => p.name === 'turret_roof')?.mesh;
  if (!m) throw new Error('turret_roof');
  const at = (v: number): readonly [number, number, number] => [
    m.positions[v * 3] ?? 0,
    m.positions[v * 3 + 1] ?? 0,
    m.positions[v * 3 + 2] ?? 0,
  ];
  const tris = Array.from({ length: m.indices.length / 3 }, (_, t) =>
    [0, 1, 2].map((k) => m.indices[t * 3 + k] ?? 0),
  );
  const top = Math.max(...tris.flat().map((v) => at(v)[2]));
  const flat = tris.filter((t) => t.every((v) => top - at(v)[2] < 0.002));
  const mean = (t: readonly number[], c: 0 | 1): number => t.reduce((s, v) => s + at(v)[c], 0) / 3;
  const [xs, ys] = [flat.flat().map((v) => at(v)[0]), flat.flat().map((v) => at(v)[1])];
  const [cx, hx] = [
    (Math.max(...xs) + Math.min(...xs)) / 2,
    (Math.max(...xs) - Math.min(...xs)) / 2,
  ];
  const hy = Math.max(...ys);
  const out = { rim: 0, middle: 0, whole: 0 };
  for (const t of flat) {
    const [a, b, c] = [at(t[0] ?? 0), at(t[1] ?? 0), at(t[2] ?? 0)];
    const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
    // Paint is pure red; steel and dust are grey.
    const tone =
      t.reduce((s, v) => s + (m.colors[v * 3 + 1] ?? 0) + (m.colors[v * 3 + 2] ?? 0), 0) / 3;
    const red = t.reduce((s, v) => s + (m.colors[v * 3] ?? 0), 0) / 3;
    const middle = dmath.hypot((mean(t, 0) - cx) / hx, mean(t, 1) / hy) < 0.6;
    if (tone > 0.8 * red) out[middle ? 'middle' : 'rim'] += area;
    else out.whole += area;
  }
  return out;
}

describe('the turret roof', () => {
  it('is chipped at its edge and whole in the middle', () => {
    const { rim, middle, whole } = roof();
    expect(whole).toBeGreaterThan(1);
    expect(rim).toBeGreaterThan(0.02);
    expect(middle).toBeLessThan(0.02);
  });
});
