// Paint on a big plate stays at true scale. Failure first: `reproject` squeezes one 0.5 m band
// over a plate 2.4 m tall, which stretches every chip five times into a dash.
import { describe, expect, it } from 'bun:test';
import { boundsOf, box, compile, defineAsset, type Mesh, type Vec3 } from '@developerz.ai/ts23d';
import { reproject, restrip, tessellate } from '../finish/finish.ts';
import { bandCut, cornersOf, cross } from './bands.ts';
import { enamelOn, HULL_ENAMEL, HULL_ENAMEL_FAR, hullEnamel } from './enamel.ts';
import { stretchedShare } from './stretch.ts';

const PAINT: Vec3 = [0.2, 0.3, 0.4];
const OTHER: Vec3 = [0.8, 0.1, 0.1];
/** A plate bigger than a band every way, standing off the band planes. */
const hull = (color = PAINT): Mesh => box({ size: [6, 1.7, 2.4], at: [0, 0.13, 0.2], color });

/** The mesh a recipe would emit: custom strips resolve inside a compile. */
function built(make: () => Mesh): Mesh {
  const asset = defineAsset({
    name: 'plate',
    kind: 'prop',
    description: 'one painted box',
    license: 'CC0-1.0',
    sources: ['https://example.com'],
    real: { length: 6, width: 1.7, height: 2.6 },
    budget: { triangles: [4000, 4000, 4000] },
    build: (ctx) => ctx.part('plate', make()),
  });
  const m = compile(asset, { lod: 0 }).parts[0]?.mesh;
  if (!m) throw new Error('the plate did not build');
  return m;
}

const area = (m: Mesh): number => {
  let sum = 0;
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = cornersOf(m, t);
    const n = cross(a.p, b.p, c.p);
    sum += Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) / 2;
  }
  return sum;
};

/** Sides that do not have exactly one triangle on each side of them. */
function openSides(m: Mesh): number {
  const seen = new Map<string, number>();
  for (let t = 0; t < m.indices.length; t += 3) {
    const keys = cornersOf(m, t).map((q) => q.p.map((x) => x.toFixed(5)).join(','));
    for (let i = 0; i < 3; i++) {
      const [a = '', b = ''] = [keys[i], keys[(i + 1) % 3]];
      const [key, way] = a < b ? [`${a}|${b}`, 1] : [`${b}|${a}`, -1];
      seen.set(key, (seen.get(key) ?? 0) + way);
    }
  }
  return [...seen.values()].filter((n) => n !== 0).length;
}

describe('enamelOn', () => {
  it('keeps a tall plate at true scale where one squeezed band stretches it', () => {
    const squeezed = built(() =>
      reproject(restrip(tessellate(hull(), 100), [{ from: PAINT, strip: HULL_ENAMEL }])),
    );
    expect(stretchedShare(squeezed, [HULL_ENAMEL])).toBeGreaterThan(0.9);
    const cut = built(() => enamelOn(hull(), HULL_ENAMEL, [PAINT]));
    expect(stretchedShare(cut, [HULL_ENAMEL])).toBe(0);
  });

  it('gives no share for a plate the paint never reached, so that no limit holds', () => {
    const bare = built(() => enamelOn(hull(OTHER), HULL_ENAMEL, [PAINT]));
    expect(stretchedShare(bare, [HULL_ENAMEL])).toBeNaN();
  });

  it('needs no cuts for the far film', () => {
    const far = built(() => enamelOn(hull(), HULL_ENAMEL_FAR, [PAINT]));
    expect(far.indices.length).toBe(hull().indices.length);
    expect(stretchedShare(far, [HULL_ENAMEL_FAR])).toBe(0);
  });

  it('leaves a closed body closed, with its area and bounds', () => {
    const cut = built(() => enamelOn(hull(), HULL_ENAMEL, [PAINT]));
    expect(openSides(cut)).toBe(0);
    expect(area(cut)).toBeCloseTo(area(hull()), 3);
    expect(boundsOf(cut).max[2]).toBeCloseTo(boundsOf(hull()).max[2], 6);
  });

  it('gives an unpainted neighbour the cut vertices, or the seam between them opens', () => {
    // One side of the box in another paint: its edges are cut by the faces beside it.
    const m = hull();
    const colors = new Float32Array(m.colors);
    for (let i = 0; i < m.positions.length / 3; i++)
      if ((m.normals[i * 3] ?? 0) > 0.9) colors.set(OTHER, i * 3);
    const cut = built(() => enamelOn({ ...m, colors }, HULL_ENAMEL, [PAINT]));
    expect(openSides(cut)).toBe(0);
  });

  it('does not touch a mesh with none of the paints', () => {
    const m = tessellate(hull(OTHER), 100);
    const out = built(() => enamelOn(m, HULL_ENAMEL, [PAINT]));
    expect([...out.uvs]).toEqual([...m.uvs]);
    expect(out.indices.length).toBe(m.indices.length);
  });

  it('finds plates built on the strip by their row, whatever a wash did to their colour', () => {
    const worn = built(() => {
      const m = box({ size: [6, 1.7, 2.4], color: PAINT, strip: HULL_ENAMEL });
      return enamelOn({ ...m, colors: m.colors.map((c) => c * 0.7) }, HULL_ENAMEL_FAR);
    });
    expect(stretchedShare(worn, [HULL_ENAMEL_FAR])).toBe(0);
    // Nothing is left on the row it was built on.
    expect(stretchedShare(worn, [HULL_ENAMEL])).toBeNaN();
  });

  it('takes the flaked film near and the plain one far', () => {
    expect([0, 1, 2].map((l) => hullEnamel(l as 0 | 1 | 2))).toEqual([
      HULL_ENAMEL,
      HULL_ENAMEL_FAR,
      HULL_ENAMEL_FAR,
    ]);
  });
});

describe('bandCut', () => {
  it('returns one piece per band, lowest first', () => {
    const plate = hull();
    const cut = bandCut(plate, () => ({ axis: 2, planes: [1, 2] }));
    // The box's top (z 2.6) lies in the last band only.
    for (const [t, pieces] of cut.entries()) {
      expect(pieces.length).toBe(3);
      const low = Math.min(...cornersOf(plate, t * 3).map((q) => q.p[2]));
      expect((pieces[0]?.length ?? 0) > 0).toBe(low < 1);
    }
  });
});
