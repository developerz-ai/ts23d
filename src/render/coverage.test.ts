// `narrow` may only drop pixels no rasteriser would cover: checked against the full box.

import { expect, it } from 'bun:test';
import { createRng } from '../core/index.ts';
import { narrow, type Span } from './coverage.ts';

/** Centres of the rounded-out box the stepped edge functions of depth-map.ts accept. */
function covered(p: readonly number[]): [number, number][] {
  const [ax = 0, ay = 0, bx = 0, by = 0, cx = 0, cy = 0] = p;
  const inv = 1 / ((bx - ax) * (cy - ay) - (by - ay) * (cx - ax));
  const [A0, B0, A1, B1] = [(by - cy) * inv, (cx - bx) * inv, (cy - ay) * inv, (ax - cx) * inv];
  const [C0, C1] = [(bx * cy - by * cx) * inv, (cx * ay - cy * ax) * inv];
  const x0 = Math.floor(Math.min(ax, bx, cx));
  const out: [number, number][] = [];
  for (let y = Math.floor(Math.min(ay, by, cy)); y <= Math.ceil(Math.max(ay, by, cy)); y++) {
    let w0 = C0 + A0 * (x0 + 0.5) + B0 * (y + 0.5);
    let w1 = C1 + A1 * (x0 + 0.5) + B1 * (y + 0.5);
    for (let x = x0; x <= Math.ceil(Math.max(ax, bx, cx)); x++, w0 += A0, w1 += A1)
      if (w0 >= 0 && w1 >= 0 && w0 + w1 <= 1) out.push([x, y]);
  }
  return out;
}

it('keeps every covered centre, and skips most triangles smaller than a pixel', () => {
  const rng = createRng(7);
  let skipped = 0;
  let tiny = 0;
  for (let k = 0; k < 40000; k++) {
    const size = [0.02, 0.4, 3, 12][k % 4] ?? 1;
    const at = [rng.range(0, 1000), rng.range(0, 1000)];
    // Every fifth on the half-pixel grid, where a centre lies exactly on an edge or a corner.
    const p = Array.from({ length: 6 }, (_, i) => {
      const v = (at[i % 2] ?? 0) + rng.range(-size, size);
      return Math.fround(k % 5 === 0 ? Math.round(v * 2) / 2 : v);
    });
    const [ax = 0, ay = 0, bx = 0, by = 0, cx = 0, cy = 0] = p;
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-12) continue;
    const [lx, hx] = [Math.min(ax, bx, cx), Math.max(ax, bx, cx)];
    const [ly, hy] = [Math.min(ay, by, cy), Math.max(ay, by, cy)];
    const s: Span = { x1: Math.ceil(hx), y0: Math.floor(ly), y1: Math.ceil(hy) };
    const any = narrow(s, lx, hx, ly, hy, area);
    const want = covered(p);
    if (!any) expect(want).toEqual([]);
    for (const [x, y] of want) expect(x <= s.x1 && y >= s.y0 && y <= s.y1).toBe(true);
    if (k % 4 !== 0 || k % 5 === 0) continue;
    tiny++;
    if (!any) skipped++;
  }
  expect(skipped / tiny).toBeGreaterThan(0.5);
});
