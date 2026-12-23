// The pilot is open bars, and the engine's paint lies at true scale. Failure first: ten bars a
// side that converged to half their spread at the foot read as one lavender sheet, and the
// smokebox and tank stretched one 0.5 m band of their strip into hair-like streaks.
import { describe, expect, it } from 'bun:test';
import { type Lod, stripRect } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { cornersOf, cross } from '../_lib/hull/bands.ts';
import { hullEnamel } from '../_lib/hull/enamel.ts';
import { stretchedShare } from '../_lib/hull/stretch.ts';
import { loco_440 } from './loco_440.ts';
import { PILOT } from './pilot.ts';

const LODS = [0, 1, 2] as const satisfies readonly Lod[];
const built = LODS.map((lod) => compiled(loco_440, lod));
const mesh = (lod: Lod, name: string) => {
  const m = built[lod]?.parts.find((p) => p.name === name)?.mesh;
  if (!m) throw new Error(`no part ${name} at LOD${lod}`);
  return m;
};

describe('loco_440 pilot', () => {
  for (const lod of LODS)
    it(`LOD${lod}: daylight passes at the height of the rails and of the beam alike`, () => {
      // Rays along −X through the built mesh, 1 cm apart across the pilot: hits are bars.
      const m = mesh(lod, 'pilot');
      const P = m.positions;
      const v = (i: number, k: number): number => P[i * 3 + k] ?? 0;
      for (const z of [0.6, 0.75]) {
        let open = 0;
        let bars = 0;
        let was = false;
        let all = 0;
        for (let y = PILOT.inner - 0.06; y < PILOT.outer + 0.1; y += 0.01) {
          let hit = false;
          for (let t = 0; t < m.indices.length && !hit; t += 3) {
            const [a = 0, b = 0, c = 0] = m.indices.slice(t, t + 3);
            const side = (i: number, j: number): number =>
              (v(j, 1) - v(i, 1)) * (z - v(i, 2)) - (v(j, 2) - v(i, 2)) * (y - v(i, 1));
            const [p, q, r] = [side(a, b), side(b, c), side(c, a)];
            hit = (p > 0 && q > 0 && r > 0) || (p < 0 && q < 0 && r < 0);
          }
          all++;
          if (!hit) open++;
          if (hit && !was) bars++;
          was = hit;
        }
        expect(bars).toBe(PILOT.bars[lod]);
        expect(open / all).toBeGreaterThan(0.5);
      }
    });

  for (const lod of [0, 1] as const)
    it(`LOD${lod}: the gold lines look forward and up, off the bars they lie on`, () => {
      const m = mesh(lod, 'pilot');
      const gold = stripRect('brass');
      let faces = 0;
      for (let t = 0; t < m.indices.length; t += 3) {
        const [a, b, c] = cornersOf(m, t);
        const v = (a.uv[1] + b.uv[1] + c.uv[1]) / 3;
        if (v < gold.v0 || v > gold.v1) continue;
        const n = cross(a.p, b.p, c.p);
        expect(n[0] > 0 && n[2] > 0).toBe(true);
        faces++;
      }
      // A line a bar, near with two spear points; two triangles each.
      expect(faces).toBe(2 * PILOT.bars[lod] * (lod === 0 ? 6 : 2));
    });
});

describe('loco_440 enamel', () => {
  for (const lod of LODS)
    it(`LOD${lod}: jacket, smokebox, stack, cab and tank carry the paint unstretched`, () => {
      for (const name of ['boiler_barrel', 'boiler_front', 'stack', 'cab', 'tender_body'])
        expect(stretchedShare(mesh(lod, name), [hullEnamel(lod)], 1.75), name).toBeLessThan(0.001);
    });
});
