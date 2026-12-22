// The board exists to be compared by eye. Failure first: on the old flat board the front row stood
// in front of the back row and of its labels.
import { describe, expect, it } from 'bun:test';
import { type Bounds, boundsOf, compile, dmath, type Mesh } from '@developerz.ai/ts23d';
import { CLEAR, SOLID } from './exhibits.ts';
import { pbr_showcase } from './pbr_showcase.ts';

const parts = new Map(compile(pbr_showcase, { lod: 0 }).parts.map((p) => [p.name, p.mesh]));
const mesh = (name: string): Mesh => {
  const m = parts.get(name);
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
  const things = [...CLEAR, ...SOLID].flatMap((e) =>
    e.parts({ seg: 8, rings: 6, bevel: 0 }).map((p) => p.name),
  );
  const labels = [...CLEAR, ...SOLID].map((e) => `label_${e.id}`);

  it('no exhibit hides a label, or an exhibit of the other row, from the front quarter', () => {
    for (const az of [-15, 0, 9, 15])
      for (const front of CLEAR.flatMap((e) =>
        e.parts({ seg: 8, rings: 6, bevel: 0 }).map((p) => p.name),
      ))
        for (const other of [...labels, ...things.slice(-7)]) {
          const [a, b] = [seen(mesh(front), az, 9), seen(mesh(other), az, 9)];
          expect({ az, front, other, clear: apart(a, b) }).toEqual({
            az,
            front,
            other,
            clear: true,
          });
        }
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
