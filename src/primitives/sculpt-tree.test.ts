import { describe, expect, it } from 'bun:test';
import { boundsOf, dmath, type Mesh, Ts23dError } from '../core/index.ts';
import { openEdges } from './closed.ts';
import { type SculptEdit, sculpt, sculptField } from './sculpt.ts';
import { BUSY, SKIN } from './sculpt-fixtures.ts';

const fails = (f: () => unknown): Ts23dError => {
  try {
    f();
  } catch (e) {
    if (e instanceof Ts23dError) return e;
    throw e;
  }
  throw new Error('expected a Ts23dError');
};

describe('sculpt tree', () => {
  it('throws T3D_RECIPE_INVALID with a fix for a group with nothing to carve from', () => {
    const e = fails(() =>
      sculpt({
        edits: [
          { shape: 'sphere', at: [0, 0, 0], size: 0.1 },
          { group: [{ shape: 'sphere', at: [0, 0, 0], size: 0.05, op: 'subtract' }] },
        ],
        resolution: 0.02,
        color: SKIN,
      }),
    );
    expect(e.code).toBe('T3D_RECIPE_INVALID');
    expect(e.message).toContain('group 1');
    expect(e.fix).toContain("op: 'add'");
  });

  it('a field declared steep is meshed as steep: its surface is not skipped', () => {
    const steep: SculptEdit = {
      field: (p) => 100 * (dmath.hypot(p[0] - 1, p[1] - 1, p[2] - 1) - 0.2),
      bounds: [
        [0, 0, 0],
        [4, 4, 4],
      ],
      lipschitz: 100,
    };
    expect(sculptField([steep], { color: SKIN }).lipschitz).toBe(100);
    expect(sculptField([{ group: [steep] }], { color: SKIN }).lipschitz).toBe(100);
    const m = sculpt({ edits: [steep], resolution: 0.05, color: SKIN });
    // The whole ball, not a piece of it: closed, and out to its radius on every side.
    expect(openEdges(m)).toBe(0);
    for (const k of [0, 1, 2] as const) {
      expect(boundsOf(m).max[k]).toBeGreaterThan(1.1);
      expect(boundsOf(m).max[k]).toBeLessThan(1.3);
      expect(boundsOf(m).min[k]).toBeLessThan(0.9);
    }
    // Paint moves no surface: however steep, it costs the mesher nothing.
    const ball: SculptEdit = { shape: 'sphere', at: [1, 1, 1], size: 0.2 };
    const paint: SculptEdit = { ...steep, op: 'paint', color: [1, 0, 0] };
    expect(sculptField([ball, paint], { color: SKIN }).lipschitz).toBe(1.25);
    // Shapes and fields that declare less keep the bound the grid always had.
    const { lipschitz: _, ...plain } = steep;
    expect(sculptField([plain], { color: SKIN }).lipschitz).toBe(1.25);
    expect(sculptField([{ ...plain, lipschitz: 1 }], { color: SKIN }).lipschitz).toBe(1.25);
  });

  it('a group trims only its own shapes', () => {
    const body: SculptEdit = { shape: 'sphere', at: [0, 0, 0.1], size: 0.1 };
    const lid: SculptEdit = { shape: 'sphere', at: [0.1, 0, 0.1], size: 0.05 };
    const cut: SculptEdit = {
      shape: 'roundBox',
      at: [0.1, 0, 0.2],
      size: [0.4, 0.4, 0.2],
      op: 'subtract',
    };
    const grouped = sculpt({ edits: [body, { group: [lid, cut] }], resolution: 0.01, color: SKIN });
    const flat = sculpt({ edits: [body, lid, cut], resolution: 0.01, color: SKIN });
    // Grouped: the body keeps its top (z 0.2); only the lid lost its upper half.
    expect(boundsOf(grouped).max[2]).toBeGreaterThan(0.19);
    expect(boundsOf(grouped).max[0]).toBeGreaterThan(0.14);
    const lidTop = (m: Mesh): number => {
      let top = 0;
      for (let i = 0; i < m.positions.length; i += 3)
        if ((m.positions[i] ?? 0) > 0.12) top = Math.max(top, m.positions[i + 2] ?? 0);
      return top;
    };
    expect(lidTop(grouped)).toBeLessThan(0.115);
    // Flat list: the same subtract also slices the body's top off.
    expect(boundsOf(flat).max[2]).toBeLessThan(0.11);
    expect(openEdges(grouped)).toBe(0);
  });

  it("mirror 'y' snaps the grid: the mesh is its own mirror image", () => {
    const m = sculpt({ edits: BUSY, resolution: 0.006, color: SKIN, mirror: 'y' });
    const key = (x: number, y: number, z: number): string =>
      `${Math.round(x * 1e5)},${Math.round(y * 1e5)},${Math.round(z * 1e5)}`;
    const set = new Set<string>();
    for (let i = 0; i < m.positions.length; i += 3)
      set.add(key(m.positions[i] ?? 0, m.positions[i + 1] ?? 0, m.positions[i + 2] ?? 0));
    let missing = 0;
    for (let i = 0; i < m.positions.length; i += 3)
      if (!set.has(key(m.positions[i] ?? 0, -(m.positions[i + 1] ?? 0), m.positions[i + 2] ?? 0)))
        missing++;
    // The torus opts out of the mirror but sits on y = 0, so the whole sculpt is symmetric.
    expect(missing).toBe(0);
  });
});
