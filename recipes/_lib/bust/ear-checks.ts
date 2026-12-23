// A pointed ear is what names an elf or a goblin from across a room: at LOD2 it keeps the outline
// it has close up, seen from the front and from the side (not exported). bust.test.ts (goblin) and
// bust-elf.test.ts read it on the LOD2 head they build anyway.

import { expect } from 'bun:test';
import { type Mesh, sdf, type Vec3 } from '@developerz.ai/ts23d';
import type { BustRecipe } from './bust.ts';
import { type EarGraft, type EarPoints, graftFrame } from './ear-graft.ts';
import { skinOf } from './face-bands.ts';
import { add, dot, mul, sub } from './kit.ts';

const GRID = 0.001;
/** The cell LOD0 meshes an ear at (bust.ts `earBoxes`: half the head's 6 mm). */
const NEAR_CELL = 0.003;

/** The left ear of `b`'s LOD0 skin: only the box `shows` looks in is meshed, with 2 cm to spare. A
 *  whole LOD0 head is a minute of sculpting for the same ear. */
function nearEar(b: BustRecipe, k: EarPoints, g: EarGraft): Mesh {
  const { f, length } = graftFrame(k, g);
  const corners = [0, 1.2].flatMap((u) =>
    [-g.width, g.width].map((v) => add(f.o, add(mul(f.u, u * length), mul(f.v, v)))),
  );
  const reach = (pick: (...n: number[]) => number, by: number): Vec3 => [
    pick(...corners.map((p) => p[0])) + by,
    pick(...corners.map((p) => p[1])) + by,
    pick(...corners.map((p) => p[2])) + by,
  ];
  return sdf({
    field: skinOf(b),
    bounds: [reach(Math.min, -0.02), reach(Math.max, 0.02)],
    resolution: NEAR_CELL,
    color: [1, 1, 1],
  });
}

/** How much of the ear `m` shows across `axis` (0: from the front, 1: from the side), m²: what lies
 *  on the ear's own leaf (within a centimetre of its plane, past its root), so neither the head
 *  behind it nor the hair over it counts. */
function shows(m: Mesh, axis: 0 | 1, k: EarPoints, g: EarGraft): number {
  const { f, length } = graftFrame(k, g);
  const onEar = (p: Vec3): boolean => {
    const d = sub(p, f.o);
    const u = dot(d, f.u) / length;
    return u > 0.25 && u < 1.2 && Math.abs(dot(d, f.w)) < 0.01 && Math.abs(dot(d, f.v)) < g.width;
  };
  const seen = new Set<number>();
  const at = (i: number): Vec3 => [
    m.positions[i * 3] ?? 0,
    m.positions[i * 3 + 1] ?? 0,
    m.positions[i * 3 + 2] ?? 0,
  ];
  const h = 1 - axis;
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [at(m.indices[t] ?? 0), at(m.indices[t + 1] ?? 0), at(m.indices[t + 2] ?? 0)];
    const across = (p: Vec3): number => p[h] ?? 0;
    const d = (across(b) - across(a)) * (c[2] - a[2]) - (across(c) - across(a)) * (b[2] - a[2]);
    if (Math.abs(d) < 1e-12) continue;
    const cells = (x: number, y: number, z: number): [number, number] => [
      Math.ceil(Math.min(x, y, z) / GRID),
      Math.floor(Math.max(x, y, z) / GRID),
    ];
    const [i0, i1] = cells(across(a), across(b), across(c));
    const [j0, j1] = cells(a[2], b[2], c[2]);
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const [x, y] = [i * GRID - across(a), j * GRID - a[2]];
        const s = (x * (c[2] - a[2]) - (across(c) - across(a)) * y) / d;
        const r = ((across(b) - across(a)) * y - x * (b[2] - a[2])) / d;
        if (s < 0 || r < 0 || s + r > 1) continue;
        const p = [0, 1, 2].map(
          (e) => (a[e] ?? 0) + ((b[e] ?? 0) - (a[e] ?? 0)) * s + ((c[e] ?? 0) - (a[e] ?? 0)) * r,
        );
        if (onEar([p[0] ?? 0, p[1] ?? 0, p[2] ?? 0])) seen.add(i * 4096 + j);
      }
  }
  return seen.size * GRID * GRID;
}

/** `far`, a head's LOD2 `head` part, keeps the outline of `b`'s ear in area, from both sides. */
export function expectEarOutline(far: Mesh, b: BustRecipe, k: EarPoints, g: EarGraft): void {
  const near = nearEar(b, k, g);
  for (const axis of [0, 1] as const) {
    const close = shows(near, axis, k, g);
    // (There is an ear to compare with.)
    expect(close).toBeGreaterThan(3e-4);
    expect(shows(far, axis, k, g) / close).toBeGreaterThan(0.8);
    expect(shows(far, axis, k, g) / close).toBeLessThan(1.25);
  }
}
