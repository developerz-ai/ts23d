// The board exists to be compared by eye. Failure first: on the old flat board the front row stood
// in front of the back row and of its labels.
import { describe, expect, it } from 'bun:test';
import { type Bounds, backViews, boundsOf, dmath, type Lod, type Mesh } from '@developerz.ai/ts23d';
import { lodColour } from '@developerz.ai/ts23d/qa';
import { compiled } from '@developerz.ai/ts23d/testing';
import { CLEAR, type Exhibit, SOLID } from './exhibits.ts';
import { pbr_showcase } from './pbr_showcase.ts';

const partsAt = (lod: Lod) =>
  new Map(compiled(pbr_showcase, lod).parts.map((p) => [p.name, p.mesh]));
const parts = partsAt(0);
const mesh = (name: string, from = parts): Mesh => {
  const m = from.get(name);
  if (!m) throw new Error(`no part '${name}'`);
  return m;
};
/** Bounds of what the hero camera sees: across, up, and depth towards it. */
function seen(m: Mesh, azDeg: number, elDeg: number): Bounds {
  const [ca, sa] = [dmath.cos((azDeg * Math.PI) / 180), dmath.sin((azDeg * Math.PI) / 180)];
  const [ce, se] = [dmath.cos((elDeg * Math.PI) / 180), dmath.sin((elDeg * Math.PI) / 180)];
  const p = new Float32Array(m.positions.length);
  for (let i = 0; i < p.length; i += 3) {
    const [x, y, z] = [m.positions[i] ?? 0, m.positions[i + 1] ?? 0, m.positions[i + 2] ?? 0];
    const towards = x * ca + y * sa;
    p[i] = towards * ce + z * se;
    p[i + 1] = y * ca - x * sa;
    p[i + 2] = z * ce - towards * se;
  }
  return boundsOf({ ...m, positions: p });
}
const apart = (a: Bounds, b: Bounds): boolean =>
  a.max[1] <= b.min[1] || b.max[1] <= a.min[1] || a.max[2] <= b.min[2] || b.max[2] <= a.min[2];

describe('the PBR board', () => {
  const names = (row: readonly Exhibit[]): string[] =>
    row.flatMap((e) => e.parts({ seg: 8, rings: 6, bevel: 0 }).map((p) => p.name));
  const labels = [...CLEAR, ...SOLID].map((e) => `label_${e.id}`);

  it('no exhibit hides a label, or an exhibit of the other row, from the front quarter', () => {
    for (const az of [-15, 0, 9, 15])
      for (const front of names(CLEAR))
        for (const other of [...labels, ...names(SOLID)]) {
          const [a, b] = [seen(mesh(front), az, 9), seen(mesh(other), az, 9)];
          expect({ az, front, other, clear: apart(a, b) }).toEqual({
            az,
            front,
            other,
            clear: true,
          });
        }
  });

  it('rests every ball on the inner edge of its ring at every LOD', () => {
    for (const lod of [0, 1, 2] as const) {
      const at = partsAt(lod);
      for (const name of ['glass_ball', 'paint_red', 'paint_blue', 'paint_white']) {
        const [ball, ring] = [mesh(name, at), mesh(`${name}_ring`, at)];
        const b = boundsOf(ring);
        const [x, y] = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2];
        // Both are turned in the same steps: their outlines in one half plane, radius and height.
        const outline = (m: Mesh): (readonly [number, number])[] => {
          const out = new Map<number, number>();
          for (let i = 0; i < m.positions.length; i += 3) {
            const [px, py, pz] = [0, 1, 2].map((k) => m.positions[i + k] ?? 0);
            out.set(pz ?? 0, dmath.hypot((px ?? 0) - x, (py ?? 0) - y));
          }
          return [...out].map(([z, r]) => [r, z] as const).sort((p, q) => p[1] - q[1]);
        };
        const [edge, top] = outline(ring).at(-1) ?? [0, 0];
        const under = outline(ball);
        const k = under.findIndex(([r]) => r >= edge);
        const [low, high] = [under[k - 1] ?? [0, 0], under[k] ?? [1, 0]];
        const z = low[1] + ((high[1] - low[1]) * (edge - low[0])) / (high[0] - low[0]);
        // Pressed 1 to 3 mm into the rubber: never over it.
        expect(top - z).toBeWithin(0.001, 0.003);
      }
    }
  });

  it('shows no back of a face from any side: the heat-tinted tube has an inside', () => {
    for (const lod of [0, 1, 2] as const)
      for (const view of backViews(compiled(pbr_showcase, lod)))
        expect({ lod, view: view.view, back: view.share > 0.0005 }).toEqual({
          lod,
          view: view.view,
          back: false,
        });
  });

  it('keeps its pale label plates far away: ten of them gone turned the board black', () => {
    // LOD2 without them stood 11.9 from LOD0.
    for (const { lod, apart } of lodColour(
      ([0, 1, 2] as const).map((l) => compiled(pbr_showcase, l)),
    ))
      expect({ lod, near: apart < 2 }).toEqual({ lod, near: true });
  });

  it('every see-through exhibit has its chequered card behind it', () => {
    for (const e of CLEAR) {
      const card = boundsOf(mesh(`card_${e.id}`));
      for (const p of e.parts({ seg: 8, rings: 6, bevel: 0 })) {
        const b = boundsOf(mesh(p.name));
        expect(card.max[0]).toBeLessThan(b.min[0]);
        expect(card.min[1]).toBeLessThanOrEqual(b.min[1] + 0.01);
        expect(card.max[1]).toBeGreaterThanOrEqual(b.max[1] - 0.01);
      }
    }
  });
});
