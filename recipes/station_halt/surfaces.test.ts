// Brick, painted ironwork and lettering of the station. Failure first: materials went on by colour
// after the ground grime had darkened the column feet, so 120 triangles ran through every strip of
// the sheet; and the brick strip shown whole lost the bed joint at each wall row.
import { describe, expect, it } from 'bun:test';
import { compile, grime, hex, lathe, stripRect } from '@developerz.ai/ts23d';
import { restrip } from '../_lib/finish/finish.ts';
import { acrossStrips, stretchedShare } from '../_lib/hull/stretch.ts';
import { BRICK } from './brickwork.ts';
import { JOINERY } from './materials.ts';
import { station_halt } from './station_halt.ts';

const lods = [0, 1, 2] as const;

describe('station_halt surfaces', () => {
  it('matching materials after grime is what tears a column across the sheet', () => {
    const paint = hex('#4a2d22');
    const post = lathe({
      profile: [
        [0.1, 0],
        [0.1, 0.4],
        [0.1, 3],
      ],
      segments: 8,
      color: paint,
    });
    const rules = [{ from: paint, strip: JOINERY }];
    const dirt = { ground: 0.7, groundStrength: 0.3 };
    expect(acrossStrips(restrip(grime(post, dirt), rules))).toBeGreaterThan(0);
    expect(acrossStrips(grime(restrip(post, rules), dirt))).toBe(0);
  });

  for (const lod of lods)
    it(`LOD${lod}: no triangle runs from one strip to another`, () => {
      for (const p of compile(station_halt, { lod }).parts)
        if (p.mesh) expect([p.name, acrossStrips(p.mesh)]).toEqual([p.name, 0]);
    });

  for (const lod of lods)
    for (const name of ['building', 'roof', 'platform'])
      it(`LOD${lod} ${name}: brick stands at true scale, clear of the strip's smeared edges`, () => {
        const m = compile(station_halt, { lod }).parts.find((p) => p.name === name)?.mesh;
        if (!m) throw new Error(`no ${name}`);
        const r = stripRect(BRICK);
        // Up the wall the strip is painted squeezed to 5/9 and shown stretched back by it: 1.8.
        expect(stretchedShare(m, [BRICK], 1.82)).toBeLessThan(0.02);
        const smear = ((r.v1 - r.v0) * 10) / 64;
        for (let t = 0; t < m.indices.length; t += 3) {
          const vs = [0, 1, 2].map((k) => m.uvs[(m.indices[t + k] ?? 0) * 2 + 1] ?? 0);
          const mid = vs.reduce((sum, v) => sum + v / 3, 0);
          if (mid < r.v0 || mid > r.v1) continue;
          expect(Math.min(...vs)).toBeGreaterThan(r.v0 + smear);
          expect(Math.max(...vs)).toBeLessThan(r.v1 - smear);
        }
      });
});
