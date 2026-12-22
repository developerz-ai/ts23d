// The wall is a catalogue: a strip missing from it, or an id nobody can read, is a material nobody
// picks. Failure first: the old rows hid panels behind one another and shrank labels with the panel.
import { describe, expect, it } from 'bun:test';
import { boundsOf, CELLS, compile, type Mesh, STRIPS, stripRect } from '@developerz.ai/ts23d';
import { CAP, material_swatches, TILE, tileAt } from './material_swatches.ts';

const parts = new Map(compile(material_swatches, { lod: 0 }).parts.map((p) => [p.name, p.mesh]));
const mesh = (name: string): Mesh => {
  const m = parts.get(name);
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
    STRIPS.forEach((id) => {
      const s = boundsOf(mesh(`strip_${id}`));
      const l = boundsOf(mesh(`label_${id}`));
      const i = [...Array(STRIPS.length).keys()].find((k) => {
        const [y, z] = tileAt(k);
        return s.min[1] >= y && s.max[1] <= y + TILE.w && s.min[2] >= z && s.max[2] <= z + TILE.h;
      });
      expect(i).toBeDefined();
      const [y, z] = tileAt(i ?? 0);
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
    }
  });
});
