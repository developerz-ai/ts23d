// The wall is a catalogue: a strip missing from it, or an id nobody can read, is a material nobody
// picks. Failure first: the old rows hid panels behind one another and shrank labels with the panel.
import { describe, expect, it } from 'bun:test';
import {
  boundsOf,
  CELLS,
  DEFAULT_SHEET,
  type Lod,
  type Mesh,
  STRIPS,
  stripRect,
  type Vec3,
} from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { drawnOut } from '../_lib/surface/drawn.ts';
import {
  CAP,
  FAMILIES,
  material_swatches,
  PLATE,
  PLATE_H,
  TILE,
  tileAt,
} from './material_swatches.ts';

const partsAt = (lod: Lod) =>
  new Map(compiled(material_swatches, lod).parts.map((p) => [p.name, p.mesh]));
const parts = partsAt(0);
const mesh = (name: string, from = parts): Mesh => {
  const m = from.get(name);
  if (!m) throw new Error(`no part '${name}'`);
  return m;
};

describe('the sample wall', () => {
  it('shows every strip and every cell of the sheet, each with its label', () => {
    for (const id of STRIPS) {
      expect(parts.has(`strip_${id}`)).toBe(true);
      expect(parts.has(`label_${id}`)).toBe(true);
    }
    for (const id of CELLS) {
      expect(parts.has(`cell_${id}`)).toBe(true);
      expect(parts.has(`label_${id}`)).toBe(true);
    }
  });

  it('keeps each sample and its label inside its own tile, so none hides another', () => {
    STRIPS.forEach((id, i) => {
      const s = boundsOf(mesh(`strip_${id}`));
      const l = boundsOf(mesh(`label_${id}`));
      // Sheet order is the wall's order: any other tile belongs to another strip.
      const [y, z] = tileAt(i);
      expect(s.min[1]).toBeGreaterThanOrEqual(y);
      expect(s.max[1]).toBeLessThanOrEqual(y + TILE.w);
      expect(s.min[2]).toBeGreaterThanOrEqual(z);
      expect(s.max[2]).toBeLessThanOrEqual(z + TILE.h);
      expect(l.min[1]).toBeGreaterThanOrEqual(y);
      expect(l.max[1]).toBeLessThanOrEqual(y + TILE.w);
      expect(l.min[2]).toBeGreaterThanOrEqual(z - 1e-6);
      expect(l.max[2]).toBeLessThanOrEqual(s.min[2]);
    });
  });

  it('sets the longest id at no less than four fifths of the label height', () => {
    const letters = (id: string): number => {
      const m = mesh(`label_${id}`);
      let [lo, hi] = [Infinity, -Infinity];
      // The letters stand 2 mm proud of the plate; 'l' and 'd' reach the cap height.
      for (let v = 0; v < m.positions.length; v += 3)
        if (Math.abs((m.positions[v] ?? 0) - 0.022) < 5e-4) {
          lo = Math.min(lo, m.positions[v + 2] ?? 0);
          hi = Math.max(hi, m.positions[v + 2] ?? 0);
        }
      return hi - lo;
    };
    expect(letters('steel_galvanised')).toBeGreaterThan(0.8 * CAP);
    expect(letters('wood_weathered')).toBeGreaterThan(0.8 * CAP);
  });

  it('shows a flat metre of strip at true scale', () => {
    for (const id of STRIPS) {
      const m = mesh(`strip_${id}`);
      const r = stripRect(id);
      // The flat's first two corners: 1 m apart along the strip.
      const along = Math.abs((m.uvs[2] ?? 0) - (m.uvs[0] ?? 0)) / (r.u1 - r.u0);
      expect(along * r.metres).toBeCloseTo(1, 2);
      // Up the flat, band by band: each quad shows the share of the strip its height is of a band.
      const band = DEFAULT_SHEET.strips[id]?.scaleMetres ?? 1;
      let up = 0;
      for (let q = 0; up < 1 - 1e-4; q++) {
        const [low, high] = [q * 4, q * 4 + 2];
        const tall = (m.positions[high * 3 + 2] ?? 0) - (m.positions[low * 3 + 2] ?? 0);
        const share = Math.abs((m.uvs[high * 2 + 1] ?? 0) - (m.uvs[low * 2 + 1] ?? 0));
        expect(tall).toBeGreaterThan(0);
        // A strip is read half a texel inside its edges: up to 1/64 less than the whole band.
        expect(((share / (r.v1 - r.v0)) * band) / tall).toBeWithin(0.98, 1.001);
        up += tall;
      }
      expect(up).toBeCloseTo(1, 3);
    }
  });

  it('stands the bars that replace the letters clear of what they lie on', () => {
    // In one plane with it, depth testing hatches every bar.
    const far = partsAt(1);
    const wall = boundsOf(mesh('wall', far));
    const bar = (name: string): number => mesh(name, far).positions.at(-3) ?? 0;
    // The plate is merged first, so vertex 0 lies on its face.
    const plate = (name: string): number => mesh(name, far).positions[0] ?? 1;
    for (const id of STRIPS)
      expect(bar(`label_${id}`) - plate(`label_${id}`)).toBeGreaterThan(0.002);
    for (const i of [0, 1, 2]) expect(bar(`legend_${i}`)).toBeGreaterThan(0.002);
    for (const id of CELLS) expect(bar(`label_${id}`)).toBeLessThan(-0.302);
    expect(wall.max[2]).toBeGreaterThan(8);
  });

  it("puts the family's tab on every plate at every LOD, in front of it and in its colour", () => {
    /** Area of `m` in `color` that faces the room, and how far out it stands. */
    const facing = (m: Mesh, color: Vec3): { readonly area: number; readonly x: number } => {
      const at = (v: number, k: number): number => m.positions[v * 3 + k] ?? 0;
      let [area, x] = [0, -1];
      for (let t = 0; t < m.indices.length; t += 3) {
        const [a = 0, b = 0, c = 0] = m.indices.subarray(t, t + 3);
        if ((m.normals[a * 3] ?? 0) < 0.9) continue;
        if (color.some((v, k) => Math.abs((m.colors[a * 3 + k] ?? 0) - v) > 1e-6)) continue;
        const [by, bz] = [at(b, 1) - at(a, 1), at(b, 2) - at(a, 2)];
        const [cy, cz] = [at(c, 1) - at(a, 1), at(c, 2) - at(a, 2)];
        area += (by * cz - cy * bz) / 2;
        x = at(a, 0);
      }
      return { area, x };
    };
    for (const lod of [0, 1, 2] as const) {
      const wall = partsAt(lod);
      for (const { ids, tab } of FAMILIES)
        for (const id of ids) {
          const label = mesh(`label_${id}`, wall);
          const seen = facing(label, tab);
          // 9 cm of the plate's width, all its height.
          expect(seen.area, `${id} at LOD${lod}`).toBeCloseTo(0.09 * PLATE_H, 5);
          expect(seen.x - facing(label, PLATE).x, `${id} at LOD${lod}`).toBeGreaterThan(0.003);
        }
    }
  });

  it('keeps every plate at every LOD: a wall must not lose its white lines', () => {
    for (const lod of [1, 2] as const) {
      const far = partsAt(lod);
      for (const id of STRIPS) {
        const [near, now] = [boundsOf(mesh(`label_${id}`)), boundsOf(mesh(`label_${id}`, far))];
        for (const k of [1, 2] as const) {
          // To a centimetre: near, the tallest letters stand 4 mm over the plate.
          expect(Math.abs(now.min[k] - near.min[k])).toBeLessThan(0.01);
          expect(Math.abs(now.max[k] - near.max[k])).toBeLessThan(0.01);
        }
      }
    }
  });
});

// Far, one band of a strip lay over a sample's whole height: gravel turned into blades of grass.
describe('the samples from afar', () => {
  const far = partsAt(2);
  // The caps, a tenth of a sample at most, run together to a point.
  const CAPS = 0.12;
  it('no strip is drawn out up its sample', () => {
    const shares = STRIPS.map(
      (id) => [id, drawnOut(mesh(`strip_${id}`, far), [id]).share] as const,
    );
    expect(shares.filter(([, share]) => !(share < CAPS))).toEqual([]);
  });
});
