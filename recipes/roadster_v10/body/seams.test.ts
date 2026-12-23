// The far car's shut lines are lines. Failure first: the panels on either side of one split it at
// stations of their own, so one's chords cut the other's corners and black wedges up to 35 mm wide
// stood open at the bonnet, the wings, the doors and the tail.
import { describe, expect, test } from 'bun:test';
import { cross, dmath, length, type Mesh, sub, type Vec3 } from '@developerz.ai/ts23d';
import { X_DOOR_FRONT, X_DOOR_REAR } from '../dims.ts';
import { doorJambs } from './details.ts';
import { bodyPanels, quality } from './panels.ts';
import { bodySurface } from './shape.ts';
import { beside, onEdge, openEdges } from './stitch.ts';

const gap = (p: Vec3, q: Vec3): number =>
  dmath.hypot(p[0] - q[0], dmath.hypot(p[1] - q[1], p[2] - q[2]));

/** Widest opening between two sheets along the station `x`, metres. */
function wedge(a: Mesh, b: Mesh, near: (p: Vec3) => boolean): number {
  const other = openEdges(b);
  let worst = 0;
  let n = 0;
  for (const [p, q] of openEdges(a))
    for (let k = 0; k <= 8; k++) {
      const s = [0, 1, 2].map((c) => (p[c] ?? 0) + ((q[c] ?? 0) - (p[c] ?? 0)) * (k / 8));
      const v: Vec3 = [s[0] ?? 0, s[1] ?? 0, s[2] ?? 0];
      if (!near(p) || !near(q)) continue;
      n++;
      worst = Math.max(worst, Math.min(...other.map((e) => gap(v, onEdge(v, e)))));
    }
  expect(n).toBeGreaterThan(8);
  return worst;
}

/** The sheets a mesh was merged from, front to back or back to front as they were merged. */
function piecesOf(m: Mesh): Mesh[] {
  const root = Array.from({ length: m.positions.length / 3 }, (_, v) => v);
  const find = (v: number): number => {
    let r = v;
    while ((root[r] ?? r) !== r) r = root[r] ?? r;
    return r;
  };
  for (let t = 0; t < m.indices.length; t += 3)
    for (const k of [1, 2]) root[find(m.indices[t + k] ?? 0)] = find(m.indices[t] ?? 0);
  const sheets = new Map<number, number[]>();
  for (let t = 0; t < m.indices.length; t += 3) {
    const r = find(m.indices[t] ?? 0);
    const own = sheets.get(r) ?? [];
    own.push(m.indices[t] ?? 0, m.indices[t + 1] ?? 0, m.indices[t + 2] ?? 0);
    sheets.set(r, own);
  }
  return [...sheets.values()].map((indices) => ({ ...m, indices: new Uint32Array(indices) }));
}

describe('roadster_v10 far shut lines', () => {
  const p = bodyPanels(
    bodySurface(),
    quality(2, () => [1, 1, 1]),
  );
  const on = (x: number) => (q: Vec3) => Math.abs(q[0] - x) < 0.02;
  test.each([
    ['hood', 'noseFascia', (q: Vec3) => q[0] > 1.55],
    ['fender', 'noseFascia', (q: Vec3) => q[0] > 1.7 && q[2] > 0.3],
    ['fender', 'door', on(X_DOOR_FRONT)],
    ['quarter', 'door', on(X_DOOR_REAR)],
    ['quarter', 'tailFascia', (q: Vec3) => q[0] < -1.9 && q[2] > 0.35],
    ['trunk', 'tailFascia', (q: Vec3) => q[0] < -1.9],
  ] as const)('%s and %s meet along one line', (a, b, near) => {
    const w = wedge(p[a], p[b], near);
    expect(w).toBeLessThan(0.015);
  });

  test.each(['fender', 'quarter'] as const)('the pieces of the %s meet too', (name) => {
    // Failure first: a black blade up to 3 cm wide stood open before and behind each wheel arch.
    const cut = piecesOf(p[name]);
    expect(cut.length).toBe(3);
    for (let i = 1; i < cut.length; i++) {
      const [a, b] = [cut[i - 1], cut[i]];
      if (!a || !b) continue;
      const [nearA, nearB] = [beside(a), beside(b)];
      expect(wedge(a, b, (q) => nearA(q) && nearB(q))).toBeLessThan(0.01);
    }
  });

  test('the jambs stay behind the far skin', () => {
    // Failure first: they followed the smooth side's bulge, which the far door cuts off by 4 cm.
    const m = doorJambs(bodySurface(), 2);
    const widest = (q: Mesh, x: number): number => {
      let y = 0;
      for (let v = 0; v < q.positions.length; v += 3)
        if (Math.abs((q.positions[v] ?? 0) - x) < 0.03) y = Math.max(y, q.positions[v + 1] ?? 0);
      return y;
    };
    for (const x of [X_DOOR_FRONT, X_DOOR_REAR]) {
      expect(widest(m, x)).toBeGreaterThan(0.8);
      expect(widest(m, x)).toBeLessThan(widest(p.door, x));
    }
  });

  test('and no corner falls on another: every face keeps an area', () => {
    for (const m of Object.values(p))
      for (let t = 0; t < m.indices.length; t += 3) {
        const [a, b, c] = [0, 1, 2].map((k): Vec3 => {
          const v = (m.indices[t + k] ?? 0) * 3;
          return [m.positions[v] ?? 0, m.positions[v + 1] ?? 0, m.positions[v + 2] ?? 0];
        });
        if (a && b && c) expect(length(cross(sub(b, a), sub(c, a)))).toBeGreaterThan(1e-7);
      }
  });
});
